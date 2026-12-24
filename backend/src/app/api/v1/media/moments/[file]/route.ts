import { requireUser } from "@/lib/auth";
import { getDatabasePool } from "@/lib/database";
import { notFound, route } from "@/lib/http";
import { mimeTypeForExtension } from "@/lib/images";
import { isValidStorageKey, readObject } from "@/lib/storage";

type Context = { params: Promise<{ file: string }> };

/**
 * GET /api/v1/media/moments/{momentId}.{jpg|png|webp}: a Moment photo.
 * Requires sign-in (send the same auth header in the image request).
 * The owner can see their own photos except deleted ones; other users only
 * see photos of Moments that are still active, and never across a Block.
 */
export const GET = route(async (request, context: Context) => {
  const user = await requireUser(request);
  const { file } = await context.params;
  const key = `moments/${file}`;
  if (!isValidStorageKey(key)) throw notFound();

  const { rowCount } = await getDatabasePool().query(
    `SELECT 1 FROM moments m
      WHERE m.image_url = $1
        AND (
          (m.user_id = $2 AND m.status IN ('ACTIVE', 'HIDDEN'))
          OR (m.status = 'ACTIVE' AND m.expires_at > NOW()
              AND NOT EXISTS (SELECT 1 FROM user_blocks b
                               WHERE (b.blocker_id = $2 AND b.blocked_id = m.user_id)
                                  OR (b.blocker_id = m.user_id AND b.blocked_id = $2)))
        )`,
    [key, user.userId],
  );
  if (rowCount === 0) throw notFound();

  const bytes = await readObject(key);
  const contentType = mimeTypeForExtension(file.split(".").pop() ?? "");
  if (!bytes || !contentType) throw notFound();

  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
