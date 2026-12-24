import { requireUser } from "@/lib/auth";
import { RULES } from "@/lib/env";
import { ApiError, publicOrigin, readJsonObject, route, validationError } from "@/lib/http";
import { detectPhotoType } from "@/lib/images";
import { getMe } from "@/features/auth/service";
import { parseProfileChanges, updateProfile } from "@/features/profile/service";

/** Room for the text fields on top of the avatar itself. */
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

function payloadTooLarge() {
  return new ApiError(413, "PAYLOAD_TOO_LARGE", "Ảnh đại diện tối đa 10 MB.");
}

/** GET /api/v1/users/me: the signed-in user's profile. */
export const GET = route(async (request) => {
  const user = await requireUser(request);
  return Response.json(await getMe(user.userId, publicOrigin(request)));
});

/**
 * PATCH /api/v1/users/me (UC-14): update the profile. Only the fields sent change.
 *
 * JSON: { displayName?, bio?, interests?, lookingFor? }
 * multipart/form-data: the same fields plus `avatar` (JPEG/PNG/WebP, max 10 MiB).
 *   `interests` is a JSON array string, e.g. ["cà phê","sách"]. Send an empty
 *   `bio` or `lookingFor` to clear it.
 * 422 lists every invalid field and changes nothing.
 */
export const PATCH = route(async (request) => {
  const user = await requireUser(request);
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";

  let body: Record<string, unknown>;
  let avatar: Parameters<typeof updateProfile>[0]["avatar"] = null;

  if (contentType.startsWith("multipart/form-data")) {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (contentLength > RULES.photoMaxBytes + MULTIPART_OVERHEAD_BYTES) throw payloadTooLarge();

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw validationError([{ field: "body", issue: "multipart/form-data không đọc được" }]);
    }

    body = {};
    for (const field of ["displayName", "bio", "lookingFor"]) {
      const value = form.get(field);
      if (typeof value === "string") body[field] = value;
    }
    const interests = form.get("interests");
    if (typeof interests === "string") {
      try {
        body.interests = JSON.parse(interests);
      } catch {
        throw validationError([{ field: "interests", issue: "phải là mảng JSON" }]);
      }
    }

    const file = form.get("avatar");
    if (file instanceof File && file.size > 0) {
      if (file.size > RULES.photoMaxBytes) throw payloadTooLarge();
      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = detectPhotoType(bytes);
      if (!type) {
        throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Chỉ hỗ trợ ảnh JPEG, PNG, WebP còn nguyên vẹn.");
      }
      avatar = { bytes, type };
    }
  } else {
    body = await readJsonObject(request);
  }

  const changes = parseProfileChanges(body);
  const me = await updateProfile({ userId: user.userId, changes, avatar, origin: publicOrigin(request) });
  return Response.json(me);
});

/** Alias for multipart avatar uploads from React Native Android where PATCH + FormData can fail. */
export const POST = PATCH;

export function OPTIONS() {
  return new Response(null, { status: 204 });
}
