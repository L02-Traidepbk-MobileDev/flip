import { requireUser } from "@/lib/auth";
import { isUuid, notFound, publicOrigin, route, validationError } from "@/lib/http";
import {
  fingerprint,
  IDEMPOTENCY_HEADER,
  withIdempotency,
} from "@/lib/idempotency";
import {
  react,
  validateReactionReplay,
  type ReactionType,
} from "@/features/discovery/service";

type Context = { params: Promise<{ momentId: string }> };

/**
 * POST /api/v1/moments/{momentId}/reactions
 * body: { "type": "like" | "pass" }
 *
 * 201: a new reaction was recorded (a Like may create a Match).
 * 200: nothing changed (already liked, passed, reported or matched).
 * Optional Idempotency-Key header (UUID) makes retries safe.
 */
export const POST = route(async (request, context: Context, requestId) => {
  const user = await requireUser(request);
  const { momentId } = await context.params;

  if (!isUuid(momentId)) throw notFound();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw validationError([
      { field: "body", issue: "phải là JSON" },
    ]);
  }

  const type = (body as { type?: unknown } | null)?.type;

  if (type !== "like" && type !== "pass") {
    throw validationError([
      { field: "type", issue: "phải là 'like' hoặc 'pass'" },
    ]);
  }

  return withIdempotency(
    {
      userId: user.userId,
      key: request.headers.get(IDEMPOTENCY_HEADER),
      required: false,
      requestFingerprint: fingerprint({
        route: "POST /moments/{id}/reactions",
        momentId,
        type,
      }),
      requestId,
      validateReplay: ({ body }) =>
        validateReactionReplay(user.userId, body),
    },
    () =>
      react({
        userId: user.userId,
        momentId,
        type: type as ReactionType,
        origin: publicOrigin(request),
      }),
  );
});