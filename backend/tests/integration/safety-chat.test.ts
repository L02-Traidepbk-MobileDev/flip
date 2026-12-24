/**
 * Report, Block, Unmatch và Chat (UC-08, UC-11, UC-12, UC-13, UC-18).
 * Test case QA: TC-037 – TC-044.
 */
jest.mock("@/lib/database", () => require("./helpers/db").fakeDatabaseModule());

import { POST as reportMomentRoute } from "@/app/api/v1/moments/[momentId]/reports/route";
import { POST as reportChatRoute } from "@/app/api/v1/matches/[matchId]/reports/route";
import { POST as blockRoute } from "@/app/api/v1/blocks/route";
import { GET as getMatch, DELETE as unmatchRoute } from "@/app/api/v1/matches/[matchId]/route";
import { GET as listMatches } from "@/app/api/v1/matches/route";
import { GET as listMessages, POST as sendRoute } from "@/app/api/v1/matches/[matchId]/messages/route";
import { GET as deck } from "@/app/api/v1/discovery/deck/route";
import { GET as currentCheckin } from "@/app/api/v1/checkins/current/route";
import { call, createUser, newKey } from "./helpers/api";
import { resetDb, sql, startDb, stopDb } from "./helpers/db";
import { matchedPair, pairAtVenue, postMoment, publish, reactTo, setExpiry } from "./helpers/flows";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const reportMoment = (user: string, momentId: string, reason: unknown = "spam", idempotencyKey?: string) =>
  call(reportMomentRoute, "POST", `/api/v1/moments/${momentId}/reports`, {
    as: user,
    json: { reason },
    params: { momentId },
    idempotencyKey,
  });

const send = (user: string, matchId: string, content: string, key = newKey()) =>
  call(sendRoute, "POST", `/api/v1/matches/${matchId}/messages`, {
    as: user,
    json: { content },
    params: { matchId },
    idempotencyKey: key,
  });

const messages = (user: string, matchId: string, query = "") =>
  call(listMessages, "GET", `/api/v1/matches/${matchId}/messages${query}`, { as: user, params: { matchId } });

const block = (user: string, matchId: string, idempotencyKey?: string) =>
  call(blockRoute, "POST", "/api/v1/blocks", { as: user, json: { matchId }, idempotencyKey });

const deckIds = async (user: string) =>
  (await call(deck, "GET", "/api/v1/discovery/deck", { as: user })).body.data.map((c: any) => c.id);

/** A third user C checked in at the same venue as A and B. */
async function trio() {
  const pair = await pairAtVenue();
  const c = await createUser("QA-C");
  await publish(c, pair.venue);
  return { ...pair, c };
}

describe("UC-08 Report Moment (TC-037)", () => {
  it("lý do sai bị từ chối và không ghi Report", async () => {
    const { a, momentB } = await pairAtVenue();
    expect((await reportMoment(a, momentB, null)).status).toBe(422);
    expect((await reportMoment(a, momentB, "other")).status).toBe(422);
    expect(await sql("SELECT 1 FROM moment_reports")).toHaveLength(0);
  });

  it("Report thành công loại thẻ khỏi deck; gửi trùng không tăng đếm", async () => {
    const { a, momentB } = await pairAtVenue();
    const first = await reportMoment(a, momentB);
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ status: "received" });
    expect(await deckIds(a)).not.toContain(momentB);

    const again = await reportMoment(a, momentB, "harassment");
    expect(again.status).toBe(200);
    expect(await sql("SELECT 1 FROM moment_reports")).toHaveLength(1);
  });

  it("đã Report thì không Like được thẻ đó nữa", async () => {
    const { a, momentB } = await pairAtVenue();
    await reportMoment(a, momentB);
    const like = await reactTo(a, momentB, "like");
    expect(like.body.currentState).toBe("reported");
    expect(await sql("SELECT 1 FROM likes")).toHaveLength(0);
  });

  it("người không có check-in hợp lệ không Report được", async () => {
    const { momentB } = await pairAtVenue();
    const outsider = await createUser();
    const res = await reportMoment(outsider, momentB);
    expect(res.status).toBe(403);
    expect(await sql("SELECT 1 FROM moment_reports")).toHaveLength(0);
  });
});

describe("Ngưỡng Report và hạn chế tài khoản (TC-038, TC-039)", () => {
  it("1 Report chưa ẩn; 2 Report từ 2 người khác nhau ẩn Moment với mọi người", async () => {
    const { a, b, c, momentB } = await trio();
    await reportMoment(a, momentB);
    expect(await deckIds(c)).toContain(momentB);
    const [{ status: afterOne }] = await sql<{ status: string }>("SELECT status FROM moments WHERE moment_id = $1", [momentB]);
    expect(afterOne).toBe("ACTIVE");

    await reportMoment(c, momentB);
    const [{ status }] = await sql<{ status: string }>("SELECT status FROM moments WHERE moment_id = $1", [momentB]);
    expect(status).toBe("HIDDEN");
    const [{ restricted_at }] = await sql<{ restricted_at: Date | null }>(
      "SELECT restricted_at FROM users WHERE user_id = $1",
      [b],
    );
    expect(restricted_at).toBeNull();
  });

  it("Report lặp từ cùng một người không đủ ngưỡng ẩn", async () => {
    const { a, momentB } = await pairAtVenue();
    await reportMoment(a, momentB);
    await reportMoment(a, momentB, "harassment");
    const [{ status }] = await sql<{ status: string }>("SELECT status FROM moments WHERE moment_id = $1", [momentB]);
    expect(status).toBe("ACTIVE");
  });

  it("Moment vi phạm thứ ba hạn chế tài khoản: kết thúc check-in, gỡ Moment, vô hiệu Like, giữ Match", async () => {
    const { a, b, c, venue } = await trio();
    const d = await createUser("QA-D");
    await publish(d, venue);
    // B and A already matched before the violations; C and D are the reporters.
    const momentA = (await sql<{ moment_id: string }>("SELECT moment_id FROM moments WHERE user_id = $1", [a]))[0].moment_id;
    const firstB = (await sql<{ moment_id: string }>("SELECT moment_id FROM moments WHERE user_id = $1", [b]))[0].moment_id;
    await reactTo(a, firstB, "like");
    const matched = await reactTo(b, momentA, "like");
    const matchId = matched.body.match.id;

    const violations = [firstB, await publish(b, venue), await publish(b, venue)];
    const spare = await publish(b, venue);
    await reactTo(d, spare, "like"); // pending Like from D to B

    for (const moment of violations) {
      expect((await reportMoment(c, moment)).status).toBe(201);
      expect((await reportMoment(d, moment)).status).toBe(201);
    }

    const [user] = await sql<{ restricted_at: Date | null }>("SELECT restricted_at FROM users WHERE user_id = $1", [b]);
    expect(user.restricted_at).not.toBeNull();
    const [spareRow] = await sql<{ status: string }>("SELECT status FROM moments WHERE moment_id = $1", [spare]);
    expect(spareRow.status).toBe("REMOVED");
    const [checkin] = await sql<{ status: string; end_reason: string }>(
      "SELECT status, end_reason FROM check_ins WHERE user_id = $1",
      [b],
    );
    expect(checkin).toEqual({ status: "ENDED", end_reason: "RESTRICTED" });
    const pending = await sql("SELECT 1 FROM likes WHERE status = 'PENDING' AND liked_user_id = $1", [b]);
    expect(pending).toHaveLength(0);

    const status = await call(currentCheckin, "GET", "/api/v1/checkins/current", { as: b });
    expect(status.body.restricted).toBe(true);
    expect((await postMoment(b, venue)).body.code).toBe("ACCOUNT_RESTRICTED");
    expect((await call(deck, "GET", "/api/v1/discovery/deck", { as: b })).status).toBe(403);

    // Existing Match and Chat are not closed automatically.
    expect((await call(getMatch, "GET", `/api/v1/matches/${matchId}`, { as: b, params: { matchId } })).status).toBe(200);
  });

  it("Report trong Chat không cộng vào bộ đếm vi phạm Moment", async () => {
    const { a, b, matchId } = await matchedPair();
    const res = await call(reportChatRoute, "POST", `/api/v1/matches/${matchId}/reports`, {
      as: a,
      json: { reason: "harassment" },
      params: { matchId },
    });
    expect(res.status).toBe(201);
    expect(await sql("SELECT 1 FROM moment_reports")).toHaveLength(0);
    const [user] = await sql<{ restricted_at: Date | null }>("SELECT restricted_at FROM users WHERE user_id = $1", [b]);
    expect(user.restricted_at).toBeNull();
  });
});

describe("UC-12 Report Chat (TC-040)", () => {
  it("không tự Block hay Unmatch; lý do sai bị từ chối; người ngoài không Report được", async () => {
    const { a, matchId } = await matchedPair();
    const outsider = await createUser();
    const report = (user: string, reason: unknown) =>
      call(reportChatRoute, "POST", `/api/v1/matches/${matchId}/reports`, { as: user, json: { reason }, params: { matchId } });

    expect((await report(a, "spam")).status).toBe(422);
    expect((await report(outsider, "harassment")).status).toBe(404);
    expect((await report(a, "fake_or_spam")).status).toBe(201);

    expect(await sql("SELECT 1 FROM user_blocks")).toHaveLength(0);
    const [match] = await sql<{ ended_at: Date | null }>("SELECT ended_at FROM matches");
    expect(match.ended_at).toBeNull();
  });
});

describe("UC-13 Block (TC-041)", () => {
  it("Block đóng kết nối hai chiều; Block lại không tạo bản ghi trùng", async () => {
    const { a, b, matchId } = await matchedPair();
    const first = await block(a, matchId);
    expect(first.status).toBe(201);
    const again = await block(a, matchId);
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(first.body.id);
    expect(await sql("SELECT 1 FROM user_blocks")).toHaveLength(1);

    const [match] = await sql<{ end_reason: string }>("SELECT end_reason FROM matches");
    expect(match.end_reason).toBe("BLOCK");
    for (const user of [a, b]) {
      expect((await send(user, matchId, "xin chào")).status).toBe(403);
      expect((await messages(user, matchId)).status).toBe(403);
      expect((await call(getMatch, "GET", `/api/v1/matches/${matchId}`, { as: user, params: { matchId } })).status).not.toBe(200);
      expect((await call(listMatches, "GET", "/api/v1/matches", { as: user })).body.data).toEqual([]);
    }
  });

  it("sau Block không còn thấy nhau trong Discovery, kể cả check-in mới", async () => {
    const { a, b, venue, matchId } = await matchedPair();
    await block(b, matchId);
    const newA = await publish(a, venue);
    expect(await deckIds(b)).not.toContain(newA);
    const res = await reactTo(b, newA, "like");
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("matchId không hợp lệ hoặc không thuộc về mình bị từ chối", async () => {
    const { matchId } = await matchedPair();
    const outsider = await createUser();
    expect((await call(blockRoute, "POST", "/api/v1/blocks", { as: outsider, json: { matchId: "x" } })).status).toBe(422);
    expect((await block(outsider, matchId)).status).toBe(404);
  });
});

describe("UC-18 Unmatch (TC-042)", () => {
  it("Unmatch đóng kết nối, không tạo Block, không Match lại trong cùng cặp check-in", async () => {
    const { a, b, momentA, momentB, matchId } = await matchedPair();
    const res = await call(unmatchRoute, "DELETE", `/api/v1/matches/${matchId}`, { as: a, params: { matchId } });
    expect(res.status).toBe(204);
    expect((await call(unmatchRoute, "DELETE", `/api/v1/matches/${matchId}`, { as: a, params: { matchId } })).status).toBe(204);
    expect(await sql("SELECT 1 FROM user_blocks")).toHaveLength(0);
    expect((await send(b, matchId, "còn đó không?")).status).toBe(403);

    await reactTo(a, momentB, "like");
    await reactTo(b, momentA, "like");
    expect(await sql("SELECT 1 FROM matches WHERE ended_at IS NULL")).toHaveLength(0);
  });

  it("cả hai check-in mới thì có thể khám phá và Match lại", async () => {
    const { a, b, venue, momentA, momentB, matchId } = await matchedPair();
    await call(unmatchRoute, "DELETE", `/api/v1/matches/${matchId}`, { as: a, params: { matchId } });
    await setExpiry(momentA, -1);
    await setExpiry(momentB, -1);
    const newA = await publish(a, venue);
    const newB = await publish(b, venue);
    expect(await deckIds(a)).toContain(newB);
    await reactTo(a, newB, "like");
    const res = await reactTo(b, newA, "like");
    expect(res.body.matched).toBe(true);
  });
});

describe("UC-11 Chat (TC-043, TC-044)", () => {
  it("gửi tin sau Match; hai bên thấy cùng một tin", async () => {
    const { a, b, matchId } = await matchedPair();
    const sent = await send(a, matchId, "Xin chào FLIP 01");
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ matchId, senderId: a, content: "Xin chào FLIP 01" });

    const seenByB = await messages(b, matchId);
    expect(seenByB.status).toBe(200);
    expect(seenByB.body.data).toHaveLength(1);
    expect(seenByB.body.data[0].id).toBe(sent.body.id);

    const list = await call(listMatches, "GET", "/api/v1/matches", { as: b });
    expect(list.body.data[0].lastMessage.content).toBe("Xin chào FLIP 01");
  });

  it("gửi lại cùng request ID không nhân đôi tin; khác nội dung bị từ chối", async () => {
    const { a, matchId } = await matchedPair();
    const key = newKey();
    const first = await send(a, matchId, "một lần", key);
    const retry = await send(a, matchId, "một lần", key);
    expect(retry.status).toBe(201);
    expect(retry.body.id).toBe(first.body.id);
    expect(await sql("SELECT 1 FROM messages")).toHaveLength(1);
    expect((await send(a, matchId, "nội dung khác", key)).status).toBe(409);
  });

  it("tin rỗng hoặc thiếu Idempotency-Key không được gửi", async () => {
    const { a, matchId } = await matchedPair();
    expect((await send(a, matchId, "   ")).status).toBe(422);
    const noKey = await call(sendRoute, "POST", `/api/v1/matches/${matchId}/messages`, {
      as: a,
      json: { content: "hi" },
      params: { matchId },
    });
    expect(noKey.status).toBe(422);
    expect(await sql("SELECT 1 FROM messages")).toHaveLength(0);
  });

  it("người ngoài Match không đọc hay gửi được", async () => {
    const { matchId } = await matchedPair();
    const outsider = await createUser();
    expect((await send(outsider, matchId, "hi")).status).toBe(404);
    expect((await messages(outsider, matchId)).status).toBe(404);
  });

  it("chưa Match thì không có cuộc trò chuyện", async () => {
    const { a } = await pairAtVenue();
    expect((await call(listMatches, "GET", "/api/v1/matches", { as: a })).body.data).toEqual([]);
  });

  it("Moment và check-in hết hạn không đóng Chat đã Match", async () => {
    const { a, b, momentA, momentB, matchId } = await matchedPair();
    await setExpiry(momentA, -1);
    await setExpiry(momentB, -1);
    expect((await send(a, matchId, "vẫn nói chuyện được")).status).toBe(201);
    expect((await messages(b, matchId)).body.data).toHaveLength(1);
  });

  it("phân trang lịch sử tin nhắn", async () => {
    const { a, b, matchId } = await matchedPair();
    for (let i = 1; i <= 3; i++) await send(i % 2 ? a : b, matchId, `tin ${i}`);
    const page1 = await messages(a, matchId, "?limit=2");
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.page.hasMore).toBe(true);
    const page2 = await messages(a, matchId, `?limit=2&cursor=${page1.body.page.nextCursor}`);
    expect(page2.body.data).toHaveLength(1);
    const all = [...page1.body.data, ...page2.body.data].map((m: any) => m.content).sort();
    expect(all).toEqual(["tin 1", "tin 2", "tin 3"]);
  });
});
