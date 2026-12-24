import { requireUser } from "@/lib/auth";

import {
  isUuid,
  readJsonObject,
  route,
  validationError,
} from "@/lib/http";

import {
  fingerprint,
  IDEMPOTENCY_HEADER,
  withIdempotency,
} from "@/lib/idempotency";

import {
  blockUser,
} from "@/features/moderation/connection-service";

/** UC-13: Block a user identified through a Match. */
export const POST = route(
  async (request, _context, requestId) => {
    const user = await requireUser(request);
    const body = await readJsonObject(request);

    if (
      typeof body.matchId !== "string" ||
      !isUuid(body.matchId) ||
      Object.keys(body).some(
        (field) => field !== "matchId",
      )
    ) {
      throw validationError([
        {
          field: "matchId",
          issue: "phải là UUID của kết nối",
        },
      ]);
    }

    const matchId = body.matchId.toLowerCase();

    return withIdempotency(
      {
        userId: user.userId,
        key: request.headers
          .get(IDEMPOTENCY_HEADER)
          ?.toLowerCase() ?? null,
        required: false,
        requestFingerprint: fingerprint({
          route: "POST /blocks",
          matchId,
        }),
        requestId,
      },
      () => blockUser(user.userId, matchId),
    );
  },
);
