// Checks the mobile Sentry pipeline (TC-056) without a phone: sends to the
// project of EXPO_PUBLIC_SENTRY_DSN (mobile/.env.local) the same counters and
// error report the app emits (mobile/src/services/monitoring.ts, api.ts) for
// a scripted session, in environment qa-test. Then check on Sentry that
// Explore > Metrics gives 50% Moment success and 2/5 Discovery photos viewed.
//
//   npm run sentry:mobile-check
//
// Exclude environment qa-test when analysing real usage.
import { readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import * as Sentry from "@sentry/node";

const env = readFileSync(path.join(process.cwd(), "..", "mobile", ".env.local"), "utf8");
const dsn = env.match(/^EXPO_PUBLIC_SENTRY_DSN=(.+)$/m)?.[1].trim();
if (!dsn) throw new Error("EXPO_PUBLIC_SENTRY_DSN not set in mobile/.env.local");
const runId = `qa-${Date.now()}`;

Sentry.init({
  dsn,
  environment: "qa-test",
  release: "flip@qa-pipeline-check",
  sendDefaultPii: false,
  tracesSampleRate: 0,
  defaultIntegrations: false,
  initialScope: { tags: { qa_run: runId } },
});

// Same shape as monitoring.ts: track() and reportError().
const track = (event, attributes = {}) => {
  Sentry.metrics.count(event, 1, { attributes: { ...attributes, qa_run: runId } });
};
const reportError = (error, context) => Sentry.captureException(error, { tags: { ...context, qa_run: runId } });

// Moment funnel: one attempt succeeds, one fails before the server confirms.
const ok = randomUUID();
track("moment_create_started", { attemptId: ok });
track("moment_create_success", { attemptId: ok });
const failed = randomUUID();
track("moment_create_started", { attemptId: failed });
track("api_network_error");

// Discovery: deck of 5, two photos shown, one photo opened from a notification.
track("discovery_photo_view", { position: 1, deckSize: 5, fromNotification: false });
track("discovery_photo_view", { position: 2, deckSize: 5, fromNotification: false });
track("discovery_photo_view", { position: 1, deckSize: 1, fromNotification: true });
track("match_created");

// api.ts reports 5xx answers with the path only (no query string).
reportError(new Error("API 500 GET /api/v1/discovery/deck"), { status: 500, code: "INTERNAL_ERROR" });

await Sentry.flush(10000);
console.log(`sent, qa_run=${runId}, failedAttempt=${failed.slice(0, 8)}, okAttempt=${ok.slice(0, 8)}`);
