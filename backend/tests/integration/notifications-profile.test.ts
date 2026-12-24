/**
 * Thông báo trong app (UC-10) và hồ sơ cá nhân (UC-14).
 * Test case QA: TC-034, TC-035, TC-045, TC-024 (phần hồ sơ).
 */
jest.mock("@/lib/database", () => require("./helpers/db").fakeDatabaseModule());

import { GET as listRoute } from "@/app/api/v1/notifications/route";
import { POST as openRoute } from "@/app/api/v1/notifications/[notificationId]/open/route";
import { POST as readAllRoute } from "@/app/api/v1/notifications/read-all/route";
import { DELETE as unmatchRoute } from "@/app/api/v1/matches/[matchId]/route";
import { POST as sendRoute } from "@/app/api/v1/matches/[matchId]/messages/route";
import { POST as blockRoute } from "@/app/api/v1/blocks/route";
import { DELETE as cancelCheckin } from "@/app/api/v1/checkins/current/route";
import { GET as getMe, PATCH as patchMe } from "@/app/api/v1/users/me/route";
import { GET as avatarRoute } from "@/app/api/v1/media/avatars/[file]/route";
import { NextRequest } from "next/server";
import { call, createUser, jpeg, newKey } from "./helpers/api";
import { resetDb, sql, startDb, stopDb } from "./helpers/db";
import { matchedPair, pairAtVenue, publish, reactTo, setExpiry } from "./helpers/flows";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const list = (user: string, query = "") => call(listRoute, "GET", `/api/v1/notifications${query}`, { as: user });
const open = (user: string, notificationId: string) =>
  call(openRoute, "POST", `/api/v1/notifications/${notificationId}/open`, { as: user, params: { notificationId } });
const ofType = async (user: string, type: string) =>
  (await list(user)).body.data.filter((n: any) => n.type === type);

describe("UC-10 tạo thông báo", () => {
  it("Moment mới tại địa điểm báo cho người đang check-in ở đó, gộp thành một thông báo chưa đọc", async () => {
    const { a, b, venue } = await pairAtVenue();
    await publish(b, venue);
    const newMoment = await ofType(a, "new_moment");
    expect(newMoment).toHaveLength(1);
    expect(newMoment[0].readAt).toBeNull();
    expect(await ofType(b, "new_moment")).toHaveLength(0);
  });

  it("Like tạo thông báo cho người được Like; Match tạo cho cả hai", async () => {
    const { a, b, momentA, momentB } = await pairAtVenue();
    await reactTo(a, momentB, "like");
    expect(await ofType(b, "like")).toHaveLength(1);
    await reactTo(b, momentA, "like");
    expect(await ofType(a, "match")).toHaveLength(1);
    expect(await ofType(b, "match")).toHaveLength(1);
  });

  it("tin nhắn mới gộp thành một thông báo chưa đọc mỗi cuộc trò chuyện", async () => {
    const { a, b, matchId } = await matchedPair();
    for (const content of ["1", "2"]) {
      await call(sendRoute, "POST", `/api/v1/matches/${matchId}/messages`, {
        as: a,
        json: { content },
        params: { matchId },
        idempotencyKey: newKey(),
      });
    }
    expect(await ofType(b, "message")).toHaveLength(1);
  });

  it("Moment hết hạn tạo đúng một thông báo cho chủ Moment", async () => {
    const { a, momentA } = await pairAtVenue();
    await setExpiry(momentA, -1);
    expect(await ofType(a, "moment_expired")).toHaveLength(1);
    expect(await ofType(a, "moment_expired")).toHaveLength(1);
  });
});

describe("UC-10 mở thông báo theo quyền hiện tại (TC-034, TC-035)", () => {
  it("mở thông báo Like dẫn tới Moment còn hiệu lực của người đã Like, không lộ danh tính", async () => {
    const { a, b, momentB } = await pairAtVenue();
    await reactTo(a, momentB, "like");
    const [like] = await ofType(b, "like");
    const res = await open(b, like.id);
    expect(res.status).toBe(200);
    expect(res.body.kind).toBe("moment");
    expect(JSON.stringify(res.body)).not.toContain("QA-A");
    const after = (await list(b)).body;
    expect(after.data.find((n: any) => n.id === like.id).readAt).not.toBeNull();
  });

  it("Like từ người có Moment đã hết hạn thì báo không khả dụng nhưng vẫn đánh dấu đã đọc", async () => {
    const { a, b, momentA, momentB } = await pairAtVenue();
    await reactTo(a, momentB, "like");
    await setExpiry(momentA, -1);
    const [like] = await ofType(b, "like");
    const res = await open(b, like.id);
    expect(res.status).toBe(410);
    expect(res.body.code).toBe("MOMENT_UNAVAILABLE");
    const [row] = await sql<{ read_at: Date | null }>("SELECT read_at FROM notifications WHERE notification_id = $1", [like.id]);
    expect(row.read_at).not.toBeNull();
  });

  it("thông báo Match mở Chat; sau Unmatch thì báo kết nối đã đóng", async () => {
    const { a, b, matchId } = await matchedPair();
    const [match] = await ofType(a, "match");
    expect((await open(a, match.id)).body).toEqual({ kind: "chat", matchId });
    await call(unmatchRoute, "DELETE", `/api/v1/matches/${matchId}`, { as: b, params: { matchId } });
    const closed = await open(a, match.id);
    expect(closed.status).toBe(410);
    expect(closed.body.code).toBe("CONNECTION_CLOSED");
  });

  it("thông báo từ người đã Block bị ẩn khỏi danh sách và không mở được", async () => {
    const { a, b, matchId } = await matchedPair();
    const [match] = await ofType(a, "match");
    await call(blockRoute, "POST", "/api/v1/blocks", { as: a, json: { matchId } });
    expect(await ofType(a, "match")).toHaveLength(0);
    expect((await open(a, match.id)).status).toBe(404);
    expect(b).toBeDefined();
  });

  it("thông báo Moment mới mở Discovery; hết check-in thì mời đăng Moment mới", async () => {
    const { a, b, venue } = await pairAtVenue();
    await publish(b, venue);
    const [notification] = await ofType(a, "new_moment");
    expect((await open(a, notification.id)).body).toEqual({ kind: "discovery" });
    await call(cancelCheckin, "DELETE", "/api/v1/checkins/current", { as: a });
    expect((await open(a, notification.id)).body).toEqual({ kind: "post_prompt" });
  });

  it("thông báo Moment hết hạn mở Moment đó và cho biết còn khám phá được không", async () => {
    const { a, venue, momentA } = await pairAtVenue();
    await publish(a, venue);
    await setExpiry(momentA, -1);
    const [expired] = await ofType(a, "moment_expired");
    const res = await open(a, expired.id);
    expect(res.body).toMatchObject({ kind: "expired_moment", canDiscover: true });
    expect(res.body.expiredMoment.id).toBe(momentA);
  });

  it("không mở được thông báo của người khác", async () => {
    const { a, b, momentB } = await pairAtVenue();
    await reactTo(a, momentB, "like");
    const [like] = await ofType(b, "like");
    expect((await open(a, like.id)).status).toBe(404);
    expect((await open(a, "nope")).status).toBe(404);
  });

  it("đánh dấu tất cả đã đọc, gọi lại không đánh dấu thêm", async () => {
    const { a, b, momentA, momentB } = await pairAtVenue();
    await reactTo(a, momentB, "like");
    await reactTo(b, momentA, "like");
    expect((await list(b)).body.unreadCount).toBeGreaterThan(0);
    const first = await call(readAllRoute, "POST", "/api/v1/notifications/read-all", { as: b });
    expect(first.body.markedRead).toBeGreaterThan(0);
    const second = await call(readAllRoute, "POST", "/api/v1/notifications/read-all", { as: b });
    expect(second.body).toEqual({ markedRead: 0, unreadCount: 0 });
    expect((await list(b)).body.unreadCount).toBe(0);
  });

  it("danh sách rỗng trả 200 và phân trang được", async () => {
    const lonely = await createUser();
    expect((await list(lonely)).body).toMatchObject({ data: [], unreadCount: 0 });

    const { a, b, momentA, momentB } = await pairAtVenue();
    await reactTo(a, momentB, "like");
    await reactTo(b, momentA, "like");
    const page1 = await list(b, "?limit=1");
    expect(page1.body.page.hasMore).toBe(true);
    const page2 = await list(b, `?limit=1&cursor=${page1.body.page.nextCursor}`);
    expect(page2.body.data[0].id).not.toBe(page1.body.data[0].id);
  });
});

describe("UC-14 cập nhật hồ sơ (TC-045, TC-024)", () => {
  const patch = (user: string, json: unknown) => call(patchMe, "PATCH", "/api/v1/users/me", { as: user, json });

  it("lưu các trường trong giới hạn; chỉ trường gửi lên thay đổi", async () => {
    const user = await createUser("QA An");
    const res = await patch(user, { bio: "x".repeat(160), interests: ["a", "b", "c", "d", "e"], lookingFor: "bạn" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ displayName: "QA An", interests: ["a", "b", "c", "d", "e"], lookingFor: "bạn" });
    const rename = await patch(user, { displayName: "Ab" });
    expect(rename.body.bio).toBe("x".repeat(160));
    expect(rename.body.displayName).toBe("Ab");
  });

  it("giá trị vượt giới hạn liệt kê đủ trường lỗi và không lưu một phần", async () => {
    const user = await createUser("QA An");
    const res = await patch(user, {
      displayName: "A",
      bio: "x".repeat(161),
      interests: ["1", "2", "3", "4", "5", "6"],
    });
    expect(res.status).toBe(422);
    expect(res.body.details.map((d: any) => d.field).sort()).toEqual(["bio", "displayName", "interests"]);
    const me = await call(getMe, "GET", "/api/v1/users/me", { as: user });
    expect(me.body).toMatchObject({ displayName: "QA An", bio: null, interests: [] });
  });

  it("biệt danh 31 ký tự bị từ chối, 30 ký tự được nhận", async () => {
    const user = await createUser();
    expect((await patch(user, { displayName: "a".repeat(31) })).status).toBe(422);
    expect((await patch(user, { displayName: "a".repeat(30) })).status).toBe(200);
  });

  it("gửi chuỗi rỗng xóa giới thiệu", async () => {
    const user = await createUser();
    await patch(user, { bio: "Có nội dung" });
    expect((await patch(user, { bio: "" })).body.bio).toBeNull();
  });

  it("tải ảnh đại diện hợp lệ và xem lại được; ảnh hỏng bị từ chối, hồ sơ giữ nguyên", async () => {
    const user = await createUser();
    const form = (photo: Uint8Array) => {
      const f = new FormData();
      f.set("avatar", new Blob([photo as BlobPart], { type: "image/jpeg" }), "a.jpg");
      f.set("bio", "Có ảnh");
      return f;
    };
    const bad = await call(patchMe, "PATCH", "/api/v1/users/me", { as: user, form: form(new TextEncoder().encode("x")) });
    expect(bad.status).toBe(415);
    expect((await call(getMe, "GET", "/api/v1/users/me", { as: user })).body.bio).toBeNull();

    const photo = jpeg(5);
    const ok = await call(patchMe, "PATCH", "/api/v1/users/me", { as: user, form: form(photo) });
    expect(ok.status).toBe(200);
    expect(ok.body.bio).toBe("Có ảnh");
    const file = ok.body.avatarUrl.split("/").pop();
    const media = await avatarRoute(
      new NextRequest(`http://localhost/api/v1/media/avatars/${file}`, { headers: { "x-dev-user-id": user } }),
      { params: Promise.resolve({ file }) },
    );
    expect(media.status).toBe(200);
    expect(new Uint8Array(await media.arrayBuffer())).toEqual(photo);
  });

  it("body không phải JSON object bị từ chối", async () => {
    const user = await createUser();
    expect((await patch(user, [1, 2])).status).toBe(422);
  });
});
