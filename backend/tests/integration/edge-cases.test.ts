/**
 * Validation and error branches that the flow tests do not reach: malformed
 * requests, bad cursors, replays and access by the wrong account.
 * Test case QA: TC-018, TC-022, TC-024, TC-037, TC-043, TC-044, TC-045.
 */
jest.mock("@/lib/database", () => require("./helpers/db").fakeDatabaseModule());

import { GET as listMatches } from "@/app/api/v1/matches/route";
import { GET as readMessages, POST as sendMessage } from "@/app/api/v1/matches/[matchId]/messages/route";
import { POST as postMomentRoute } from "@/app/api/v1/moments/route";
import { POST as reportRoute } from "@/app/api/v1/moments/[momentId]/reports/route";
import { PATCH as updateMe } from "@/app/api/v1/users/me/route";
import { encodeCursor } from "@/lib/http";
import { call, createUser, createVenue, momentForm, newKey } from "./helpers/api";
import { resetDb, sql, startDb, stopDb } from "./helpers/db";
import { matchedPair, pairAtVenue, publish } from "./helpers/flows";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const badCursors = [
  "không-phải-base64",
  encodeCursor({ t: "2026-01-01", id: "x" }),
  encodeCursor({ t: "2026-13-45T99:99:99.000000Z", id: "00000000-0000-4000-8000-000000000001" }),
];

describe("Phân trang Match và tin nhắn", () => {
  it("limit ngoài 1–50 và cursor hỏng trả 422", async () => {
    const { a, matchId } = await matchedPair();
    for (const query of ["limit=0", "limit=51", "limit=abc", ...badCursors.map((c) => `cursor=${c}`)]) {
      const matches = await call(listMatches, "GET", `/api/v1/matches?${query}`, { as: a });
      expect(matches.status).toBe(422);
      const messages = await call(readMessages, "GET", `/api/v1/matches/${matchId}/messages?${query}`, {
        as: a,
        params: { matchId },
      });
      expect(messages.status).toBe(422);
    }
  });

  it("người ngoài Match không đọc và không gửi được tin", async () => {
    const { matchId } = await matchedPair();
    const outsider = await createUser("QA-C");
    const read = await call(readMessages, "GET", `/api/v1/matches/${matchId}/messages`, { as: outsider, params: { matchId } });
    expect(read.status).toBe(404);
    const sent = await call(sendMessage, "POST", `/api/v1/matches/${matchId}/messages`, {
      as: outsider,
      params: { matchId },
      json: { content: "xin chào" },
      idempotencyKey: newKey(),
    });
    expect(sent.status).toBe(404);
  });

  it("dùng lại Idempotency-Key với nội dung tin khác trả 409 (TC-044)", async () => {
    const { a, matchId } = await matchedPair();
    const key = newKey();
    const send = (content: string) =>
      call(sendMessage, "POST", `/api/v1/matches/${matchId}/messages`, { as: a, params: { matchId }, json: { content }, idempotencyKey: key });
    expect((await send("Tin nhắn kiểm thử FLIP 01")).status).toBe(201);
    const reused = await send("Nội dung khác");
    expect(reused.status).toBe(409);
    expect(await sql("SELECT 1 FROM messages")).toHaveLength(1);
  });
});

describe("POST /moments: request sai định dạng (TC-022, TC-024)", () => {
  it("thiếu Idempotency-Key bị từ chối, không tạo Moment", async () => {
    const venue = await createVenue();
    const user = await createUser();
    const res = await call(postMomentRoute, "POST", "/api/v1/moments", { as: user, form: momentForm({ venueId: venue }) });
    expect(res.status).toBe(422);
    expect(res.body.details[0].field).toBe("Idempotency-Key");
    expect(await sql("SELECT 1 FROM moments")).toHaveLength(0);
  });

  it("body JSON thay vì multipart, thiếu venueId, thiếu hoặc sai tọa độ", async () => {
    const venue = await createVenue();
    const user = await createUser();
    const json = await call(postMomentRoute, "POST", "/api/v1/moments", { as: user, json: { venueId: venue }, idempotencyKey: newKey() });
    expect(json.status).toBe(422);

    const noVenue = momentForm({ venueId: venue });
    noVenue.delete("venueId");
    expect((await call(postMomentRoute, "POST", "/api/v1/moments", { as: user, form: noVenue, idempotencyKey: newKey() })).status).toBe(422);

    const noGps = momentForm({ venueId: venue });
    noGps.delete("latitude");
    noGps.delete("longitude");
    const missing = await call(postMomentRoute, "POST", "/api/v1/moments", { as: user, form: noGps, idempotencyKey: newKey() });
    expect(missing.status).toBe(422);
    expect(missing.body.code).toBe("LOCATION_UNAVAILABLE");

    const badGps = momentForm({ venueId: venue, at: { latitude: 999, longitude: 106 } });
    expect((await call(postMomentRoute, "POST", "/api/v1/moments", { as: user, form: badGps, idempotencyKey: newKey() })).status).toBe(422);
    expect(await sql("SELECT 1 FROM moments")).toHaveLength(0);
  });
});

describe("Report Moment: nhánh lỗi (TC-037)", () => {
  it("không Report được Moment của chính mình hoặc Moment không tồn tại", async () => {
    const { a, momentA } = await pairAtVenue();
    const own = await call(reportRoute, "POST", `/api/v1/moments/${momentA}/reports`, {
      as: a,
      params: { momentId: momentA },
      json: { reason: "spam" },
      idempotencyKey: newKey(),
    });
    expect(own.status).toBe(410);
    const unknown = "00000000-0000-4000-8000-0000000000ff";
    const missing = await call(reportRoute, "POST", `/api/v1/moments/${unknown}/reports`, {
      as: a,
      params: { momentId: unknown },
      json: { reason: "spam" },
      idempotencyKey: newKey(),
    });
    expect(missing.status).toBe(410);
  });

  it("Report lại cùng Moment bằng key mới trả 200, không đếm thêm", async () => {
    const { a, momentB } = await pairAtVenue();
    const report = () =>
      call(reportRoute, "POST", `/api/v1/moments/${momentB}/reports`, {
        as: a,
        params: { momentId: momentB },
        json: { reason: "spam" },
        idempotencyKey: newKey(),
      });
    expect((await report()).status).toBe(201);
    expect((await report()).status).toBe(200);
    expect(await sql("SELECT 1 FROM moment_reports")).toHaveLength(1);
  });

  it("tài khoản bị hạn chế không Report được", async () => {
    const { a, momentB } = await pairAtVenue();
    await sql("UPDATE users SET restricted_at = NOW() WHERE user_id = $1", [a]);
    const res = await call(reportRoute, "POST", `/api/v1/moments/${momentB}/reports`, {
      as: a,
      params: { momentId: momentB },
      json: { reason: "spam" },
      idempotencyKey: newKey(),
    });
    expect(res.status).toBe(403);
  });
});

describe("PATCH /users/me: dữ liệu sai (TC-045)", () => {
  const patch = (user: string, json: unknown) => call(updateMe, "PATCH", "/api/v1/users/me", { as: user, json });

  it("từ chối biệt danh trống, bio không phải chuỗi, sở thích sai kiểu hoặc quá 30 ký tự", async () => {
    const user = await createUser("QA-A");
    for (const body of [
      { displayName: "   " },
      { bio: 123 },
      { interests: "Cà phê" },
      { interests: [1, 2] },
      { interests: ["x".repeat(31)] },
    ]) {
      const res = await patch(user, body);
      expect(res.status).toBe(422);
    }
    const [row] = await sql<{ display_name: string }>("SELECT display_name FROM users WHERE user_id = $1", [user]);
    expect(row.display_name).toBe("QA-A");
  });

  it("multipart có interests không phải mảng JSON bị từ chối", async () => {
    const user = await createUser();
    const form = new FormData();
    form.set("interests", "[không phải json");
    const res = await call(updateMe, "PATCH", "/api/v1/users/me", { as: user, form });
    expect(res.status).toBe(422);
    expect(res.body.details[0].field).toBe("interests");
  });
});

describe("Nhiều Moment trong cùng check-in (TC-018)", () => {
  it("mỗi lần đăng tạo một Moment riêng", async () => {
    const venue = await createVenue();
    const user = await createUser();
    const first = await publish(user, venue);
    const second = await publish(user, venue);
    expect(first).not.toBe(second);
    expect(await sql("SELECT 1 FROM moments WHERE user_id = $1", [user])).toHaveLength(2);
  });
});
