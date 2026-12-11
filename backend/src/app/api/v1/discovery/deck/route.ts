import { requireUser } from "@/lib/auth";
import { decodeCursor, encodeCursor, parseLimit, publicOrigin, route } from "@/lib/http";
import { photoUrl, serializeVenue } from "@/features/check-in/serializers";
import { getDeck, type DeckCursor } from "@/features/discovery/service";

const isDeckCursor = (v: unknown): v is DeckCursor =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as DeckCursor).t === "string" &&
  !Number.isNaN(Date.parse((v as DeckCursor).t)) &&
  typeof (v as DeckCursor).id === "string" &&
  /^[0-9a-f-]{36}$/i.test((v as DeckCursor).id);

/**
 * GET /api/v1/discovery/deck: anonymous cards from other people at my venue
 * (UC-07). 200 with `data: []` when there is nothing to show; 403 when the
 * caller has no valid check-in or is restricted.
 */
export const GET = route(async (request) => {
  const user = await requireUser(request);
  const params = request.nextUrl.searchParams;
  const limit = parseLimit(params);
  const cursor = decodeCursor(params.get("cursor"), isDeckCursor);

  const rows = await getDeck({ userId: user.userId, restricted: user.restricted, limit, cursor });
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const origin = publicOrigin(request);
  const last = page[page.length - 1];

  return Response.json({
    // A Card never includes the author's identity or exact coordinates (C6).
    data: page.map((row) => ({
      id: row.moment_id,
      photoUrl: photoUrl(origin, row.image_url),
      caption: row.caption,
      venue: serializeVenue(row),
      publishedAt: row.published_at.toISOString(),
      expiresAt: row.expires_at.toISOString(),
    })),
    page: {
      limit,
      hasMore,
      nextCursor: hasMore && last ? encodeCursor({ t: last.published_at_cursor, id: last.moment_id }) : null,
    },
  });
});
