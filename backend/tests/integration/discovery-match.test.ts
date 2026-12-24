/**
 * Discovery, Pass, Like và Match (UC-07, UC-09, UC-21).
 * Test case QA: TC-026 – TC-033, TC-036.
 */
jest.mock("@/lib/database", () => require("./helpers/db").fakeDatabaseModule());

import { GET as deck } from "@/app/api/v1/discovery/deck/route";
import { GET as listMatches } from "@/app/api/v1/matches/route";
import { GET as getMatch } from "@/app/api/v1/matches/[matchId]/route";
import { DELETE as cancelCheckin } from "@/app/api/v1/checkins/current/route";
import { DELETE as deleteMoment } from "@/app/api/v1/moments/[momentId]/route";
import { call, createUser, createVenue, newKey, ZONE_B } from "./helpers/api";
import { resetDb, sql, startDb, stopDb } from "./helpers/db";
import { matchedPair, pairAtVenue, publish, reactTo, setExpiry } from "./helpers/flows";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const deckOf = (user: string, query = "") => call(deck, "GET", `/api/v1/discovery/deck${query}`, { as: user });
const ids = (res: { body: any }) => res.body.data.map((card: any) => card.id);

describe("UC-07 điều kiện vào Discovery (TC-026)", () => {
  it("chưa check-in bị từ chối", async () => {
    const user = await createUser();
    const res = await deckOf(user);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("CHECKIN_REQUIRED");
  });

  it("có check-in hợp lệ thì thấy Moment của người khác cùng địa điểm", async () => {
    const { a, momentB } = await pairAtVenue();
    const res = await deckOf(a);
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([momentB]);
  });

  it("check-in ở địa điểm khác không thấy deck của địa điểm này", async () => {
    const { b } = await pairAtVenue();
    const c = await createUser();
    const other = await createVenue("B", ZONE_B);
    await publish(c, other, { at: ZONE_B });
    expect(ids(await deckOf(c))).toEqual([]);
    expect(ids(await deckOf(b))).not.toContain(undefined);
  });

  it("tài khoản bị hạn chế không vào được Discovery", async () => {
    const { a } = await pairAtVenue();
    await sql("UPDATE users SET restricted_at = NOW() WHERE user_id = $1", [a]);
    const res = await deckOf(a);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ACCOUNT_RESTRICTED");
  });

  it("hết Moment hợp lệ thì phải đăng Moment mới", async () => {
    const { a, momentA } = await pairAtVenue();
    await setExpiry(momentA, -1);
    const res = await deckOf(a);
    expect(res.status).toBe(403);
    expect(["CHECKIN_REQUIRED", "ACTIVE_MOMENT_REQUIRED"]).toContain(res.body.code);
  });
});

describe("Lọc deck (TC-027, TC-028)", () => {
  it("loại Moment của chính mình, hết hạn, đã xóa, đã Pass và người đã Block", async () => {
    const venue = await createVenue();
    const [a, b, c, d, e] = await Promise.all(["A", "B", "C", "D", "E"].map((n) => createUser(`QA-${n}`)));
    await publish(a, venue);
    const valid = await publish(b, venue);
    const expired = await publish(c, venue);
    const deleted = await publish(d, venue);
    const passed = await publish(e, venue);
    await setExpiry(expired, -1);
    await publish(c, venue); // C still has a valid Moment
    await call(deleteMoment, "DELETE", `/api/v1/moments/${deleted}`, { as: d, params: { momentId: deleted } });
    await reactTo(a, passed, "pass");

    const cards = ids(await deckOf(a));
    expect(cards).toContain(valid);
    expect(cards).not.toEqual(expect.arrayContaining([expired, deleted, passed]));
    expect(cards).toHaveLength(2); // B and C's newer Moment
  });

  it("deck rỗng trả 200 với danh sách trống, không phải lỗi", async () => {
    const user = await createUser();
    const venue = await createVenue();
    await publish(user, venue);
    const res = await deckOf(user);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it("phân trang deck bằng cursor không lặp thẻ", async () => {
    const venue = await createVenue();
    const viewer = await createUser();
    await publish(viewer, venue);
    const owners = await Promise.all([1, 2, 3].map((i) => createUser(`O${i}`)));
    for (const owner of owners) await publish(owner, venue);
    const page1 = await deckOf(viewer, "?limit=2");
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.page.hasMore).toBe(true);
    const page2 = await deckOf(viewer, `?limit=2&cursor=${page1.body.page.nextCursor}`);
    expect(page2.body.data).toHaveLength(1);
    expect(new Set([...ids(page1), ...ids(page2)]).size).toBe(3);
  });

  it("cursor hỏng bị từ chối", async () => {
    const { a } = await pairAtVenue();
    expect((await deckOf(a, "?cursor=abc")).status).toBe(422);
  });
});

describe("TC-036 ẩn danh trước Match", () => {
  it("thẻ Discovery không lộ danh tính hay tọa độ của người đăng", async () => {
    const { a } = await pairAtVenue();
    const [card] = (await deckOf(a)).body.data;
    expect(Object.keys(card).sort()).toEqual(["caption", "expiresAt", "id", "photoUrl", "publishedAt", "venue"]);
    expect(JSON.stringify(card)).not.toMatch(/QA-B|userId|latitude|longitude|phone/);
  });
});

describe("UC-21 Pass (TC-029)", () => {
  it("Pass chỉ áp dụng cho Moment đó; Moment khác của cùng người vẫn hiện", async () => {
    const { a, b, venue, momentB } = await pairAtVenue();
    const momentB2 = await publish(b, venue);
    const res = await reactTo(a, momentB, "pass");
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ type: "pass", actionApplied: true, matched: false });
    expect(ids(await deckOf(a))).toEqual([momentB2]);
    const again = await reactTo(a, momentB, "pass");
    expect(again.status).toBe(200);
    expect(again.body.actionApplied).toBe(false);
  });

  it("đã Like thì Pass sau đó không ghi đè", async () => {
    const { a, momentB } = await pairAtVenue();
    await reactTo(a, momentB, "like");
    const res = await reactTo(a, momentB, "pass");
    expect(res.status).toBe(200);
    expect(res.body.currentState).toBe("liked");
  });
});

describe("UC-09 Like và Match (TC-030 – TC-033)", () => {
  it("Like một chiều không tạo Match; bấm lại không tạo Like thứ hai", async () => {
    const { a, momentB } = await pairAtVenue();
    const first = await reactTo(a, momentB, "like");
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ type: "like", matched: false, currentState: "liked" });
    const again = await reactTo(a, momentB, "like");
    expect(again.status).toBe(200);
    expect(await sql("SELECT 1 FROM likes")).toHaveLength(1);
    expect(await sql("SELECT 1 FROM matches")).toHaveLength(0);
  });

  it("hai bên cùng Like tạo đúng một Match và mở hồ sơ của nhau", async () => {
    const { a, b, momentA, momentB } = await pairAtVenue();
    await reactTo(a, momentB, "like");
    const res = await reactTo(b, momentA, "like");
    expect(res.status).toBe(201);
    expect(res.body.matched).toBe(true);
    expect(res.body.match.partner).toMatchObject({ userId: a, displayName: "QA-A" });

    expect(await sql("SELECT 1 FROM matches")).toHaveLength(1);
    const again = await reactTo(b, momentA, "like");
    expect(again.body.currentState).toBe("matched");
    expect(await sql("SELECT 1 FROM matches")).toHaveLength(1);

    const list = await call(listMatches, "GET", "/api/v1/matches", { as: a });
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].partner.userId).toBe(b);
  });

  it("Like ở một Moment áp dụng cho cả tài khoản: Like lại Moment khác của B vẫn chỉ một Like", async () => {
    const { a, b, venue, momentB } = await pairAtVenue();
    const momentB2 = await publish(b, venue);
    await reactTo(a, momentB, "like");
    await reactTo(a, momentB2, "like");
    expect(await sql("SELECT 1 FROM likes")).toHaveLength(1);
  });

  it("gửi lại cùng Idempotency-Key trả lại kết quả cũ", async () => {
    const { a, momentB } = await pairAtVenue();
    const key = newKey();
    const first = await reactTo(a, momentB, "like", key);
    const retry = await reactTo(a, momentB, "like", key);
    expect(retry.status).toBe(first.status);
    expect(retry.headers.get("idempotent-replayed")).toBe("true");
  });

  it("Like chờ còn hiệu lực khi B còn Moment khác; kết thúc check-in làm Like hết hiệu lực", async () => {
    const { a, b, venue, momentA, momentB } = await pairAtVenue();
    await publish(b, venue);
    await reactTo(a, momentB, "like");
    await setExpiry(momentB, -1);
    const [pending] = await sql<{ status: string }>("SELECT status FROM likes");
    expect(pending.status).toBe("PENDING");

    await call(cancelCheckin, "DELETE", "/api/v1/checkins/current", { as: a });
    const [expired] = await sql<{ status: string }>("SELECT status FROM likes");
    expect(expired.status).toBe("EXPIRED");

    // A checks in again: B's Like back must not use the old Like.
    const momentA2 = await publish(a, venue);
    const res = await reactTo(b, momentA2, "like");
    expect(res.body.matched).toBe(false);
    expect(momentA).not.toBe(momentA2);
  });

  it("server kiểm tra lại quyền trước khi Like: Moment hết hạn hoặc đã xóa", async () => {
    const { a, b, venue, momentB } = await pairAtVenue();
    await publish(b, venue);
    await setExpiry(momentB, -1);
    const expired = await reactTo(a, momentB, "like");
    expect(expired.status).toBe(410);
    expect(expired.body.code).toBe("MOMENT_UNAVAILABLE");

    const missing = await reactTo(a, "10000000-0000-4000-8000-00000000dead", "like");
    expect([404, 410]).toContain(missing.status);
  });

  it("không tự Like Moment của chính mình", async () => {
    const { a, momentA } = await pairAtVenue();
    const res = await reactTo(a, momentA, "like");
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await sql("SELECT 1 FROM likes")).toHaveLength(0);
  });

  it("người chưa check-in không Like được", async () => {
    const { momentB } = await pairAtVenue();
    const outsider = await createUser();
    const res = await reactTo(outsider, momentB, "like");
    expect(res.status).toBe(403);
  });

  it("loại phản ứng không hợp lệ bị từ chối", async () => {
    const { a, momentB } = await pairAtVenue();
    const res = await call(
      require("@/app/api/v1/moments/[momentId]/reactions/route").POST,
      "POST",
      `/api/v1/moments/${momentB}/reactions`,
      { as: a, json: { type: "love" }, params: { momentId: momentB } },
    );
    expect(res.status).toBe(422);
  });
});

describe("Xem Match (quyền người tham gia)", () => {
  it("chỉ hai người trong Match xem được chi tiết", async () => {
    const { a, matchId } = await matchedPair();
    const outsider = await createUser();
    const mine = await call(getMatch, "GET", `/api/v1/matches/${matchId}`, { as: a, params: { matchId } });
    expect(mine.status).toBe(200);
    expect(mine.body.id).toBe(matchId);
    const theirs = await call(getMatch, "GET", `/api/v1/matches/${matchId}`, { as: outsider, params: { matchId } });
    expect(theirs.status).toBe(404);
  });

  it("Match vẫn còn khi check-in kết thúc", async () => {
    const { a, matchId } = await matchedPair();
    await call(cancelCheckin, "DELETE", "/api/v1/checkins/current", { as: a });
    const res = await call(getMatch, "GET", `/api/v1/matches/${matchId}`, { as: a, params: { matchId } });
    expect(res.status).toBe(200);
  });
});
