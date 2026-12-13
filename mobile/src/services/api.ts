import { NativeModules, Platform } from 'react-native';

function resolveDefaultBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }
  if (Platform.OS !== 'web') {
    const scriptUrl = (NativeModules as { SourceCode?: { scriptURL?: string } })?.SourceCode?.scriptURL;
    if (scriptUrl) {
      try {
        const host = new URL(scriptUrl).hostname;
        if (host && host !== 'localhost' && host !== '127.0.0.1') {
          return `http://${host}:3000`;
        }
      } catch {
        // Ignore invalid Metro scriptURL and fall back to localhost.
      }
    }
  }
  return 'http://localhost:3000';
}

const baseUrl = resolveDefaultBaseUrl();

export function getApiBaseUrl(): string {
  return baseUrl;
}

export function resolveApiUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const normalized = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${baseUrl}${normalized}`;
}

type AuthRefreshHandler = () => Promise<string | null>;
let authRefreshHandler: AuthRefreshHandler | null = null;

export function registerAuthRefreshHandler(handler: AuthRefreshHandler | null) {
  authRefreshHandler = handler;
}

export type MeProfile = {
  id: string;
  phone: string | null;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  interests: string[];
  lookingFor?: string | null;
  status: 'active' | 'restricted';
  createdAt: string;
};

export type Session = {
  token: string;
  refreshToken?: string;
  account: string;
  user?: MeProfile;
};

export type LocationSnapshot = {
  latitude: number;
  longitude: number;
  accuracy: number;
  capturedAt: string;
};

export type Venue = {
  id: string;
  name: string;
  category?: string;
  latitude?: number;
  longitude?: number;
};

export type VenueSuggestion = {
  venue: Venue;
  isCurrent?: boolean;
  distanceMeters: number;
};

export type CheckInLocation = { locationId: string; latitude: number; longitude: number };

export type Moment = {
  id: string;
  caption: string;
  locationName: string;
  createdAt: number;
  expiresAt: number;
  hidden: boolean;
};

export type MyMomentItem = {
  id: string;
  photoUrl: string;
  caption: string | null;
  venue: Venue;
  publishedAt: string;
  expiresAt: string;
  status: 'active' | 'expired' | 'hidden';
};

export type CheckinStatusResponse = {
  checkin: {
    id: string;
    venue: Venue;
    startedAt: string;
    activeMomentCount: number;
  } | null;
  restricted: boolean;
  canDiscover: boolean;
};

export type CreateMomentResponse = {
  checkin: {
    id: string;
    venue: Venue;
    startedAt: string;
    activeMomentCount: number;
  };
  moment: MyMomentItem;
};

export type OtpRequestResponse = {
  expiresAt: string;
  resendAvailableAt: string;
};

export type OtpVerifyResponse = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresAt: string;
  user: MeProfile;
  isNewAccount: boolean;
};

export type DiscoveryCard = {
  id: string;
  photoUrl: string;
  caption: string | null;
  venue: Venue;
  publishedAt: string;
  expiresAt: string;
};

export type DiscoveryDeckResponse = {
  data: DiscoveryCard[];
  page: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
  };
};

export type PartnerProfile = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  interests: string[];
};

export type ReactionResponse = {
  type: 'like' | 'pass';
  matched: boolean;
  match: {
    id: string;
    createdAt: string;
    partner: PartnerProfile;
    lastMessage: {
      id: string;
      matchId: string;
      senderId: string;
      content: string;
      createdAt: string;
    } | null;
  } | null;
  actionApplied: boolean;
  currentState: string;
};

export type Match = { id: string; createdAt: number };
export type Message = { id: string; mine: boolean; text: string; createdAt: number };

export class ApiError extends Error {
  status: number;
  code?: string;
  meta?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, meta?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.meta = meta;
  }
}

export function createIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `flip-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

let cachedDeviceId: string | null = null;

export function getDeviceId(): string {
  if (cachedDeviceId) return cachedDeviceId;
  if (Platform.OS === 'web' && typeof globalThis.localStorage !== 'undefined') {
    const existing = globalThis.localStorage.getItem('flip_device_id');
    if (existing) {
      cachedDeviceId = existing;
      return existing;
    }
    const created = `web-${createIdempotencyKey()}`;
    globalThis.localStorage.setItem('flip_device_id', created);
    cachedDeviceId = created;
    return created;
  }
  cachedDeviceId = `${Platform.OS}-${createIdempotencyKey()}`;
  return cachedDeviceId;
}

/** Convert 10-digit Vietnamese phone (e.g. 0912345678) to E.164 (+84912345678). */
export function formatPhoneE164(localDigits: string): string {
  const digits = localDigits.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    return `+84${digits.slice(1)}`;
  }
  if (digits.startsWith('84')) {
    return `+${digits}`;
  }
  return `+84${digits}`;
}

export async function api<T>(
  path: string,
  token?: string,
  body?: object,
  options?: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; headers?: Record<string, string> },
): Promise<T> {
  const isForm = body instanceof FormData;
  const headers: Record<string, string> = { ...(options?.headers ?? {}) };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body && !isForm) headers['Content-Type'] = 'application/json';

  const method = options?.method ?? (body === undefined ? 'GET' : 'POST');
  const sendRequest = (bearer?: string) => {
    const reqHeaders = { ...headers };
    if (bearer) reqHeaders.Authorization = 'Bearer ' + bearer;
    return fetch(resolveApiUrl(path), {
      method,
      headers: reqHeaders,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  };

  let response: Response;
  try {
    response = await sendRequest(token);
  } catch {
    throw new Error(
      `Không kết nối được máy chủ (${baseUrl}). Hãy chắc chắn backend đang chạy và cùng Wi-Fi.`,
    );
  }

  if (
    response.status === 401 &&
    token &&
    authRefreshHandler &&
    !path.startsWith('/api/v1/auth/')
  ) {
    const refreshedToken = await authRefreshHandler();
    if (refreshedToken) {
      response = await sendRequest(refreshedToken);
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let result: { code?: string; message?: string; meta?: Record<string, unknown> } = {};
  try {
    result = await response.json();
  } catch {
    result = {};
  }

  if (!response.ok) {
    throw new ApiError(
      result.message || 'Yêu cầu thất bại.',
      response.status,
      result.code,
      result.meta,
    );
  }
  return result as T;
}

// ---------------------------------------------------------------------------
// Auth & Profile
// ---------------------------------------------------------------------------

export async function requestOtpApi(input: {
  phone: string;
  displayName?: string;
}): Promise<OtpRequestResponse> {
  return api<OtpRequestResponse>('/api/v1/auth/otp/request', undefined, input);
}

export async function verifyOtpApi(input: {
  phone: string;
  code: string;
  deviceId: string;
  displayName?: string;
}): Promise<OtpVerifyResponse> {
  return api<OtpVerifyResponse>('/api/v1/auth/otp/verify', undefined, input);
}

export async function refreshSessionApi(refreshToken: string) {
  return api<{
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    refreshExpiresAt: string;
  }>('/api/v1/auth/refresh', undefined, { refreshToken });
}

export async function logoutApi(refreshToken: string): Promise<void> {
  return api<void>('/api/v1/auth/logout', undefined, { refreshToken });
}

export async function getMeApi(token: string): Promise<MeProfile> {
  return api<MeProfile>('/api/v1/users/me', token);
}

export async function updateMeApi(
  token: string,
  input: {
    displayName?: string;
    bio?: string | null;
    interests?: string[];
    lookingFor?: string | null;
  },
): Promise<MeProfile> {
  return api<MeProfile>('/api/v1/users/me', token, input, { method: 'PATCH' });
}

// ---------------------------------------------------------------------------
// Check-in & Venues
// ---------------------------------------------------------------------------

export async function getCurrentCheckinApi(token: string): Promise<CheckinStatusResponse> {
  return api<CheckinStatusResponse>('/api/v1/checkins/current', token);
}

export async function cancelCheckinApi(token: string): Promise<void> {
  return api<void>('/api/v1/checkins/current', token, undefined, { method: 'DELETE' });
}

export async function getCurrentMomentsApi(token: string): Promise<{ data: MyMomentItem[] }> {
  return api<{ data: MyMomentItem[] }>('/api/v1/checkins/current/moments', token);
}

export async function deleteMomentApi(
  momentId: string,
  token: string,
): Promise<{ checkin: CheckinStatusResponse['checkin'] }> {
  return api<{ checkin: CheckinStatusResponse['checkin'] }>(
    `/api/v1/moments/${encodeURIComponent(momentId)}`,
    token,
    undefined,
    { method: 'DELETE' },
  );
}

/** Fetch verified venues within 150 m of the user's current GPS snapshot. */
export async function fetchNearbyVenues(
  location: LocationSnapshot,
  token?: string,
  query?: string,
): Promise<{ data: VenueSuggestion[] }> {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    accuracy: String(location.accuracy),
  });
  if (query?.trim()) {
    params.set('q', query.trim());
  }
  return api<{ data: VenueSuggestion[] }>(`/api/v1/venues?${params.toString()}`, token);
}

/** Upload photo and publish a moment with the verified GPS snapshot. */
export async function createMomentRequest(
  params: {
    photo: { uri: string; mimeType?: string; fileName?: string };
    venueId: string;
    location: LocationSnapshot;
    caption?: string;
    confirmVenueSwitch?: boolean;
    idempotencyKey: string;
  },
  token?: string,
): Promise<CreateMomentResponse> {
  const form = new FormData();
  form.append('venueId', params.venueId);
  form.append('latitude', String(params.location.latitude));
  form.append('longitude', String(params.location.longitude));
  form.append('accuracy', String(params.location.accuracy));
  form.append('capturedAt', params.location.capturedAt);
  if (params.caption?.trim()) {
    form.append('caption', params.caption.trim());
  }
  if (params.confirmVenueSwitch) {
    form.append('confirmVenueSwitch', 'true');
  }

  if (Platform.OS === 'web') {
    const blob = await (await fetch(params.photo.uri)).blob();
    form.append('photo', blob, params.photo.fileName ?? 'moment.jpg');
  } else {
    const inferredType =
      params.photo.mimeType ||
      (/\.png$/i.test(params.photo.fileName ?? params.photo.uri)
        ? 'image/png'
        : /\.webp$/i.test(params.photo.fileName ?? params.photo.uri)
          ? 'image/webp'
          : 'image/jpeg');
    const extension =
      inferredType === 'image/png' ? 'png' : inferredType === 'image/webp' ? 'webp' : 'jpg';
    const nativeFile = {
      uri: params.photo.uri,
      type: inferredType,
      name: params.photo.fileName || `moment.${extension}`,
    };
    form.append('photo', nativeFile as unknown as Blob);
  }

  return api<CreateMomentResponse>('/api/v1/moments', token, form, {
    method: 'POST',
    headers: { 'Idempotency-Key': params.idempotencyKey },
  });
}

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

export async function getDiscoveryDeckApi(
  token: string,
  cursor?: string | null,
  limit?: number,
): Promise<DiscoveryDeckResponse> {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  if (limit) params.set('limit', String(limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  return api<DiscoveryDeckResponse>(`/api/v1/discovery/deck${query}`, token);
}

export async function reactToMomentApi(
  momentId: string,
  type: 'like' | 'pass',
  token: string,
  idempotencyKey?: string,
): Promise<ReactionResponse> {
  return api<ReactionResponse>(
    `/api/v1/moments/${encodeURIComponent(momentId)}/reactions`,
    token,
    { type },
    {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    },
  );
}
