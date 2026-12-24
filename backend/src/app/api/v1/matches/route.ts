import { requireUser } from "@/lib/auth";
import {
  decodeCursor,
  encodeCursor,
  isUuid,
  parseLimit,
  publicOrigin,
  route,
} from "@/lib/http";
import {
  listMatches,
  serializeMatch,
  type MatchCursor,
} from "@/features/matches/service";

function isMatchCursor(v: unknown): v is MatchCursor {
  if (typeof v !== "object" || v === null) {
    return false;
  }

  const cursor = v as Partial<MatchCursor>;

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
 * GET /api/v1/matches
 * List the authenticated user's active Matches.
 */
export const GET = route(async (request) => {
  const user = await requireUser(request);
  const params = request.nextUrl.searchParams;

  const limit = parseLimit(params);
  const cursor = decodeCursor(
    params.get("cursor"),
    isMatchCursor,
  );

  const rows = await listMatches({
    userId: user.userId,
    limit,
    cursor,
  });

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];

  return Response.json({
    data: page.map((row) => serializeMatch(row, publicOrigin(request))),
    page: {
      limit,
      hasMore,
      nextCursor:
        hasMore && last
          ? encodeCursor({
              t: last.activity_cursor,
              id: last.match_id,
            })
          : null,
    },
  });
});