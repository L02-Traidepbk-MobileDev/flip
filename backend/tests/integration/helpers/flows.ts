import { POST as postMomentRoute } from "@/app/api/v1/moments/route";
import { POST as reactRoute } from "@/app/api/v1/moments/[momentId]/reactions/route";
import { call, createUser, createVenue, momentForm, newKey } from "./api";
import { sql } from "./db";

type MomentOptions = Omit<Parameters<typeof momentForm>[0], "venueId"> & { idempotencyKey?: string };

/** Publishes a Moment through POST /moments and returns the response. */
export function postMoment(userId: string, venueId: string, options: MomentOptions = {}) {
  const { idempotencyKey, ...fields } = options;
  return call(postMomentRoute, "POST", "/api/v1/moments", {
    as: userId,
    form: momentForm({ venueId, ...fields }),
    idempotencyKey: idempotencyKey ?? newKey(),
  });
}

/** Publishes a Moment and returns its id (fails the test if it is refused). */
export async function publish(userId: string, venueId: string, options: MomentOptions = {}): Promise<string> {
  const res = await postMoment(userId, venueId, options);
  if (res.status !== 201) throw new Error(`POST /moments: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.moment.id;
}

export function reactTo(userId: string, momentId: string, type: "like" | "pass", idempotencyKey?: string) {
  return call(reactRoute, "POST", `/api/v1/moments/${momentId}/reactions`, {
    as: userId,
    json: { type },
    params: { momentId },
    idempotencyKey,
  });
}

/**
 * Moves a Moment in time so that it expires `secondsFromNow` from now
 * (negative: already expired). Keeps the table's 2-hour and 5-minute rules.
 */
export async function setExpiry(momentId: string, secondsFromNow: number) {
  await sql(
    `UPDATE moments
        SET published_at = NOW() - interval '2 hours' + make_interval(secs => $2),
            expires_at = NOW() + make_interval(secs => $2),
            location_verified_at = NOW() - interval '2 hours' + make_interval(secs => $2)
      WHERE moment_id = $1`,
    [momentId, secondsFromNow],
  );
  await sql(
    `UPDATE check_ins c SET started_at = LEAST(c.started_at, m.published_at)
       FROM moments m WHERE m.moment_id = $1 AND m.check_in_id = c.check_in_id`,
    [momentId],
  );
}

/** Two users (A, B) checked in at the same venue, each with one Moment. */
export async function pairAtVenue() {
  const venue = await createVenue();
  const a = await createUser("QA-A");
  const b = await createUser("QA-B");
  const momentA = await publish(a, venue);
  const momentB = await publish(b, venue);
  return { venue, a, b, momentA, momentB };
}

/** A and B matched (A likes B's Moment, then B likes A's). */
export async function matchedPair() {
  const pair = await pairAtVenue();
  await reactTo(pair.a, pair.momentB, "like");
  const res = await reactTo(pair.b, pair.momentA, "like");
  if (!res.body?.matched) throw new Error(`expected a Match: ${JSON.stringify(res.body)}`);
  return { ...pair, matchId: res.body.match.id as string };
}
