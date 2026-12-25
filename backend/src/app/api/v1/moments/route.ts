import { createHash, randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import { isProduction, RULES } from "@/lib/env";
import { ApiError, isUuid, parseNumber, publicOrigin, route, validationError } from "@/lib/http";
import { fingerprint, IDEMPOTENCY_HEADER, withIdempotency } from "@/lib/idempotency";
import { detectPhotoType } from "@/lib/images";
import { deleteObject, saveObject } from "@/lib/storage";
import { serializeCheckin, serializeMyMoment } from "@/features/check-in/serializers";
import { createMoment } from "@/features/check-in/service";
import { notifyNewMoment } from "@/features/notifications/service";

/** Room for the other multipart fields on top of the photo itself. */
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;
/** Allowed clock difference between the phone and the server. */
const CLOCK_SKEW_MS = 60 * 1000;

function payloadTooLarge() {
  return new ApiError(413, "PAYLOAD_TOO_LARGE", "Ảnh tối đa 10 MB.");
}

/**
 * POST /api/v1/moments (multipart/form-data): publish a Moment (UC-05).
 *
 * Fields: photo (JPEG/PNG/WebP, max 10 MiB), venueId, latitude, longitude,
 * accuracy, caption (optional, max 50 chars), confirmVenueSwitch (optional),
 * capturedAt (optional ISO time of the GPS fix; must be at most 5 minutes old).
 * Header: Idempotency-Key (UUID, required).
 */
export const POST = route(async (request, _context: unknown, requestId) => {
  const user = await requireUser(request);

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > RULES.photoMaxBytes + MULTIPART_OVERHEAD_BYTES) {
    throw payloadTooLarge();
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    throw validationError([{ field: "body", issue: "phải là multipart/form-data" }]);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw validationError([{ field: "body", issue: "multipart/form-data không đọc được" }]);
  }
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : null;
  };

  // Photo (rule D3): checked from its bytes before anything is published.
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) {
    throw new ApiError(422, "PHOTO_REQUIRED", "Cần có ảnh để đăng khoảnh khắc.");
  }
  if (photo.size > RULES.photoMaxBytes) throw payloadTooLarge();
  const photoBytes = new Uint8Array(await photo.arrayBuffer());
  const photoType = detectPhotoType(photoBytes);
  if (!photoType) {
    if (!isProduction()) {
      const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
      console.warn(
        `[dev photo] rejected: ${photoBytes.length} bytes, starts ${hex(photoBytes.slice(0, 12))}, ends ${hex(photoBytes.slice(-12))}`,
      );
    }
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Chỉ hỗ trợ ảnh JPEG, PNG, WebP còn nguyên vẹn.");
  }

  // Venue and location (rules D1, D2).
  const venueId = text("venueId");
  if (!isUuid(venueId)) {
    throw validationError([{ field: "venueId", issue: "bắt buộc, phải là id địa điểm" }]);
  }
  const latitude = parseNumber(text("latitude"));
  const longitude = parseNumber(text("longitude"));
  if (latitude === null || longitude === null) {
    throw new ApiError(422, "LOCATION_UNAVAILABLE", "Không lấy được vị trí. Ảnh không được đăng.");
  }
  if (Number.isNaN(latitude) || latitude < -90 || latitude > 90 || Number.isNaN(longitude) || longitude < -180 || longitude > 180) {
    throw validationError([{ field: "latitude/longitude", issue: "tọa độ không hợp lệ" }]);
  }
  const accuracy = parseNumber(text("accuracy"));
  if (accuracy === null || Number.isNaN(accuracy) || accuracy < 0 || accuracy > RULES.gpsAccuracyMaxMeters) {
    throw new ApiError(422, "LOCATION_ACCURACY_INSUFFICIENT", "Vị trí chưa đủ chính xác để xác minh.");
  }

  const now = Date.now();
  let verifiedAt = new Date(now);
  const capturedAtRaw = text("capturedAt");
  if (capturedAtRaw) {
    const capturedAt = Date.parse(capturedAtRaw);
    if (Number.isNaN(capturedAt) || capturedAt > now + CLOCK_SKEW_MS) {
      throw validationError([{ field: "capturedAt", issue: "thời điểm không hợp lệ" }]);
    }
    if (now - capturedAt > RULES.verificationMaxAgeMs) {
      throw new ApiError(
        422,
        "LOCATION_UNAVAILABLE",
        "Kết quả xác minh vị trí đã quá 5 phút. Hãy xác minh lại vị trí.",
      );
    }
    verifiedAt = new Date(Math.min(capturedAt, now));
  }

  // Caption (rule D4): optional, at most 50 characters.
  const caption = text("caption")?.trim() || null;
  if (caption !== null && [...caption].length > RULES.captionMaxChars) {
    throw new ApiError(422, "CAPTION_TOO_LONG", `Caption tối đa ${RULES.captionMaxChars} ký tự.`);
  }
  const confirmVenueSwitch = ["true", "1"].includes((text("confirmVenueSwitch") ?? "").toLowerCase());

  const requestFingerprint = fingerprint({
    route: "POST /moments",
    venueId,
    latitude,
    longitude,
    accuracy,
    capturedAt: capturedAtRaw,
    caption,
    confirmVenueSwitch,
    photo: createHash("sha256").update(photoBytes).digest("hex"),
  });

  return withIdempotency(
    {
      userId: user.userId,
      key: request.headers.get(IDEMPOTENCY_HEADER),
      required: true,
      requestFingerprint,
      requestId,
    },
    async () => {
      const momentId = randomUUID();
      const storageKey = `moments/${momentId}.${photoType.extension}`;
      await saveObject(storageKey, photoBytes);
      try {
        const { checkin, moment } = await createMoment({
          userId: user.userId,
          momentId,
          venueId,
          latitude,
          longitude,
          accuracy,
          verifiedAt,
          caption,
          confirmVenueSwitch,
          photo: { storageKey, mimeType: photoType.mimeType, sizeBytes: photoBytes.length },
        });
        // UC-10: tell the people discovering at this venue. Runs after the Moment
        // is published, and inside the idempotent block, so a retried request does
        // not notify twice. A failure here must not undo or fail the publish.
        await notifyNewMoment({
          authorId: user.userId,
          momentId,
          authorCheckinId: checkin.check_in_id,
          locationId: checkin.location_id,
        }).catch((error) => {
          console.error(`[${requestId}] NEW_MOMENT notifications failed`, error);
        });
        const origin = publicOrigin(request);
        return {
          status: 201,
          body: { checkin: serializeCheckin(checkin), moment: serializeMyMoment(moment, origin) },
        };
      } catch (error) {
        await deleteObject(storageKey).catch(() => {});
        throw error;
      }
    },
  );
});
