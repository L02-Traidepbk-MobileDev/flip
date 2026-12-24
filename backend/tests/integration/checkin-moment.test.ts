/**
 * Vị trí, check-in và Moment (UC-03, UC-04, UC-05, UC-06, UC-22).
 * Test case QA: TC-009, TC-012 – TC-025, TC-047.
 */
jest.mock("@/lib/database", () => require("./helpers/db").fakeDatabaseModule());

import { GET as venues } from "@/app/api/v1/venues/route";
import { GET as currentCheckin, DELETE as cancelCheckin } from "@/app/api/v1/checkins/current/route";
import { GET as currentMoments } from "@/app/api/v1/checkins/current/moments/route";
import { DELETE as deleteMoment } from "@/app/api/v1/moments/[momentId]/route";
import { GET as momentPhoto } from "@/app/api/v1/media/moments/[file]/route";
import { call, createUser, createVenue, jpeg, newKey, north, ZONE_A, ZONE_B } from "./helpers/api";
import { resetDb, sql, startDb, stopDb } from "./helpers/db";
import { postMoment, publish, setExpiry } from "./helpers/flows";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const venuesNear = (user: string, at: { latitude: number; longitude: number }, accuracy = 5, extra = "") =>
  call(venues, "GET", `/api/v1/venues?latitude=${at.latitude}&longitude=${at.longitude}&accuracy=${accuracy}${extra}`, {
    as: user,
  });

describe("UC-03 xác minh geofence (TC-009, TC-010)", () => {
  it("149 m và 150 m được phép, 151 m bị chặn", async () => {
    const user = await createUser();
    const venue = await createVenue();
    for (const [meters, allowed] of [[149, true], [150, true], [151, false]] as const) {
      const list = await venuesNear(user, north(ZONE_A, meters));
      expect(list.status).toBe(200);
      expect(list.body.data.some((v: any) => v.venue.id === venue)).toBe(allowed);

      const post = await postMoment(user, venue, { at: north(ZONE_A, meters) });
      if (allowed) {
        expect(post.status).toBe(201);
        await sql("TRUNCATE moments, check_ins CASCADE");
      } else {
        expect(post.status).toBe(422);
        expect(post.body.code).toBe("VENUE_OUT_OF_RANGE");
      }
    }
  });

  it("tìm theo tên không bỏ qua geofence", async () => {
    const user = await createUser();
    await createVenue("Quán ngoài phạm vi", north(ZONE_A, 500));
    const list = await venuesNear(user, ZONE_A, 5, "&q=ngoài");
    expect(list.body.data).toHaveLength(0);
  });

  it("độ chính xác GPS 50 m được chấp nhận, 51 m hoặc thiếu bị từ chối", async () => {
    const user = await createUser();
    const venue = await createVenue();
    expect((await venuesNear(user, ZONE_A, 50)).status).toBe(200);
    const bad = await venuesNear(user, ZONE_A, 51);
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe("LOCATION_ACCURACY_INSUFFICIENT");

    expect((await postMoment(user, venue, { accuracy: 51 })).body.code).toBe("LOCATION_ACCURACY_INSUFFICIENT");
    expect((await postMoment(user, venue, { accuracy: null })).body.code).toBe("LOCATION_ACCURACY_INSUFFICIENT");
    expect(await sql("SELECT 1 FROM check_ins")).toHaveLength(0);
  });

  it("thiếu tọa độ trả LOCATION_UNAVAILABLE, tọa độ sai trả 422", async () => {
    const user = await createUser();
    const missing = await call(venues, "GET", "/api/v1/venues?accuracy=5", { as: user });
    expect(missing.status).toBe(422);
    expect(missing.body.details.map((d: any) => d.field)).toEqual(["latitude", "longitude"]);
    expect((await venuesNear(user, { latitude: 91, longitude: 0 })).status).toBe(422);
  });

  it("đánh dấu địa điểm đang check-in và phân trang danh sách", async () => {
    const user = await createUser();
    const a = await createVenue("A");
    await createVenue("B", north(ZONE_A, 20));
    await publish(user, a);
    const page1 = await venuesNear(user, ZONE_A, 5, "&limit=1");
    expect(page1.body.data[0]).toMatchObject({ isCurrent: true, venue: { id: a } });
    expect(page1.body.page.hasMore).toBe(true);
    const page2 = await venuesNear(user, ZONE_A, 5, `&limit=1&cursor=${page1.body.page.nextCursor}`);
    expect(page2.body.data[0].isCurrent).toBe(false);
    expect(page2.body.page.hasMore).toBe(false);
  });
});

describe("UC-05 đăng Moment (TC-013, TC-017, TC-018, TC-022 – TC-024)", () => {
  it("Moment đầu tiên tạo check-in; hạn = lúc đăng + 2 giờ", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const res = await postMoment(user, venue, { caption: "Xin chào" });
    expect(res.status).toBe(201);
    const { checkin, moment } = res.body;
    expect(checkin.venue.id).toBe(venue);
    expect(checkin.activeMomentCount).toBe(1);
    expect(moment.status).toBe("active");
    expect(moment.caption).toBe("Xin chào");
    expect(Date.parse(moment.expiresAt) - Date.parse(moment.publishedAt)).toBe(2 * 60 * 60 * 1000);
  });

  it("Moment tiếp theo vào cùng check-in, hạn riêng, không gia hạn Moment cũ", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const first = await postMoment(user, venue);
    const firstExpiry = first.body.moment.expiresAt;
    const second = await postMoment(user, venue);
    expect(second.body.checkin.id).toBe(first.body.checkin.id);
    expect(second.body.checkin.activeMomentCount).toBe(2);
    const [row] = await sql<{ expires_at: Date }>("SELECT expires_at FROM moments WHERE moment_id = $1", [
      first.body.moment.id,
    ]);
    expect(row.expires_at.toISOString()).toBe(firstExpiry);
  });

  it("kết quả GPS đúng 5 phút vẫn dùng được, quá 5 phút phải xác minh lại", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const at = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
    expect((await postMoment(user, venue, { capturedAt: at(295) })).status).toBe(201);
    const stale = await postMoment(user, venue, { capturedAt: at(301) });
    expect(stale.status).toBe(422);
    expect(stale.body.code).toBe("LOCATION_UNAVAILABLE");
    const future = await postMoment(user, venue, { capturedAt: new Date(Date.now() + 120_000).toISOString() });
    expect(future.body.details[0].field).toBe("capturedAt");
  });

  it("caption 50 ký tự được nhận, 51 ký tự bị từ chối", async () => {
    const user = await createUser();
    const venue = await createVenue();
    expect((await postMoment(user, venue, { caption: "ả".repeat(50) })).status).toBe(201);
    const long = await postMoment(user, venue, { caption: "ả".repeat(51) });
    expect(long.status).toBe(422);
    expect(long.body.code).toBe("CAPTION_TOO_LONG");
  });

  it("ảnh thiếu, sai định dạng, hỏng hoặc quá 10 MiB bị từ chối; không lưu gì", async () => {
    const user = await createUser();
    const venue = await createVenue();
    expect((await postMoment(user, venue, { photo: null })).body.code).toBe("PHOTO_REQUIRED");
    const text = new TextEncoder().encode("not a photo");
    expect((await postMoment(user, venue, { photo: text })).body.code).toBe("UNSUPPORTED_MEDIA_TYPE");
    const cut = jpeg(1).slice(0, -2);
    expect((await postMoment(user, venue, { photo: cut })).status).toBe(415);
    const tooBig = await postMoment(user, venue, { photo: jpeg(2, 10 * 1024 * 1024) });
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.code).toBe("PAYLOAD_TOO_LARGE");
    expect(await sql("SELECT 1 FROM moments")).toHaveLength(0);
  });

  it("ảnh đúng 10 MiB được nhận", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const exact = jpeg(3, 10 * 1024 * 1024 - 10);
    expect(exact.length).toBe(10 * 1024 * 1024);
    expect((await postMoment(user, venue, { photo: exact })).status).toBe(201);
  });

  it("gửi lại cùng Idempotency-Key chỉ tạo một Moment và trả lại cùng kết quả", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const key = newKey();
    const photo = jpeg(42);
    const first = await postMoment(user, venue, { idempotencyKey: key, photo });
    const retry = await postMoment(user, venue, { idempotencyKey: key, photo });
    expect(retry.status).toBe(201);
    expect(retry.headers.get("idempotent-replayed")).toBe("true");
    expect(retry.body.moment.id).toBe(first.body.moment.id);
    expect(await sql("SELECT 1 FROM moments")).toHaveLength(1);

    const otherPayload = await postMoment(user, venue, { idempotencyKey: key, photo: jpeg(43) });
    expect(otherPayload.status).toBe(409);
    expect(otherPayload.body.code).toBe("IDEMPOTENCY_KEY_REUSED");
  });

  it("bấm gửi đồng thời cùng request chỉ tạo một Moment", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const key = newKey();
    const photo = jpeg(7);
    const results = await Promise.all([
      postMoment(user, venue, { idempotencyKey: key, photo }),
      postMoment(user, venue, { idempotencyKey: key, photo }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(expect.arrayContaining([201]));
    expect(await sql("SELECT 1 FROM moments")).toHaveLength(1);
  });

  it("bắt buộc Idempotency-Key là UUID", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const res = await postMoment(user, venue, { idempotencyKey: "abc" });
    expect(res.status).toBe(422);
    expect(res.body.details[0].field).toBe("Idempotency-Key");
  });

  it("địa điểm không tồn tại bị từ chối", async () => {
    const user = await createUser();
    const res = await postMoment(user, "10000000-0000-4000-8000-00000000dead");
    expect(res.status).toBe(422);
    expect(res.body.details[0].field).toBe("venueId");
  });

  it("ảnh đã đăng được phục vụ cho người đã đăng nhập", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const photo = jpeg(9);
    const res = await postMoment(user, venue, { photo });
    const file = res.body.moment.photoUrl.split("/").pop();
    const media = await momentPhoto(
      new (require("next/server").NextRequest)(`http://localhost/api/v1/media/moments/${file}`, {
        headers: { "x-dev-user-id": user },
      }),
      { params: Promise.resolve({ file }) },
    );
    expect(media.status).toBe(200);
    expect(new Uint8Array(await media.arrayBuffer())).toEqual(photo);
  });
});

describe("Chuyển địa điểm (TC-014, TC-015)", () => {
  it("đăng ở địa điểm mới cần xác nhận; chưa xác nhận thì giữ nguyên check-in cũ", async () => {
    const user = await createUser();
    const a = await createVenue("A");
    const b = await createVenue("B", ZONE_B);
    const first = await publish(user, a);
    const res = await postMoment(user, b, { at: ZONE_B });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("VENUE_SWITCH_CONFIRMATION_REQUIRED");
    expect(res.body.meta.currentCheckin.venue.id).toBe(a);
    const [moment] = await sql<{ status: string }>("SELECT status FROM moments WHERE moment_id = $1", [first]);
    expect(moment.status).toBe("ACTIVE");
  });

  it("xác nhận chuyển: kết thúc check-in cũ, gỡ Moment cũ, tạo check-in mới", async () => {
    const user = await createUser();
    const a = await createVenue("A");
    const b = await createVenue("B", ZONE_B);
    const first = await publish(user, a);
    const res = await postMoment(user, b, { at: ZONE_B, confirmVenueSwitch: true });
    expect(res.status).toBe(201);
    expect(res.body.checkin.venue.id).toBe(b);
    const rows = await sql<{ status: string; end_reason: string | null }>(
      "SELECT c.status, c.end_reason FROM check_ins c ORDER BY started_at",
    );
    expect(rows).toEqual([
      { status: "ENDED", end_reason: "SWITCHED" },
      { status: "ACTIVE", end_reason: null },
    ]);
    const [old] = await sql<{ status: string }>("SELECT status FROM moments WHERE moment_id = $1", [first]);
    expect(old.status).toBe("REMOVED");
  });
});

describe("Hết hạn, xóa và hủy check-in (TC-016, TC-019, TC-020, TC-012, TC-047)", () => {
  it("mỗi Moment hết hạn độc lập; hết Moment cuối thì check-in kết thúc", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const m1 = await publish(user, venue);
    const m2 = await publish(user, venue);

    await setExpiry(m1, 1);
    let status = await call(currentCheckin, "GET", "/api/v1/checkins/current", { as: user });
    expect(status.body.checkin.activeMomentCount).toBe(2);

    await setExpiry(m1, 0);
    status = await call(currentCheckin, "GET", "/api/v1/checkins/current", { as: user });
    expect(status.body.checkin.activeMomentCount).toBe(1);
    expect(status.body.canDiscover).toBe(true);

    const list = await call(currentMoments, "GET", "/api/v1/checkins/current/moments", { as: user });
    expect(Object.fromEntries(list.body.data.map((m: any) => [m.id, m.status]))).toEqual({
      [m1]: "expired",
      [m2]: "active",
    });

    await setExpiry(m2, -1);
    status = await call(currentCheckin, "GET", "/api/v1/checkins/current", { as: user });
    expect(status.body).toEqual({ checkin: null, restricted: false, canDiscover: false });
    const [row] = await sql<{ end_reason: string }>("SELECT end_reason FROM check_ins");
    expect(row.end_reason).toBe("NO_VALID_MOMENT");
    const empty = await call(currentMoments, "GET", "/api/v1/checkins/current/moments", { as: user });
    expect(empty.body.data).toEqual([]);
  });

  it("xóa một Moment giữ check-in; xóa Moment cuối kết thúc check-in; xóa lại không lỗi", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const m1 = await publish(user, venue);
    const m2 = await publish(user, venue);
    const del = (id: string, as = user) =>
      call(deleteMoment, "DELETE", `/api/v1/moments/${id}`, { as, params: { momentId: id } });

    const afterFirst = await del(m1);
    expect(afterFirst.status).toBe(200);
    expect(afterFirst.body.checkin.activeMomentCount).toBe(1);
    expect((await del(m1)).status).toBe(200);

    const afterLast = await del(m2);
    expect(afterLast.body.checkin).toBeNull();
  });

  it("không xóa được Moment của người khác", async () => {
    const owner = await createUser();
    const other = await createUser();
    const venue = await createVenue();
    const m = await publish(owner, venue);
    const res = await call(deleteMoment, "DELETE", `/api/v1/moments/${m}`, { as: other, params: { momentId: m } });
    expect(res.status).toBe(404);
    expect((await call(deleteMoment, "DELETE", "/api/v1/moments/x", { as: other, params: { momentId: "x" } })).status).toBe(404);
  });

  it("hủy check-in gỡ Moment; lặp lại không có tác dụng phụ", async () => {
    const user = await createUser();
    const venue = await createVenue();
    const m = await publish(user, venue);
    expect((await call(cancelCheckin, "DELETE", "/api/v1/checkins/current", { as: user })).status).toBe(204);
    expect((await call(cancelCheckin, "DELETE", "/api/v1/checkins/current", { as: user })).status).toBe(204);
    const [moment] = await sql<{ status: string }>("SELECT status FROM moments WHERE moment_id = $1", [m]);
    expect(moment.status).toBe("REMOVED");
    const [checkin] = await sql<{ end_reason: string }>("SELECT end_reason FROM check_ins");
    expect(checkin.end_reason).toBe("CANCELLED");
  });

  it("chưa có check-in thì trạng thái rỗng và không vào được Discovery", async () => {
    const user = await createUser();
    const status = await call(currentCheckin, "GET", "/api/v1/checkins/current", { as: user });
    expect(status.body).toEqual({ checkin: null, restricted: false, canDiscover: false });
  });

  it("tài khoản bị hạn chế không đăng được Moment", async () => {
    const user = await createUser();
    const venue = await createVenue();
    await sql("UPDATE users SET restricted_at = NOW() WHERE user_id = $1", [user]);
    const res = await postMoment(user, venue);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ACCOUNT_RESTRICTED");
  });
});
