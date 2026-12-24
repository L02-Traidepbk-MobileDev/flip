/**
 * Trạng thái thay đổi giữa hai thao tác: Moment hết hạn, bị xóa, bị ẩn, Block,
 * đổi địa điểm lỗi, Like đồng thời.
 * Test case QA: TC-015, TC-016, TC-019, TC-029, TC-032, TC-033, TC-034.
 */
jest.mock("@/lib/database", () => require("./helpers/db").fakeDatabaseModule());

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { GET as currentCheckin } from "@/app/api/v1/checkins/current/route";
import { GET as deck } from "@/app/api/v1/discovery/deck/route";
import { DELETE as deleteMoment } from "@/app/api/v1/moments/[momentId]/route";
import { POST as reportRoute } from "@/app/api/v1/moments/[momentId]/reports/route";
import { GET as listNotifications } from "@/app/api/v1/notifications/route";
import { POST as openRoute } from "@/app/api/v1/notifications/[notificationId]/open/route";
import { GET as listVenues } from "@/app/api/v1/venues/route";
import { call, createUser, createVenue, newKey, north, ZONE_A, ZONE_B } from "./helpers/api";
import { resetDb, sql, startDb, stopDb } from "./helpers/db";
import { pairAtVenue, postMoment, publish, reactTo, setExpiry } from "./helpers/flows";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const checkinOf = async (user: string) =>
  (await call(currentCheckin, "GET", "/api/v1/checkins/current", { as: user })).body.checkin;

const deckIds = async (user: string) =>
  (await call(deck, "GET", "/api/v1/discovery/deck", { as: user })).body.data.map((c: { id: string }) => c.id);

const report = (user: string, momentId: string) =>
  call(reportRoute, "POST", `/api/v1/moments/${momentId}/reports`, {
    as: user,
    json: { reason: "spam" },
    params: { momentId },
    idempotencyKey: newKey(),
  });

async function openLikeNotification(user: string) {
  const list = await call(listNotifications, "GET", "/api/v1/notifications", { as: user });
  const like = list.body.data.find((n: { type: string }) => n.type === "like");
  return call(openRoute, "POST", `/api/v1/notifications/${like.id}/open`, {
    as: user,
    params: { notificationId: like.id },
  });
}

describe("Chuyển địa điểm lỗi rồi thành công (TC-015)", () => {
  it("lưu ảnh lỗi thì giữ check-in và Moment cũ; gửi lại thành công thì chuyển", async () => {
    const user = await createUser();
    const a = await createVenue("A");
    const b = await createVenue("B", ZONE_B);
    const first = await publish(user, a);
    const key = newKey();
    const switchToB = () =>
      postMoment(user, b, { at: ZONE_B, confirmVenueSwitch: true, idempotencyKey: key, seed: 7 });

    // Storage folder cannot be created: its path is a file.
    const storage = process.env.STORAGE_DIR;
    const blocked = path.join(mkdtempSync(path.join(tmpdir(), "flip-broken-")), "file");
    writeFileSync(blocked, "");
    process.env.STORAGE_DIR = blocked;
    const logged = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await switchToB()).status).toBeGreaterThanOrEqual(500);
    } finally {
      process.env.STORAGE_DIR = storage;
      logged.mockRestore();
    }
    expect(await checkinOf(user)).toMatchObject({ activeMomentCount: 1, venue: { id: a } });
    expect(await sql("SELECT moment_id, status FROM moments")).toEqual([{ moment_id: first, status: "ACTIVE" }]);

    expect((await switchToB()).status).toBe(201);
    expect(await checkinOf(user)).toMatchObject({ activeMomentCount: 1, venue: { id: b } });
    const [old] = await sql("SELECT status FROM moments WHERE moment_id = $1", [first]);
    expect(old.status).toBe("REMOVED");
  });
});

describe("Ra ngoài phạm vi (TC-016)", () => {
  it("lấy vị trí mới ở ngoài 150 m không tự xóa Moment hoặc kết thúc check-in", async () => {
    const { a, b, venue, momentA } = await pairAtVenue();
    const away = north(ZONE_A, 500);
    const res = await call(
      listVenues,
      "GET",
      `/api/v1/venues?latitude=${away.latitude}&longitude=${away.longitude}&accuracy=5&query=FLIP`,
      { as: a },
    );
    expect(res.status).toBe(200);
    // Only the generic "current area" entry is offered, not the venue left behind.
    expect(res.body.data.map((v: { venue: { id: string } }) => v.venue.id)).not.toContain(venue);
    expect((await postMoment(a, venue, { at: away })).status).toBeGreaterThanOrEqual(400);

    expect(await checkinOf(a)).toMatchObject({ activeMomentCount: 1, venue: { id: venue } });
    expect(await deckIds(b)).toEqual([momentA]);
  });
});

describe("Moment cuối hết hạn (TC-019)", () => {
  it("Like đang chờ hết hiệu lực và không tạo Match ở check-in mới", async () => {
    const { a, b, venue, momentA, momentB } = await pairAtVenue();
    await reactTo(a, momentB, "like");
    await setExpiry(momentB, -1);

    expect((await reactTo(b, momentA, "like")).status).toBe(403);
    await publish(b, venue);
    expect((await sql("SELECT status FROM likes"))).toEqual([{ status: "EXPIRED" }]);

    const res = await reactTo(b, momentA, "like");
    expect(res.body).toMatchObject({ matched: false, currentState: "liked" });
    expect(await sql("SELECT 1 FROM matches")).toHaveLength(0);
  });
});

describe("Pass sau khi đã Report (TC-029)", () => {
  it("không ghi Pass mới", async () => {
    const { a, momentB } = await pairAtVenue();
    expect((await report(a, momentB)).status).toBe(201);
    const res = await reactTo(a, momentB, "pass");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ actionApplied: false, currentState: "reported" });
    expect(await sql("SELECT 1 FROM moment_interactions")).toHaveLength(0);
  });
});

describe("Hai Like đối ứng gửi cùng lúc (TC-032)", () => {
  it("chỉ tạo một Match và một thông báo Match cho mỗi người", async () => {
    const { a, b, momentA, momentB } = await pairAtVenue();
    const results = await Promise.all([
      reactTo(a, momentB, "like", newKey()),
      reactTo(b, momentA, "like", newKey()),
      reactTo(a, momentB, "like", newKey()),
      reactTo(b, momentA, "like", newKey()),
    ]);
    expect(results.every((r) => r.status < 300)).toBe(true);
    expect(results.some((r) => r.body.matched)).toBe(true);
    expect(await sql("SELECT 1 FROM matches")).toHaveLength(1);
    expect(await sql("SELECT 1 FROM likes")).toHaveLength(2);
    expect(await sql("SELECT 1 FROM notifications WHERE type = 'MATCH'")).toHaveLength(2);
  });
});

describe("Kiểm tra lại quyền trên thẻ cũ (TC-033)", () => {
  const expectRefused = async (user: string, momentId: string) => {
    const res = await reactTo(user, momentId, "like");
    expect(res.status).toBe(410);
    expect(res.body.code).toBe("MOMENT_UNAVAILABLE");
    expect(await sql("SELECT 1 FROM likes")).toHaveLength(0);
  };

  it("Moment đã xóa (B còn Moment khác)", async () => {
    const { a, b, venue, momentB } = await pairAtVenue();
    await publish(b, venue);
    await call(deleteMoment, "DELETE", `/api/v1/moments/${momentB}`, { as: b, params: { momentId: momentB } });
    await expectRefused(a, momentB);
  });

  it("Moment đã bị ẩn do hai Report", async () => {
    const { a, b, venue, momentB } = await pairAtVenue();
    await publish(b, venue);
    for (const name of ["QA-C", "QA-D"]) {
      const reporter = await createUser(name);
      await publish(reporter, venue);
      expect((await report(reporter, momentB)).status).toBe(201);
    }
    await expectRefused(a, momentB);
  });

  it("một trong hai bên đã Block", async () => {
    for (const aBlocks of [true, false]) {
      await resetDb();
      const { a, b, momentB } = await pairAtVenue();
      await sql("INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2)", aBlocks ? [a, b] : [b, a]);
      await expectRefused(a, momentB);
    }
  });

  it("check-in của B đã kết thúc", async () => {
    const { a, b, momentB } = await pairAtVenue();
    await call(deleteMoment, "DELETE", `/api/v1/moments/${momentB}`, { as: b, params: { momentId: momentB } });
    await expectRefused(a, momentB);
  });
});

describe("Mở thông báo Like khi Moment đã đổi trạng thái (TC-034)", () => {
  /** B liked A. B has two Moments: the first has expired, the second is live. */
  async function likedByB() {
    const pair = await pairAtVenue();
    await reactTo(pair.b, pair.momentA, "like");
    const second = await publish(pair.b, pair.venue);
    await setExpiry(pair.momentB, -1);
    return { ...pair, second };
  }

  it("Moment đầu hết hạn thì mở Moment khác còn hạn cùng check-in", async () => {
    const { a, second } = await likedByB();
    const res = await openLikeNotification(a);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ kind: "moment", moment: { id: second } });
  });

  it.each([
    ["Pass", (a: string, m: string) => reactTo(a, m, "pass")],
    ["Report", report],
  ])("không mở lại Moment đã %s", async (_name, act) => {
    const { a, second } = await likedByB();
    await act(a, second);
    const res = await openLikeNotification(a);
    expect(res.status).toBe(410);
    expect(res.body.code).toBe("MOMENT_UNAVAILABLE");
  });
});
