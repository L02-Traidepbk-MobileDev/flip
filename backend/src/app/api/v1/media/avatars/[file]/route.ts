import { requireUser } from "@/lib/auth";
import { getDatabasePool } from "@/lib/database";
import { notFound, route } from "@/lib/http";
import { mimeTypeForExtension } from "@/lib/images";
import { isValidStorageKey, readObject } from "@/lib/storage";

type Context = { params: Promise<{ file: string }> };

/**
 * GET /api/v1/media/avatars/{uuid}.{jpg|png|webp}: an avatar photo.
 * Requires sign-in (send the same auth header in the image request).
 * Visible to its owner and to people with an active Match with the owner and
 * no Block in either direction; nobody else, since profiles stay hidden
 * before a Match (C6).
 */
export const GET = route(async (request, context: Context) => {
  const user = await requireUser(request);
  const { file } = await context.params;
  const key = `avatars/${file}`;
  if (!isValidStorageKey(key)) throw notFound();

  const { rowCount } = await getDatabasePool().query(
    `SELECT 1 FROM users u
      WHERE u.avatar_url = $1
        AND (
          u.user_id = $2
          OR (
            EXISTS (SELECT 1 FROM matches mt
                     WHERE mt.ended_at IS NULL
                       AND mt.user_1_id = LEAST(u.user_id, $2::uuid)
                       AND mt.user_2_id = GREATEST(u.user_id, $2::uuid))
            AND NOT EXISTS (SELECT 1 FROM user_blocks b
                             WHERE (b.blocker_id = $2 AND b.blocked_id = u.user_id)
                                OR (b.blocker_id = u.user_id AND b.blocked_id = $2))
          )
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
