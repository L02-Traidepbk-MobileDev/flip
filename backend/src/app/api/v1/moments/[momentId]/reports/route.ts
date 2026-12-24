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
  reportMoment,
} from "@/features/moderation/service";

type Context = {
  params: Promise<{ momentId: string }>;
};

/**
 * POST /api/v1/moments/{momentId}/reports
 *
 * UC-08: Report a Moment.
 * 201: A new Report was recorded.
 * 200: The Report already exists.
 */
export const POST = route(
  async (request, context: Context, requestId) => {
    const user = await requireUser(request);

    const { momentId: rawMomentId } =
      await context.params;

    if (!isUuid(rawMomentId)) {
      throw validationError([
        {
          field: "momentId",
          issue: "phải là UUID",
        },
      ]);
    }

    const momentId = rawMomentId.toLowerCase();

    const body = await readJsonObject(request);
    const reason = body.reason;

    if (
      reason !== "inappropriate" &&
      reason !== "harassment" &&
      reason !== "spam"
    ) {
      throw validationError([
        {
          field: "reason",
          issue:
            "phải là 'inappropriate', 'harassment' hoặc 'spam'",
        },
      ]);
    }

    const key = request.headers.get(
      IDEMPOTENCY_HEADER,
    );

    return withIdempotency(
      {
        userId: user.userId,
        key: key?.toLowerCase() ?? null,
        required: false,

        requestFingerprint: fingerprint({
          route: "POST /moments/{id}/reports",
          momentId,
          reason,
        }),

        requestId,
      },
      () =>
        reportMoment({
          reporterId: user.userId,
          momentId,
          reason,
        }),
    );
  },
);