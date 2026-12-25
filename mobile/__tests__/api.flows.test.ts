/**
 * Lớp gọi API của app: mỗi màn hình đi qua các hàm này để nói chuyện với backend.
 * fetch được thay bằng bản giả nên không cần backend thật.
 */
import { File } from 'expo-file-system';
import {
  api,
  ApiError,
  cancelCheckinApi,
  createIdempotencyKey,
  createMomentRequest,
  deleteMomentApi,
  facebookAuthApi,
  fetchNearbyVenues,
  getCurrentCheckinApi,
  getCurrentMomentsApi,
  getDeviceId,
  getDiscoveryDeckApi,
  getMatchApi,
  getMeApi,
  getNotificationsApi,
  getUnreadNotificationCountApi,
  googleAuthApi,
  logoutApi,
  markAllNotificationsReadApi,
  openNotificationApi,
  reactToMomentApi,
  refreshSessionApi,
  registerAuthRefreshHandler,
  requestOtpApi,
  updateMeApi,
  verifyOtpApi,
} from '../src/services/api';

const fetchMock = jest.fn();

/** React Native's FormData keeps file objects ({ uri, type, name }) as they are; Node's turns them into strings. */
class NativeFormData {
  private entries: [string, unknown][] = [];
  append(name: string, value: unknown) {
    this.entries.push([name, value]);
  }
  get(name: string) {
    return this.entries.find(([key]) => key === name)?.[1] ?? null;
  }
}
global.FormData = NativeFormData as unknown as typeof FormData;

function reply(status: number, body?: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => (body === undefined ? Promise.reject(new Error('no body')) : Promise.resolve(body)),
  });
}

/** The last request: [url, init]. */
const lastCall = () => fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [string, RequestInit];
const lastBody = () => JSON.parse(lastCall()[1].body as string);

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  registerAuthRefreshHandler(null);
});

describe('api(): lõi gọi HTTP', () => {
  it('gửi Bearer token và JSON, mặc định POST khi có body', async () => {
    fetchMock.mockReturnValue(reply(200, { ok: true }));
    await api('/api/v1/x', 'tok', { a: 1 });
    const [url, init] = lastCall();
    expect(url).toMatch(/\/api\/v1\/x$/);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok', 'Content-Type': 'application/json' });
    expect(lastBody()).toEqual({ a: 1 });
  });

  it('mặc định GET khi không có body; 204 trả undefined', async () => {
    fetchMock.mockReturnValue(reply(204));
    await expect(api('/api/v1/x', 'tok')).resolves.toBeUndefined();
    expect(lastCall()[1].method).toBe('GET');
  });

  it('lỗi 4xx thành ApiError kèm mã, meta và trường lỗi', async () => {
    fetchMock.mockReturnValue(
      reply(409, { code: 'VENUE_SWITCH_CONFIRMATION_REQUIRED', message: 'Xác nhận', meta: { a: 1 } }),
    );
    const error = await api('/api/v1/moments', 'tok', {}).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'VENUE_SWITCH_CONFIRMATION_REQUIRED', meta: { a: 1 } });
  });

  it('mất mạng báo lỗi dễ hiểu', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    await expect(api('/api/v1/x', 'tok')).rejects.toThrow('Không kết nối được máy chủ');
  });

  it('phản hồi lỗi không có JSON vẫn có thông báo mặc định', async () => {
    fetchMock.mockReturnValue(reply(502));
    await expect(api('/api/v1/x', 'tok')).rejects.toThrow('Yêu cầu thất bại.');
  });

  it('401 thì làm mới phiên một lần rồi gửi lại bằng token mới', async () => {
    const refresh = jest.fn().mockResolvedValue('new-token');
    registerAuthRefreshHandler(refresh);
    fetchMock.mockReturnValueOnce(reply(401, { code: 'TOKEN_EXPIRED' })).mockReturnValueOnce(reply(200, { id: 'me' }));
    await expect(api('/api/v1/users/me', 'old')).resolves.toEqual({ id: 'me' });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(lastCall()[1].headers).toMatchObject({ Authorization: 'Bearer new-token' });
  });

  it('không làm mới phiên khi chính API xác thực trả 401, hoặc khi làm mới thất bại', async () => {
    const refresh = jest.fn().mockResolvedValue(null);
    registerAuthRefreshHandler(refresh);
    fetchMock.mockReturnValue(reply(401, { code: 'OTP_INVALID' }));
    await expect(api('/api/v1/auth/otp/verify', 'tok', {})).rejects.toMatchObject({ code: 'OTP_INVALID' });
    expect(refresh).not.toHaveBeenCalled();

    await expect(api('/api/v1/users/me', 'tok')).rejects.toMatchObject({ status: 401 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ApiError.hasFieldError chỉ ra trường bị lỗi', () => {
    const error = new ApiError('x', 422, 'VALIDATION_ERROR', undefined, [{ field: 'bio', issue: 'dài' }]);
    expect(error.hasFieldError('bio')).toBe(true);
    expect(error.hasFieldError('displayName')).toBe(false);
  });
});

describe('Xác thực', () => {
  beforeEach(() => fetchMock.mockReturnValue(reply(200, {})));

  it('gửi và xác minh OTP tới đúng endpoint, không kèm token', async () => {
    await requestOtpApi({ phone: '+84901234567', displayName: 'An' });
    expect(lastCall()[0]).toMatch(/\/auth\/otp\/request$/);
    expect(lastCall()[1].headers).not.toHaveProperty('Authorization');
    expect(lastBody()).toEqual({ phone: '+84901234567', displayName: 'An' });

    await verifyOtpApi({ phone: '+84901234567', code: '123456', deviceId: 'd' });
    expect(lastCall()[0]).toMatch(/\/auth\/otp\/verify$/);
    expect(lastBody()).toMatchObject({ code: '123456', deviceId: 'd' });
  });

  it('đăng nhập Google/Facebook gửi đúng provider', async () => {
    await googleAuthApi({ idToken: 'g', deviceId: 'd' });
    expect(lastBody()).toEqual({ provider: 'google', idToken: 'g', deviceId: 'd' });
    await facebookAuthApi({ accessToken: 'f', deviceId: 'd' });
    expect(lastBody()).toEqual({ provider: 'facebook', accessToken: 'f', deviceId: 'd' });
  });

  it('làm mới phiên, đăng xuất và lấy hồ sơ', async () => {
    await refreshSessionApi('r1');
    expect(lastCall()[0]).toMatch(/\/auth\/refresh$/);
    expect(lastBody()).toEqual({ refreshToken: 'r1' });
    await logoutApi('r1');
    expect(lastCall()[0]).toMatch(/\/auth\/logout$/);
    await getMeApi('tok');
    expect(lastCall()[1]).toMatchObject({ method: 'GET', headers: { Authorization: 'Bearer tok' } });
  });

  it('deviceId ổn định trong cùng phiên chạy app', () => {
    expect(getDeviceId()).toBe(getDeviceId());
    expect(createIdempotencyKey()).not.toBe(createIdempotencyKey());
  });
});

describe('Hồ sơ (UC-14)', () => {
  beforeEach(() => fetchMock.mockReturnValue(reply(200, {})));

  it('không có ảnh thì gửi JSON PATCH', async () => {
    await updateMeApi('tok', { bio: 'Xin chào' });
    expect(lastCall()[1].method).toBe('PATCH');
    expect(lastBody()).toEqual({ bio: 'Xin chào' });
  });

  it('có ảnh thì gửi multipart POST; xóa trường bằng một dấu cách, sở thích dạng JSON', async () => {
    await updateMeApi('tok', { bio: null, interests: ['a'], displayName: 'An' }, { uri: 'file:///a.png' });
    const form = lastCall()[1].body as unknown as NativeFormData;
    expect(lastCall()[1].method).toBe('POST');
    expect(form).toBeInstanceOf(NativeFormData);
    // iOS rejects empty FormData parts, so a single space clears the field (backend trims it).
    expect(form.get('bio')).toBe(' ');
    expect(form.get('interests')).toBe('["a"]');
    expect(form.get('avatar')).toMatchObject({ type: 'image/png', name: 'avatar.png' });
    await expect((form.get('avatar') as { bytes: () => Promise<Uint8Array> }).bytes()).resolves.toEqual(new Uint8Array([0xff, 0xd8, 0xff]));
  });
});

describe('Check-in và Moment (UC-03 – UC-06, UC-22)', () => {
  const location = { latitude: 10, longitude: 106, accuracy: 12, capturedAt: '2026-12-01T10:00:00.000Z' };
  const postMoment = (params: Parameters<typeof createMomentRequest>[0]) => createMomentRequest(params, 'tok');

  it('tìm địa điểm gần gửi tọa độ, độ chính xác và từ khóa', async () => {
    fetchMock.mockReturnValue(reply(200, { data: [] }));
    await fetchNearbyVenues(location, 'tok', '  cà phê ');
    const url = new URL(lastCall()[0]);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      latitude: '10',
      longitude: '106',
      accuracy: '12',
      q: 'cà phê',
    });
  });

  it('trạng thái check-in, danh sách Moment, hủy check-in và xóa Moment', async () => {
    fetchMock.mockReturnValue(reply(200, {}));
    await getCurrentCheckinApi('tok');
    expect(lastCall()[0]).toMatch(/\/checkins\/current$/);
    await getCurrentMomentsApi('tok');
    expect(lastCall()[0]).toMatch(/\/checkins\/current\/moments$/);
    fetchMock.mockReturnValue(reply(204));
    await cancelCheckinApi('tok');
    expect(lastCall()[1].method).toBe('DELETE');
    fetchMock.mockReturnValue(reply(200, { checkin: null }));
    await expect(deleteMomentApi('m 1', 'tok')).resolves.toEqual({ checkin: null });
    expect(lastCall()[0]).toMatch(/\/moments\/m%201$/);
    expect(lastCall()[1].method).toBe('DELETE');
  });

  it('đăng Moment: gửi multipart với Idempotency-Key, caption đã cắt khoảng trắng', async () => {
    fetchMock.mockReturnValue(reply(201, { moment: { id: 'm1' } }));
    await postMoment({
      photo: { uri: 'file:///p.jpg' },
      venueId: 'v1',
      location,
      caption: '  Xin chào  ',
      confirmVenueSwitch: true,
      idempotencyKey: 'key-1',
    });
    const [, init] = lastCall();
    expect(init.headers).toMatchObject({ 'Idempotency-Key': 'key-1', Authorization: 'Bearer tok' });
    expect(init.headers).not.toHaveProperty('Content-Type');
    const form = init.body as unknown as NativeFormData;
    expect(form.get('venueId')).toBe('v1');
    expect(form.get('capturedAt')).toBe(location.capturedAt);
    expect(form.get('caption')).toBe('Xin chào');
    expect(form.get('confirmVenueSwitch')).toBe('true');
    expect(form.get('photo')).toMatchObject({ type: 'image/jpeg', name: 'moment.jpg' });
  });

  it('đọc ảnh bằng File, không bằng fetch (đường dẫn Expo Go chứa %)', async () => {
    fetchMock.mockReturnValue(reply(201, {}));
    const uri = 'file:///data/cache/ExperienceData/%2540an%252Fflip/ImageManipulator/a.jpg';
    await postMoment({ photo: { uri }, venueId: 'v1', location, idempotencyKey: 'k' });
    expect(File).toHaveBeenLastCalledWith(uri);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const form = lastCall()[1].body as unknown as NativeFormData;
    const photo = form.get('photo') as { bytes: () => Promise<Uint8Array> };
    await expect(photo.bytes()).resolves.toEqual(new Uint8Array([0xff, 0xd8, 0xff]));
  });

  it('caption rỗng không được gửi; ảnh WebP nhận đúng định dạng', async () => {
    fetchMock.mockReturnValue(reply(201, {}));
    await postMoment({
      photo: { uri: 'file:///p.webp' },
      venueId: 'v1',
      location,
      caption: '   ',
      idempotencyKey: 'k',
    });
    const form = lastCall()[1].body as unknown as NativeFormData;
    expect(form.get('caption')).toBeNull();
    expect(form.get('photo')).toMatchObject({ type: 'image/webp', name: 'moment.webp' });
  });

});

describe('Discovery, Like/Pass và Match (UC-07, UC-09, UC-21)', () => {
  it('tải deck với cursor và limit', async () => {
    fetchMock.mockReturnValue(reply(200, { data: [] }));
    await getDiscoveryDeckApi('tok');
    expect(lastCall()[0]).toMatch(/\/discovery\/deck$/);
    await getDiscoveryDeckApi('tok', 'abc', 10);
    expect(lastCall()[0]).toMatch(/\/discovery\/deck\?cursor=abc&limit=10$/);
  });

  it('Like gửi Idempotency-Key', async () => {
    fetchMock.mockReturnValue(reply(201, { matched: true, match: { id: 'x' } }));
    await reactToMomentApi('m1', 'like', 'tok', 'k1');
    expect(lastBody()).toEqual({ type: 'like' });
    expect(lastCall()[1].headers).toMatchObject({ 'Idempotency-Key': 'k1' });
  });

  it('Pass không gửi Idempotency-Key', async () => {
    fetchMock.mockReturnValue(reply(201, { matched: false }));
    await reactToMomentApi('m1', 'pass', 'tok');
    expect(lastCall()[1].headers).not.toHaveProperty('Idempotency-Key');
  });

  it('xem Match theo id', async () => {
    fetchMock.mockReturnValue(reply(200, { id: 'x' }));
    await getMatchApi('tok', 'x');
    expect(lastCall()[0]).toMatch(/\/matches\/x$/);
  });
});

describe('Thông báo (UC-10)', () => {
  it('tải danh sách, số chưa đọc, đánh dấu đã đọc và mở thông báo', async () => {
    fetchMock.mockReturnValue(reply(200, { data: [], unreadCount: 3 }));
    await getNotificationsApi('tok', 'c1');
    expect(lastCall()[0]).toMatch(/\/notifications\?cursor=c1$/);
    await expect(getUnreadNotificationCountApi('tok')).resolves.toBe(3);
    expect(lastCall()[0]).toMatch(/\/notifications\?limit=1$/);

    fetchMock.mockReturnValue(reply(200, {}));
    await expect(getUnreadNotificationCountApi('tok')).resolves.toBe(0);

    fetchMock.mockReturnValue(reply(200, { markedRead: 2 }));
    await markAllNotificationsReadApi('tok');
    expect(lastCall()[0]).toMatch(/\/notifications\/read-all$/);
    expect(lastCall()[1].method).toBe('POST');

    fetchMock.mockReturnValue(reply(200, { kind: 'discovery' }));
    await expect(openNotificationApi('tok', 'n1')).resolves.toEqual({ kind: 'discovery' });
    expect(lastCall()[0]).toMatch(/\/notifications\/n1\/open$/);
    expect(lastCall()[1].method).toBe('POST');
  });
});
