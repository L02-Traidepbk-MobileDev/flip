import { requireUser } from "@/lib/auth";

import {
  isUuid,
  notFound,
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
  reportUserInChat,
  validateChatReportReplay,
} from "@/features/moderation/connection-service";

type Context = {
  params: Promise<{ matchId: string }>;
};

/** UC-12: Report a user in Chat. */
export const POST = route(
  async (request, context: Context, requestId) => {
    const user = await requireUser(request);
    const { matchId: rawId } = await context.params;

    if (!isUuid(rawId)) throw notFound();

    const matchId = rawId.toLowerCase();
    const body = await readJsonObject(request);
    const reason = body.reason;

    if (
      reason !== "harassment" &&
      reason !== "inappropriate" &&
      reason !== "fake_or_spam"
    ) {
      throw validationError([
        {
          field: "reason",
          issue: "lý do báo cáo không hợp lệ",
        },
      ]);
    }

    return withIdempotency(
      {
        userId: user.userId,
        key: request.headers
          .get(IDEMPOTENCY_HEADER)
          ?.toLowerCase() ?? null,
        required: false,
        requestFingerprint: fingerprint({
          route: "POST /matches/{id}/reports",
          matchId,
          reason,
        }),
        requestId,
        validateReplay: (result) =>
          validateChatReportReplay(
            user.userId,
            matchId,
            result,
          ),
      },
      () =>
        reportUserInChat({
          userId: user.userId,
          matchId,
          reason,
        }),
    );
  },
);
