import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import { NativeModules, Platform } from 'react-native';
import { reportError, track } from './monitoring';

const BACKEND_PORT = 3000;

/** Host name from "host:port" or a URL, unless it is the device itself. */
function lanHost(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const host = new URL(value.includes('://') ? value : `http://${value}`).hostname;
    return host && host !== 'localhost' && host !== '127.0.0.1' ? host : null;
  } catch {
    return null;
  }
}

/**
 * Backend address. EXPO_PUBLIC_API_URL wins when set. Otherwise, in
 * development, the backend is assumed to run on the computer that serves
 * Metro, so its LAN address is reused with port 3000. This works in Expo Go
 * and in development builds, and follows network changes without config.
 */
function resolveDefaultBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }
  if (Platform.OS !== 'web') {
    const host =
      lanHost(Constants.expoConfig?.hostUri) ??
      lanHost((NativeModules as { SourceCode?: { scriptURL?: string } })?.SourceCode?.scriptURL);
    if (host) {
      return `http://${host}:${BACKEND_PORT}`;
    }
  }
  return `http://localhost:${BACKEND_PORT}`;
}

const baseUrl = resolveDefaultBaseUrl();

export function getApiBaseUrl(): string {
  return baseUrl;
}

export function resolveApiUrl(pathOrUrl: string): string {
  if (/^(file:|content:|data:|blob:|ph:|assets-library:)/i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  if (/^https?:\/\//i.test(pathOrUrl)) {
    if (Platform.OS !== 'web' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(pathOrUrl)) {
      try {
        const parsed = new URL(pathOrUrl);
        return `${baseUrl}${parsed.pathname}${parsed.search}`;
      } catch {
        return pathOrUrl;
      }
    }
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
  /** For 422: which fields are invalid. */
  details?: { field: string; issue: string }[];

  constructor(
    message: string,
    status: number,
    code?: string,
    meta?: Record<string, unknown>,
    details?: { field: string; issue: string }[],
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.meta = meta;
    this.details = details;
  }

  /** True when a 422 names this field. */
  hasFieldError(field: string): boolean {
    return this.details?.some((detail) => detail.field === field) ?? false;
  }
}

export function createIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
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
  } catch (err) {
    track('api_network_error');
    const detail = __DEV__ && err instanceof Error && err.message ? ` (${err.message})` : '';
    const isLocalServer = /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.)/i.test(baseUrl);
    if (__DEV__ && isLocalServer) {
      throw new Error(
        `Không kết nối được máy chủ (${baseUrl}). Hãy chắc chắn backend đang chạy và cùng Wi-Fi.${detail}`,
      );
    }
    throw new Error(`Không kết nối được máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.${detail}`);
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

  let result: {
    code?: string;
    message?: string;
    meta?: Record<string, unknown>;
    details?: { field: string; issue: string }[];
  } = {};
  try {
    result = await response.json();
  } catch {
    result = {};
  }

  if (!response.ok) {
    if (response.status >= 500) {
      // Path without the query string and IDs: no search terms, coordinates or user data.
      const route = path.split('?')[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id');
      reportError(new Error(`API ${response.status} ${method} ${route}`), {
        status: response.status,
        code: result.code ?? 'unknown',
      });
    }
    throw new ApiError(
      result.message || 'Yêu cầu thất bại.',
      response.status,
      result.code,
      result.meta,
      result.details,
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

/** Logs in or registers with a Google ID token (201 when the account is new). */
export async function googleAuthApi(input: {
  idToken: string;
  deviceId: string;
}): Promise<OtpVerifyResponse> {
  return api<OtpVerifyResponse>('/api/v1/auth/social', undefined, { provider: 'google', ...input });
}

/** Logs in or registers with a Facebook access token (201 when the account is new). */
export async function facebookAuthApi(input: {
  accessToken: string;
  deviceId: string;
}): Promise<OtpVerifyResponse> {
  return api<OtpVerifyResponse>('/api/v1/auth/social', undefined, { provider: 'facebook', ...input });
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

export type ProfileUpdate = {
  displayName?: string;
  bio?: string | null;
  interests?: string[];
  lookingFor?: string | null;
};

/** Picked image to upload, as expo-image-picker returns it. */
export type LocalPhoto = { uri: string; mimeType?: string; fileName?: string | null };

/** Appends a local photo to a FormData, compatible with web, Android, and iOS Expo 58. */
async function appendPhoto(form: FormData, field: string, photo: LocalPhoto, defaultName: string) {
  const source = photo.fileName ?? photo.uri;
  const type =
    photo.mimeType ||
    (/\.png$/i.test(source) ? 'image/png' : /\.webp$/i.test(source) ? 'image/webp' : 'image/jpeg');
  const extension = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  const name = photo.fileName || `${defaultName}.${extension}`;

  if (Platform.OS === 'web') {
    const res = await fetch(photo.uri);
    const blob = await res.blob();
    form.append(field, blob, name);
    return;
  }

  // Expo's fetch rejects React Native's { uri } parts, so send the bytes. Do not read them with
  // fetch(photo.uri): on Android it does not decode the path, and in Expo Go (whose cache folder
  // has "%" in its name) it returns the text "File not found" instead of the photo.
  const bytes = await new File(photo.uri).bytes();
  const filePart = {
    name,
    type,
    bytes: async () => bytes,
  };
  form.append(field, filePart as unknown as Blob);
}

/** PATCH /users/me. With `avatar` the request is multipart and uploads the photo too. */
export async function updateMeApi(
  token: string,
  input: ProfileUpdate,
  avatar?: LocalPhoto,
): Promise<MeProfile> {
  if (!avatar) {
    return api<MeProfile>('/api/v1/users/me', token, input, { method: 'PATCH' });
  }
  const form = new FormData();
  if (input.displayName !== undefined) form.append('displayName', input.displayName);
  // iOS RCTNetworking rejects empty-string FormData parts ("Unsupported FormDataPart implementation").
  // Send a single space to clear optional fields; the backend trims it to null.
  if (input.bio !== undefined) form.append('bio', input.bio?.trim() || ' ');
  if (input.lookingFor !== undefined) form.append('lookingFor', input.lookingFor?.trim() || ' ');
  if (input.interests !== undefined) form.append('interests', JSON.stringify(input.interests));
  await appendPhoto(form, 'avatar', avatar, 'avatar');
  return api<MeProfile>('/api/v1/users/me', token, form, { method: 'POST' });
}

// ---------------------------------------------------------------------------
// Notifications (UC-10)
// ---------------------------------------------------------------------------

export type NotificationType = 'like' | 'match' | 'message' | 'new_moment' | 'moment_expired';

export type AppNotification = {
  id: string;
  type: NotificationType;
  text: string;
  createdAt: string;
  readAt: string | null;
};

export type NotificationPage = {
  data: AppNotification[];
  page: { limit: number; hasMore: boolean; nextCursor: string | null };
  unreadCount?: number;
};

export type NotificationTarget =
  | { kind: 'moment'; moment: DiscoveryCard }
  | { kind: 'chat'; matchId: string }
  | { kind: 'discovery' }
  | { kind: 'expired_moment'; expiredMoment: MyMomentItem; canDiscover: boolean }
  | { kind: 'post_prompt' };

export type MatchSummary = NonNullable<ReactionResponse['match']>;

export type MatchPage = {
  data: MatchSummary[];
  page: { limit: number; hasMore: boolean; nextCursor: string | null };
};

export type ChatMessageItem = {
  id: string;
  matchId: string;
  senderId: string;
  content: string;
  createdAt: string;
};

export type MessagePage = {
  data: ChatMessageItem[];
  page: { limit: number; hasMore: boolean; nextCursor: string | null };
};

export type ChatReportReason = 'harassment' | 'inappropriate' | 'fake_or_spam';
export type MomentReportReason = 'inappropriate' | 'harassment' | 'spam';

/** GET /matches: active Matches ordered by latest activity. */
export async function getMatchesApi(
  token: string,
  cursor?: string | null,
  limit?: number,
): Promise<MatchPage> {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  if (limit) params.set('limit', String(limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  return api<MatchPage>(`/api/v1/matches${query}`, token);
}

/** GET /matches/{id}: an active Match I am part of (404 when it ended). */
export async function getMatchApi(token: string, matchId: string): Promise<MatchSummary> {
  return api<MatchSummary>(`/api/v1/matches/${encodeURIComponent(matchId)}`, token);
}

/** DELETE /matches/{id}: unmatch / end Match for both participants. */
export async function unmatchApi(token: string, matchId: string): Promise<void> {
  await api<void>(`/api/v1/matches/${encodeURIComponent(matchId)}`, token, undefined, {
    method: 'DELETE',
  });
}

/** GET /matches/{id}/messages: messages ordered newest first. */
export async function getMessagesApi(
  token: string,
  matchId: string,
  cursor?: string | null,
  limit?: number,
): Promise<MessagePage> {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  if (limit) params.set('limit', String(limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  return api<MessagePage>(`/api/v1/matches/${encodeURIComponent(matchId)}/messages${query}`, token);
}

/** POST /matches/{id}/messages: send a chat message (UUID Idempotency-Key required). */
export async function sendMessageApi(
  token: string,
  matchId: string,
  content: string,
  idempotencyKey = createIdempotencyKey(),
): Promise<ChatMessageItem> {
  return api<ChatMessageItem>(
    `/api/v1/matches/${encodeURIComponent(matchId)}/messages`,
    token,
    { content },
    {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
    },
  );
}

/** POST /matches/{id}/reports: report a user in Chat (UC-12). */
export async function reportMatchUserApi(
  token: string,
  matchId: string,
  reason: ChatReportReason = 'harassment',
  idempotencyKey = createIdempotencyKey(),
): Promise<void> {
  await api<unknown>(
    `/api/v1/matches/${encodeURIComponent(matchId)}/reports`,
    token,
    { reason },
    {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
    },
  );
}

/** POST /blocks: block a user identified through a Match (UC-13). */
export async function blockUserApi(
  token: string,
  matchId: string,
  idempotencyKey = createIdempotencyKey(),
): Promise<void> {
  await api<unknown>(
    '/api/v1/blocks',
    token,
    { matchId },
    {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
    },
  );
}

export async function getNotificationsApi(
  token: string,
  cursor?: string | null,
): Promise<NotificationPage> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return api<NotificationPage>(`/api/v1/notifications${query}`, token);
}

/** Unread count for the badge. Asks for one item only; it also creates due "Moment expired" notifications. */
export async function getUnreadNotificationCountApi(token: string): Promise<number> {
  const page = await api<NotificationPage>('/api/v1/notifications?limit=1', token);
  return page.unreadCount ?? 0;
}

/** Marks every unread notification read. */
export async function markAllNotificationsReadApi(token: string): Promise<{ markedRead: number }> {
  return api<{ markedRead: number }>('/api/v1/notifications/read-all', token, {});
}

/** Marks the notification read and returns where to go. */
export async function openNotificationApi(
  token: string,
  notificationId: string,
): Promise<NotificationTarget> {
  return api<NotificationTarget>(
    `/api/v1/notifications/${encodeURIComponent(notificationId)}/open`,
    token,
    undefined,
    { method: 'POST' },
  );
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

  await appendPhoto(form, 'photo', params.photo, 'moment');

  // The idempotency key is random and kept on retry, so it links started and success.
  const attemptId = params.idempotencyKey;
  track('moment_create_started', { attemptId });
  const created = await api<CreateMomentResponse>('/api/v1/moments', token, form, {
    method: 'POST',
    headers: { 'Idempotency-Key': params.idempotencyKey },
  });
  // Only after the server has confirmed the Moment.
  track('moment_create_success', { attemptId });
  return created;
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
  const result = await api<ReactionResponse>(
    `/api/v1/moments/${encodeURIComponent(momentId)}/reactions`,
    token,
    { type },
    {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    },
  );
  track(type === 'like' ? 'discovery_like' : 'discovery_pass');
  if (result.matched) track('match_created');
  return result;
}

/** POST /moments/{id}/reports: report a Moment in Discovery (UC-08). */
export async function reportMomentApi(
  token: string,
  momentId: string,
  reason: MomentReportReason = 'inappropriate',
  idempotencyKey = createIdempotencyKey(),
): Promise<void> {
  await api<unknown>(
    `/api/v1/moments/${encodeURIComponent(momentId)}/reports`,
    token,
    { reason },
    {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
    },
  );
}
