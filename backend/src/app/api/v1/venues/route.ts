import { requireUser } from "@/lib/auth";
import { RULES } from "@/lib/env";
import {
  ApiError,
  decodeCursor,
  encodeCursor,
  parseLimit,
  parseNumber,
  route,
  validationError,
  type ErrorDetail,
} from "@/lib/http";
import { serializeVenue } from "@/features/check-in/serializers";
import { currentValidLocationId, listNearbyVenues } from "@/features/check-in/service";

type OffsetCursor = { o: number };
const isOffsetCursor = (v: unknown): v is OffsetCursor =>
  typeof v === "object" && v !== null && Number.isInteger((v as OffsetCursor).o) && (v as OffsetCursor).o >= 0;

/** GET /api/v1/venues: venues within 150 m of the device's GPS position (UC-03). */
export const GET = route(async (request) => {
  const user = await requireUser(request);
  const params = request.nextUrl.searchParams;

  const latitude = parseNumber(params.get("latitude"));
  const longitude = parseNumber(params.get("longitude"));
  const accuracy = parseNumber(params.get("accuracy"));
  const details: ErrorDetail[] = [];
  if (latitude === null || Number.isNaN(latitude) || latitude < -90 || latitude > 90) {
    details.push({ field: "latitude", issue: "bắt buộc, từ -90 đến 90" });
  }
  if (longitude === null || Number.isNaN(longitude) || longitude < -180 || longitude > 180) {
    details.push({ field: "longitude", issue: "bắt buộc, từ -180 đến 180" });
  }
  if (accuracy === null || Number.isNaN(accuracy) || accuracy < 0) {
    details.push({ field: "accuracy", issue: "bắt buộc, không âm" });
  }
  if (details.length > 0) throw validationError(details);
  if (accuracy! > RULES.gpsAccuracyMaxMeters) {
    throw new ApiError(422, "LOCATION_ACCURACY_INSUFFICIENT", "Vị trí chưa đủ chính xác. Hãy thử lại.");
  }

  const limit = parseLimit(params);
  const offset = decodeCursor(params.get("cursor"), isOffsetCursor)?.o ?? 0;
  const query = params.get("q")?.trim() || null;

  const [rows, currentLocationId] = await Promise.all([
    listNearbyVenues({ latitude: latitude!, longitude: longitude!, query, limit, offset }),
    currentValidLocationId(user.userId),
  ]);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);

  return Response.json({
    data: page.map((row) => ({
      venue: serializeVenue(row),
      isCurrent: row.location_id === currentLocationId,
      distanceMeters: Math.round(Number(row.distance) * 10) / 10,
    })),
    page: {
      limit,
      hasMore,
      nextCursor: hasMore ? encodeCursor({ o: offset + limit }) : null,
    },
  });
});
