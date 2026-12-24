/** Sự kiện Sentry app ghi trong luồng thật: đăng Moment, Like/Pass, lỗi API, xem ảnh Discovery (TC-048). */
import type { ComponentType } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => {
  const React = jest.requireActual('react');
  return {
    useFocusEffect: (cb: () => void) => React.useEffect(cb, [cb]),
    useNavigation: () => ({ getState: () => ({ routeNames: [] }), navigate: jest.fn(), replace: jest.fn() }),
  };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-webview', () => ({ __esModule: true, default: () => null, WebView: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../src/services/session', () => {
  const value = { session: { token: 'tok', user: { id: 'me' } }, activeCheckin: null, setActiveCheckin: jest.fn() };
  return { useSession: () => value };
});

import DiscoveryScreen from '../src/screens/discovery/DiscoveryScreen';
import { api, createMomentRequest, reactToMomentApi } from '../src/services/api';
import { reportError, track } from '../src/services/monitoring';

jest.setTimeout(30_000);

const fetchMock = jest.fn();
const json = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
const events = (name: string) => (track as jest.Mock).mock.calls.filter(([event]) => event === name);

beforeEach(() => {
  jest.clearAllMocks();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('api.ts', () => {
  it('Like, Pass và Match chỉ được đếm sau khi server trả thành công', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { matched: true }));
    await reactToMomentApi('m1', 'like', 'tok');
    expect((track as jest.Mock).mock.calls).toEqual([['discovery_like'], ['match_created']]);

    fetchMock.mockResolvedValueOnce(json(200, { matched: false }));
    await reactToMomentApi('m1', 'pass', 'tok');
    expect(events('discovery_pass')).toHaveLength(1);

    fetchMock.mockResolvedValueOnce(json(410, { code: 'MOMENT_UNAVAILABLE' }));
    await expect(reactToMomentApi('m1', 'like', 'tok')).rejects.toThrow();
    expect(events('discovery_like')).toHaveLength(1);
  });

  it('đăng Moment lỗi chỉ có started; gửi lại thành công có success cùng attemptId', async () => {
    const photo = { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([0xff, 0xd8]).buffer };
    const send = () =>
      createMomentRequest(
        {
          photo: { uri: 'file://a.jpg' },
          venueId: 'v',
          location: { latitude: 10, longitude: 106, accuracy: 5, capturedAt: '2026-12-24T10:00:00Z' },
          idempotencyKey: 'k1',
        },
        'tok',
      );
    fetchMock.mockResolvedValueOnce(photo).mockRejectedValueOnce(new Error('offline'));
    await expect(send()).rejects.toThrow();
    expect(events('moment_create_started')).toEqual([['moment_create_started', { attemptId: 'k1' }]]);
    expect(events('moment_create_success')).toHaveLength(0);

    fetchMock.mockResolvedValueOnce(photo).mockResolvedValueOnce(json(201, {}));
    await send();
    expect(events('moment_create_started')).toHaveLength(2);
    expect(events('moment_create_success')).toEqual([['moment_create_success', { attemptId: 'k1' }]]);
  });

  it('lỗi 5xx được gửi không kèm ID và query; 4xx không gửi; mất mạng được đếm', async () => {
    fetchMock.mockResolvedValueOnce(json(500, { code: 'INTERNAL_ERROR' }));
    await expect(api('/api/v1/moments/0a1b2c3d-0000-4000-8000-000000000001?lat=10.77')).rejects.toThrow();
    const [error, context] = (reportError as jest.Mock).mock.calls[0];
    expect(error.message).toBe('API 500 GET /api/v1/moments/:id');
    expect(context).toEqual({ status: 500, code: 'INTERNAL_ERROR' });

    fetchMock.mockResolvedValueOnce(json(422, {}));
    await expect(api('/api/v1/venues')).rejects.toThrow();
    expect(reportError).toHaveBeenCalledTimes(1);

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(api('/api/v1/venues')).rejects.toThrow();
    expect(events('api_network_error')).toHaveLength(1);
  });
});

describe('Discovery', () => {
  const card = (id: string) => ({
    id,
    caption: `Mood ${id}`,
    photoUrl: `http://x/${id}.jpg`,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    venue: { id: 'v', name: 'Zone A' },
  });
  const open = async (params?: object) => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes('/discovery/deck')
        ? json(200, { data: [card('m1'), card('m2')], page: { hasMore: false, nextCursor: null } })
        : json(200, { checkin: null, matched: false, count: 0, data: [], page: { hasMore: false } }),
    );
    const Screen = DiscoveryScreen as unknown as ComponentType<{ navigation: unknown; route: unknown }>;
    await render(<Screen navigation={{ navigate: jest.fn() }} route={{ params }} />);
  };
  const photo = (id: string) => waitFor(() => screen.getByLabelText(`Mood ${id}`), { timeout: 10_000 });
  const views = () => events('discovery_photo_view').map(([, attributes]) => attributes);

  it('mỗi ảnh chỉ tính một lần, kèm vị trí và số ảnh trong deck', async () => {
    await open();
    await fireEvent(await photo('m1'), 'load');
    await fireEvent(await photo('m1'), 'load');
    await act(async () => fireEvent.press(screen.getByLabelText('Chuyển sang thẻ khoảnh khắc tiếp theo')));
    await fireEvent(await photo('m2'), 'load');
    expect(views()).toEqual([
      { position: 1, deckSize: 2, fromNotification: false },
      { position: 2, deckSize: 2, fromNotification: false },
    ]);
  });

  it('ảnh mở từ thông báo được tách riêng; ảnh thay thế khi tải lỗi không tính', async () => {
    await open({ focusMoment: card('m9'), fromLikedNotification: true });
    await fireEvent(await photo('m9'), 'load');
    await act(async () => fireEvent.press(screen.getByLabelText('Chuyển sang thẻ khoảnh khắc tiếp theo')));
    expect((await photo('m1')).props.onLoad).toBeDefined();
    await fireEvent(await photo('m1'), 'error');
    expect((await photo('m1')).props.onLoad).toBeUndefined();
    expect(views()).toEqual([{ position: 1, deckSize: 1, fromNotification: true }]);
  });
});
