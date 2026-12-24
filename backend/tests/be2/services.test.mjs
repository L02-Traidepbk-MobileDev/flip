import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import ts from "typescript";

const ME = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const MOMENT = "30000000-0000-4000-8000-000000000002";
const MY_CHECKIN = "20000000-0000-4000-8000-000000000001";
const OTHER_CHECKIN = "20000000-0000-4000-8000-000000000002";
const LOCATION = "10000000-0000-4000-8000-000000000001";
const MATCH = "70000000-0000-4000-8000-000000000001";

class ApiError extends Error {
  constructor(status, code, message = code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const rows = (...items) => ({
  rows: items,
  rowCount: items.length,
});

const write = { rows: [], rowCount: 1 };

function step(pattern, result = rows()) {
  return { pattern, result };
}

function loadService(name, steps) {
  let index = 0;
  const effects = [];

  const client = {
    async query(query) {
      const expected = steps[index++];

      assert.ok(
        expected,
        `Unexpected database query: ${query}`,
      );

      assert.match(
        query.replace(/\s+/g, " "),
        expected.pattern,
      );

      return expected.result;
    },
  };

  const dependencies = {
    "@/lib/auth": {
      accountRestricted: () =>
        new ApiError(403, "ACCOUNT_RESTRICTED"),
    },

    "@/lib/database": {
      withTransaction: (work) => work(client),
      getDatabasePool: () => client,
    },

    "@/lib/http": {
      ApiError,
      notFound: () => new ApiError(404, "NOT_FOUND"),
      isUuid: (value) =>
        typeof value === "string" &&
        /^[0-9a-f-]{36}$/i.test(value),
    },

    "@/features/check-in/service": {
      findActiveCheckin: async () => ({
        check_in_id: MY_CHECKIN,
        location_id: LOCATION,
        active_moment_count: 1,
      }),

      endCheckin: async (_client, checkinId, reason) => {
        effects.push({
          action: "endCheckin",
          checkinId,
          reason,
        });
      },

      settleCurrentCheckin: async () => {
        effects.push({ action: "settleCheckin" });
      },
    },

    "@/features/check-in/serializers": {
      avatarUrl: (_origin, stored) => stored,
    },
  };

  const source = readFileSync(
    new URL(`../../src/features/${name}.ts`, import.meta.url),
    "utf8",
  );

  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const loadedModule = { exports: {} };

  const requireMock = (id) => {
    assert.ok(
      Object.hasOwn(dependencies, id),
      `Unknown dependency: ${id}`,
    );

    return dependencies[id];
  };

  compileFunction(
    compiled,
    ["require", "module", "exports"],
  )(requireMock, loadedModule, loadedModule.exports);

  return {
    service: loadedModule.exports,
    effects,

    done() {
      assert.equal(
        index,
        steps.length,
        "Not all expected database queries were executed",
      );
    },
  };
}

const target = {
  author_id: OTHER,
  check_in_id: OTHER_CHECKIN,
  location_id: LOCATION,
  moment_status: "ACTIVE",
  live: true,
  check_in_status: "ACTIVE",
};

const accounts = rows(
  { user_id: ME, restricted_at: null },
  { user_id: OTHER, restricted_at: null },
);

const reactionInput = {
  userId: ME,
  momentId: MOMENT,
  type: "like",
};

function initialReaction(previous = rows()) {
  return [
    step(/FROM moments m JOIN check_ins/, rows(target)),
    step(/ORDER BY user_id FOR UPDATE/, accounts),
    step(/FROM user_blocks/, rows({ blocked: false })),
    step(/FROM moment_reports/),
    step(/SELECT action_type FROM moment_interactions/, previous),
  ];
}

function newReaction(refreshed = target) {
  return [
    ...initialReaction(),
    step(/FROM moments m JOIN check_ins/, rows(refreshed)),
    step(/AS closed/, rows({ closed: false })),
    step(/INSERT INTO moment_interactions/, write),
    step(/INSERT INTO likes/, rows({ like_id: "new-like" })),
  ];
}

test("B4: first Like records one pending Like", async () => {
  const h = loadService("discovery/service", [
    ...newReaction(),
    step(/SELECT like_id FROM likes/),
    step(/INSERT INTO notifications/, write),
  ]);

  const result = await h.service.react(reactionInput);

  assert.equal(result.status, 201);
  assert.equal(result.body.matched, false);
  assert.equal(result.body.actionApplied, true);
  assert.equal(result.body.currentState, "liked");
  assert.equal(result.body.match, null);

  h.done();
});

test("C5: duplicate Like does not create records", async () => {
  const h = loadService("discovery/service", [
    ...initialReaction(rows({ action_type: "LIKE" })),
    step(/FROM matches mt JOIN users/),
  ]);

  const result = await h.service.react(reactionInput);

  assert.equal(result.status, 200);
  assert.equal(result.body.actionApplied, false);
  assert.equal(result.body.currentState, "liked");

  h.done();
});

test("B6: reciprocal Like creates one Match", async () => {
  const h = loadService("discovery/service", [
    ...newReaction(),
    step(/SELECT like_id FROM likes/, rows({
      like_id: "reciprocal-like",
    })),
    step(/UPDATE likes SET status = 'MATCHED'/, write),
    step(/FROM matches mt JOIN users/),
    step(/INSERT INTO matches/, rows({ match_id: MATCH })),
    step(/INSERT INTO notifications/, write),
    step(/FROM matches mt JOIN users/, rows({
      match_id: MATCH,
      matched_at: new Date("2026-12-18T00:00:00Z"),
      partner_id: OTHER,
      display_name: "Fixture Partner",
      avatar_url: null,
      bio: null,
      interests: [],
      last_message_id: null,
    })),
  ]);

  const result = await h.service.react(reactionInput);

  assert.equal(result.status, 201);
  assert.equal(result.body.matched, true);
  assert.equal(result.body.match.id, MATCH);

  h.done();
});

test("C3: Block is checked before returning an old reaction", async () => {
  const h = loadService("discovery/service", [
    step(/FROM moments m JOIN check_ins/, rows(target)),
    step(/ORDER BY user_id FOR UPDATE/, accounts),
    step(/FROM user_blocks/, rows({ blocked: true })),
  ]);

  await assert.rejects(
    h.service.react(reactionInput),
    { status: 410, code: "MOMENT_UNAVAILABLE" },
  );

  h.done();
});

test("B2: Moment hidden after account lock is rejected", async () => {
  const h = loadService("discovery/service", [
    ...initialReaction(),

    step(/FROM moments m JOIN check_ins/, rows({
      ...target,
      moment_status: "HIDDEN",
    })),
  ]);

  await assert.rejects(
    h.service.react(reactionInput),
    { status: 410, code: "MOMENT_UNAVAILABLE" },
  );

  h.done();
});

test("C5: revoked Match cannot be returned by replay", async () => {
  const h = loadService("discovery/service", [
    step(/FROM matches mt/),
  ]);

  await assert.rejects(
    h.service.validateReactionReplay(ME, {
      matched: true,
      match: { id: MATCH },
    }),
    { status: 410, code: "MOMENT_UNAVAILABLE" },
  );

  h.done();
});

const reportInput = {
  reporterId: ME,
  momentId: MOMENT,
  reason: "spam",
};

function initialReport() {
  return [
    step(/SELECT user_id FROM moments/, rows({
      user_id: OTHER,
    })),
    step(/ORDER BY user_id FOR UPDATE/, accounts),
    step(/FROM moment_reports/),
    step(/AS has_live_moment/, rows({
      check_in_id: MY_CHECKIN,
      location_id: LOCATION,
      has_live_moment: true,
    })),
    step(/AS is_excluded_by_match/, rows({
      check_in_id: OTHER_CHECKIN,
      location_id: LOCATION,
      is_available: true,
      is_blocked: false,
      is_passed: false,
      is_excluded_by_match: false,
    })),
    step(/INSERT INTO moment_reports/, write),
  ];
}

test("C1: one Report must not hide a Moment", async () => {
  const h = loadService("moderation/service", [
    ...initialReport(),
    step(/COUNT\(\*\).*FROM moment_reports/, rows({
      total: "1",
    })),
  ]);

  const result = await h.service.reportMoment(reportInput);

  assert.equal(result.status, 201);
  assert.equal(result.body.status, "received");
  assert.equal(h.effects.length, 0);

  h.done();
});

test("C1: second Report hides one Moment", async () => {
  const h = loadService("moderation/service", [
    ...initialReport(),
    step(/COUNT\(\*\).*FROM moment_reports/, rows({
      total: "2",
    })),
    step(/UPDATE moments SET status = 'HIDDEN'/, write),
    step(/COUNT\(\*\).*FROM moments/, rows({
      total: "1",
    })),
  ]);

  const result = await h.service.reportMoment(reportInput);

  assert.equal(result.status, 201);
  assert.deepEqual(h.effects, [
    { action: "settleCheckin" },
  ]);

  h.done();
});

test("C2: third hidden Moment triggers restriction", async () => {
  const h = loadService("moderation/service", [
    ...initialReport(),
    step(/COUNT\(\*\).*FROM moment_reports/, rows({
      total: "2",
    })),
    step(/UPDATE moments SET status = 'HIDDEN'/, write),
    step(/COUNT\(\*\).*FROM moments/, rows({
      total: "3",
    })),
    step(/UPDATE users SET restricted_at/, write),
    step(/UPDATE likes SET status = 'EXPIRED'/, write),
  ]);

  const result = await h.service.reportMoment(reportInput);

  assert.equal(result.status, 201);
  assert.deepEqual(h.effects, [
    {
      action: "endCheckin",
      checkinId: OTHER_CHECKIN,
      reason: "RESTRICTED",
    },
  ]);

  h.done();
});

test("UC-12: non-participant cannot Report in Chat", async () => {
  const h = loadService("moderation/connection-service", [
    step(/FROM matches/),
  ]);

  await assert.rejects(
    h.service.reportUserInChat({
      userId: ME,
      matchId: MATCH,
      reason: "harassment",
    }),
    { status: 404 },
  );

  h.done();
});

test("UC-12: Chat Report does not modify Match state", async () => {
  const match = {
    match_id: MATCH,
    user_1_id: ME,
    user_2_id: OTHER,
    ended_at: null,
  };

  const h = loadService("moderation/connection-service", [
    step(/FROM matches/, rows(match)),
    step(/ORDER BY user_id FOR UPDATE/, accounts),
    step(/FROM matches.*FOR UPDATE/, rows(match)),
    step(/FROM user_blocks/),
    step(/INSERT INTO user_reports/, write),
  ]);

  const result = await h.service.reportUserInChat({
    userId: ME,
    matchId: MATCH,
    reason: "harassment",
  });

  assert.equal(result.status, 201);
  assert.equal(result.body.status, "received");

  h.done();
});
