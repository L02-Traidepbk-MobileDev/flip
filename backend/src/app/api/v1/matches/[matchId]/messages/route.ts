import { requireUser } from "@/lib/auth";
import {
  decodeCursor,
  encodeCursor,
  isUuid,
  notFound,
  parseLimit,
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
  listMessages,
  sendMessage,
  serializeMessage,
  validateMessageReplay,
  type MessageCursor,
} from "@/features/chat/service";

type Context = {
  params: Promise<{ matchId: string }>;
};

function isMessageCursor(
  value: unknown,
): value is MessageCursor {
  if (
    typeof value !== "object" ||
    value === null
  ) {
    return false;
  }

  const cursor = value as Partial<MessageCursor>;

  if (
    typeof cursor.t !== "string" ||
    typeof cursor.id !== "string" ||
    !isUuid(cursor.id) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(
      cursor.t,
    )
  ) {
    return false;
  }

  const date = new Date(cursor.t);

  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 19) ===
      cursor.t.slice(0, 19)
  );
}

/**
 * GET /api/v1/matches/{matchId}/messages
 */
export const GET = route(
  async (request, context: Context) => {
    const user = await requireUser(request);
    const { matchId } = await context.params;

    if (!isUuid(matchId)) {
      throw notFound();
    }

    const params = request.nextUrl.searchParams;
    const limit = parseLimit(params);

    const cursor = decodeCursor(
      params.get("cursor"),
      isMessageCursor,
    );

    const rows = await listMessages({
      userId: user.userId,
      matchId: matchId.toLowerCase(),
      limit,
      cursor,
    });

    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];

    return Response.json({
      data: page.map(serializeMessage),
      page: {
        limit,
        hasMore,
        nextCursor:
          hasMore && last
            ? encodeCursor({
                t: last.sent_cursor,
                id: last.message_id,
              })
            : null,
      },
    });
  },
);

/**
 * POST /api/v1/matches/{matchId}/messages
 *
 * Idempotency-Key is required.
 */
export const POST = route(
  async (request, context: Context, requestId) => {
    const user = await requireUser(request);
    const { matchId } = await context.params;

    if (!isUuid(matchId)) {
      throw notFound();
    }

    const normalizedMatchId = matchId.toLowerCase();

    const body = await readJsonObject(request);
    const content = body.content;

    if (
      typeof content !== "string" ||
      !/\S/.test(content) ||
      content.includes("\u0000")
    ) {
      throw validationError([
        {
          field: "content",
          issue: "Nội dung tin nhắn không hợp lệ hoặc rỗng.",
        },
      ]);
    }

    const key = request.headers.get(
      IDEMPOTENCY_HEADER,
    );

    if (!isUuid(key)) {
      throw validationError([
        {
          field: "Idempotency-Key",
          issue: "Bắt buộc và phải là UUID.",
        },
      ]);
    }

    const normalizedKey = key.toLowerCase();

    return withIdempotency(
      {
        userId: user.userId,
        key: normalizedKey,
        required: true,
        requestFingerprint: fingerprint({
          route: "POST /matches/{id}/messages",
          matchId: normalizedMatchId,
          content,
        }),
        requestId,
        validateReplay: () =>
          validateMessageReplay(
            user.userId,
            normalizedMatchId,
          ),
      },
      () =>
        sendMessage({
          userId: user.userId,
          matchId: normalizedMatchId,
          clientMessageId: normalizedKey,
          content,
        }),
    );
  },
);