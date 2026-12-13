import * as Location from 'expo-location';
import { Platform } from 'react-native';
import type { LocationSnapshot } from '../../services/api';

const MAX_ACCURACY_METERS = 50;
const LOCATION_MAX_AGE_MS = 5 * 60 * 1000;

export type LocationCaptureResult =
  | { ok: true; snapshot: LocationSnapshot }
  | { ok: false; reason: 'denied' | 'inaccurate' | 'unavailable'; message: string; snapshot?: LocationSnapshot };

function readBrowserGeolocation(enableHighAccuracy: boolean): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation unavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy,
      timeout: 8000,
      maximumAge: 30000,
    });
  });
}

/** Request foreground permission and capture a high-accuracy GPS snapshot (<= 50 m). */
export async function captureVerifiedLocation(): Promise<LocationCaptureResult> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      return {
        ok: false,
        reason: 'unavailable',
        message: 'Trình duyệt chỉ cấp quyền GPS khi mở qua http://localhost hoặc HTTPS.',
      };
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return {
        ok: false,
        reason: 'unavailable',
        message: 'Trình duyệt này không hỗ trợ định vị (Geolocation).',
      };
    }

    let pos: GeolocationPosition;
    try {
      pos = await readBrowserGeolocation(true);
    } catch (firstErr) {
      const firstCode = (firstErr as { code?: number } | null)?.code;
      if (firstCode === 1) {
        return {
          ok: false,
          reason: 'denied',
          message: 'Trình duyệt đã chặn quyền vị trí. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ và bật Location.',
        };
      }
      try {
        pos = await readBrowserGeolocation(false);
      } catch (secondErr) {
        const secondCode = (secondErr as { code?: number } | null)?.code;
        if (secondCode === 1) {
          return {
            ok: false,
            reason: 'denied',
            message: 'Trình duyệt đã chặn quyền vị trí. Hãy bật Location cho trang này.',
          };
        }
        if (secondCode === 3) {
          return {
            ok: false,
            reason: 'unavailable',
            message: 'Hết thời gian chờ GPS trên trình duyệt. Hãy bật Location trong Windows hoặc thử trên điện thoại.',
          };
        }
        return {
          ok: false,
          reason: 'unavailable',
          message: 'Trình duyệt không lấy được vị trí (PC thường tắt Windows Location hoặc không có chip GPS/Wi-Fi).',
        };
      }
    }

    const accuracy = pos.coords.accuracy;
    const capturedSnapshot: LocationSnapshot = {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: accuracy ?? 999,
      capturedAt: new Date(pos.timestamp || Date.now()).toISOString(),
    };

    if (accuracy == null || accuracy > MAX_ACCURACY_METERS) {
      return {
        ok: false,
        reason: 'inaccurate',
        message: `GPS chưa đủ chính xác (±${Math.round(accuracy ?? 0)} m, yêu cầu <= 50 m). Hãy ra chỗ thoáng và thử lại.`,
        snapshot: capturedSnapshot,
      };
    }

    return {
      ok: true,
      snapshot: capturedSnapshot,
    };
  }

  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      return {
        ok: false,
        reason: 'denied',
        message: 'Bạn chưa cấp quyền vị trí. Vui lòng bật quyền vị trí trong Cài đặt để check-in.',
      };
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    const accuracy = position.coords.accuracy;
    const capturedSnapshot: LocationSnapshot = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: accuracy ?? 999,
      capturedAt: new Date(position.timestamp || Date.now()).toISOString(),
    };

    if (accuracy == null || accuracy > MAX_ACCURACY_METERS) {
      return {
        ok: false,
        reason: 'inaccurate',
        message: `GPS chưa đủ chính xác${accuracy != null ? ` (±${Math.round(accuracy)} m)` : ''}, hãy ra chỗ thoáng và thử lại.`,
        snapshot: capturedSnapshot,
      };
    }

    return {
      ok: true,
      snapshot: capturedSnapshot,
    };
  } catch (err) {
    const code = (err as { code?: number | string } | null)?.code;
    if (code === 1 || code === 'E_LOCATION_UNAUTHORIZED') {
      return {
        ok: false,
        reason: 'denied',
        message: 'Bạn chưa cấp quyền vị trí. Hãy bật quyền Location để tiếp tục.',
      };
    }
    return {
      ok: false,
      reason: 'unavailable',
      message: 'Không thể lấy vị trí hiện tại. Hãy bật GPS trên thiết bị và thử lại.',
    };
  }
}

/** Returns true if a captured GPS snapshot is missing or older than 5 minutes. */
export function isLocationExpired(capturedAt?: string): boolean {
  if (!capturedAt) return true;
  const parsed = Date.parse(capturedAt);
  if (Number.isNaN(parsed)) return true;
  return Date.now() - parsed > LOCATION_MAX_AGE_MS;
}
