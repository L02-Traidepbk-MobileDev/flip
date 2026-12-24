/**
 * Luồng trên màn hình app, API được giả lập.
 * Test case QA: TC-006, TC-008, TC-011, TC-016, TC-020, TC-022, TC-023, TC-028,
 * TC-035, TC-037, TC-040 đến TC-045, TC-053.
 */
import type { ComponentType } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

jest.mock('@react-navigation/native', () => {
  const React = jest.requireActual('react');
  const routeNames = ['CheckInHome', 'Discovery', 'ChatList', 'Notifications', 'Profile'];
  return {
    useFocusEffect: (cb: () => void) => React.useEffect(cb, [cb]),
    useNavigation: () => ({ getState: () => ({ routeNames }), navigate: jest.fn(), replace: jest.fn() }),
  };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../src/components/ProtectedImage', () => ({ ProtectedImage: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('react-native-webview', () => ({ __esModule: true, default: () => null, WebView: () => null }));
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: jest.fn() }));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock('../src/services/session', () => {
  const user = { id: 'me', displayName: 'QA-A', bio: null, avatarUrl: null, interests: [], lookingFor: null };
  const value = {
    session: { token: 'tok', refreshToken: 'ref', account: 'QA-A', user },
    setSession: jest.fn(),
    activeCheckin: null,
    setActiveCheckin: jest.fn(),
  };
  return { useSession: () => value };
});
jest.mock('../src/services/api', () => {
  const actual = jest.requireActual('../src/services/api');
  const mocked: Record<string, unknown> = { ...actual };
  for (const name of Object.keys(actual)) {
    if (/(Api|Request)$/.test(name)) mocked[name] = jest.fn();
  }
  return mocked;
});

import { useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { ChatScreen } from '../src/screens/chat/ChatScreen';
import { CaptureMomentScreen } from '../src/screens/check-in/CaptureMomentScreen';
import { CheckedInScreen } from '../src/screens/check-in/CheckedInScreen';
import { CreateMomentScreen } from '../src/screens/check-in/CreateMomentScreen';
import DiscoveryScreen from '../src/screens/discovery/DiscoveryScreen';
import { NotificationsScreen } from '../src/screens/notifications/NotificationsScreen';
import { EditProfileScreen } from '../src/screens/profile/EditProfileScreen';
import { MyMomentsScreen } from '../src/screens/profile/MyMomentsScreen';
import { ProfileScreen } from '../src/screens/profile/ProfileScreen';
import * as realApi from '../src/services/api';
import { useSession } from '../src/services/session';

jest.setTimeout(30_000);

const api = realApi as unknown as Record<string, jest.Mock>;
const navigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  canGoBack: () => true,
  reset: jest.fn(),
  getState: () => ({ index: 0, routes: [] }),
};
const offline = new Error('mất mạng');

async function open(Screen: unknown, params?: object) {
  const Component = Screen as ComponentType<{ navigation: unknown; route: unknown }>;
  await render(<Component navigation={navigation} route={{ params }} />);
}
const press = (text: string) => fireEvent.press(screen.getByText(text));
const pressLabel = (label: string) => fireEvent.press(screen.getByLabelText(label));
const see = (text: string) => waitFor(() => expect(screen.getByText(text)).toBeTruthy());

const venue = () => ({
  id: 'v',
  name: 'Zone A',
  fullName: 'Zone A',
  latitude: 10,
  longitude: 106,
  accuracy: 5,
  capturedAt: new Date().toISOString(),
});
const card = (id: string) => ({
  id,
  caption: `Mood ${id}`,
  photoUrl: `http://x/${id}.jpg`,
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  venue: { id: 'v', name: 'Zone A' },
});
const page = { hasMore: false, nextCursor: null };

beforeEach(() => {
  jest.clearAllMocks();
  api.getUnreadNotificationCountApi.mockResolvedValue(0);
  api.getCurrentCheckinApi.mockResolvedValue({ checkin: null });
  api.getDiscoveryDeckApi.mockResolvedValue({ data: [card('m1'), card('m2')], page });
  api.reactToMomentApi.mockResolvedValue({ matched: false, match: null });
});

describe('Camera và ảnh nháp', () => {
  it('từ chối Camera: báo cần cấp quyền, không tạo ảnh (TC-006)', async () => {
    const denied = { granted: false, canAskAgain: false };
    (useCameraPermissions as jest.Mock).mockReturnValue([denied, jest.fn().mockResolvedValue(denied)]);
    await open(CaptureMomentScreen, venue());
    expect(screen.getByText('Mở Cài đặt')).toBeTruthy();
    await pressLabel('Chụp ảnh khoảnh khắc');
    await see('Cần cấp quyền camera để chụp khoảnh khắc.');
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it('rời Camera hoặc bấm X ở màn xem lại thì không gọi API (TC-011)', async () => {
    (useCameraPermissions as jest.Mock).mockReturnValue([{ granted: true }, jest.fn()]);
    await open(CaptureMomentScreen, venue());
    await pressLabel('Quay lại');
    await screen.unmount();
    await open(CreateMomentScreen, { ...venue(), photoUri: 'file://a.jpg' });
    await pressLabel('Hủy và chọn lại ảnh');
    expect(navigation.goBack).toHaveBeenCalledTimes(2);
    expect(api.createMomentRequest).not.toHaveBeenCalled();
    expect(useSession().setActiveCheckin).not.toHaveBeenCalled();
  });

  it('đăng lỗi thì giữ ảnh và mood, thử lại dùng cùng khóa (TC-022)', async () => {
    api.createMomentRequest
      .mockRejectedValueOnce(offline)
      .mockResolvedValueOnce({ checkin: { activeMomentCount: 1 } });
    await open(CreateMomentScreen, { ...venue(), photoUri: 'file://a.jpg' });
    await fireEvent.changeText(screen.getByLabelText('Mood hôm nay'), 'vui');
    await pressLabel('Đăng khoảnh khắc');
    await see('mất mạng');
    expect(navigation.reset).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Ảnh khoảnh khắc vừa chọn')).toBeTruthy();

    await pressLabel('Đăng khoảnh khắc');
    await waitFor(() => expect(navigation.reset).toHaveBeenCalledTimes(1));
    const [first, second] = api.createMomentRequest.mock.calls.map(([input]) => input);
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    expect(second).toMatchObject({ caption: 'vui', photo: { uri: 'file://a.jpg' } });
  });
});

describe('Gửi Moment', () => {
  it('đang gửi thì bấm thêm không gửi nữa (TC-023)', async () => {
    let finish = (_: unknown) => {};
    api.createMomentRequest.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await open(CreateMomentScreen, { ...venue(), photoUri: 'file://a.jpg' });
    await pressLabel('Đăng khoảnh khắc');
    await pressLabel('Đăng khoảnh khắc');
    await act(async () => finish({ checkin: { activeMomentCount: 1 } }));
    expect(api.createMomentRequest).toHaveBeenCalledTimes(1);
    expect(navigation.reset).toHaveBeenCalledTimes(1);
  });
});

describe('Xác nhận trước khi xóa', () => {
  /** Presses a button of the last native dialog. */
  const answer = (alert: jest.SpyInstance, text: string) =>
    act(async () => {
      const buttons = alert.mock.calls.at(-1)[2] as { text: string; onPress?: () => void }[];
      buttons.find((button) => button.text === text)!.onPress?.();
    });

  it('xóa Moment: giữ lại thì không gọi API, xác nhận mới xóa; lỗi thì Moment còn (TC-020)', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const moment = { ...card('m1'), status: 'active', publishedAt: new Date().toISOString() };
    api.getCurrentMomentsApi.mockResolvedValue({ data: [moment] });
    api.deleteMomentApi.mockRejectedValueOnce(offline).mockResolvedValueOnce({ checkin: null });
    await open(MyMomentsScreen);
    await see('Mood m1');
    await pressLabel('Xóa Moment tại Zone A');
    await answer(alert, 'Giữ lại');
    expect(api.deleteMomentApi).not.toHaveBeenCalled();

    await pressLabel('Xóa Moment tại Zone A');
    await answer(alert, 'Xóa');
    await see('mất mạng');
    expect(screen.getByText('Mood m1')).toBeTruthy();

    await pressLabel('Xóa Moment tại Zone A');
    await answer(alert, 'Xóa');
    await waitFor(() => expect(screen.queryByText('Mood m1')).toBeNull());
    expect(useSession().setActiveCheckin).toHaveBeenCalledWith(null);
  });

  it('hủy check-in: giữ lại thì không gọi API, lỗi thì giữ check-in, xác nhận mới hủy (TC-016)', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const session = useSession() as { activeCheckin: unknown };
    session.activeCheckin = { venue: venue(), momentCount: 1 };
    try {
      api.getMeApi.mockRejectedValue(offline);
      api.getCurrentCheckinApi.mockRejectedValue(offline);
      api.getCurrentMomentsApi.mockRejectedValue(offline);
      api.cancelCheckinApi.mockRejectedValueOnce(offline).mockResolvedValueOnce(undefined);
      await open(ProfileScreen);
      await pressLabel('Kết thúc check-in');
      await answer(alert, 'Giữ lại');
      expect(api.cancelCheckinApi).not.toHaveBeenCalled();

      await pressLabel('Kết thúc check-in');
      await answer(alert, 'Hủy check-in');
      await waitFor(() => expect(alert).toHaveBeenLastCalledWith('Chưa hủy được check-in', 'mất mạng'));
      expect(useSession().setActiveCheckin).not.toHaveBeenCalled();

      await pressLabel('Kết thúc check-in');
      await answer(alert, 'Hủy check-in');
      await waitFor(() => expect(useSession().setActiveCheckin).toHaveBeenCalledWith(null));
    } finally {
      session.activeCheckin = null;
    }
  });
});

describe('Khám phá', () => {
  it('màn Check-in chỉ đếm thẻ của người khác, không tính Moment của mình (TC-028)', async () => {
    api.getCurrentCheckinApi.mockResolvedValue({ checkin: { activeMomentCount: 1 } });
    api.getDiscoveryDeckApi.mockResolvedValue({ data: [], page });
    await open(CheckedInScreen, { ...venue(), momentCount: 1 });
    await see('Chưa có thẻ để khám phá · Bạn có 1 Moment');
    expect(screen.queryByText('Chạm để lật thẻ bài')).toBeNull();
    await screen.unmount();

    api.getDiscoveryDeckApi.mockResolvedValue({ data: [card('m1'), card('m2')], page });
    await open(CheckedInScreen, { ...venue(), momentCount: 1 });
    await see('2 thẻ để khám phá · Bạn có 1 Moment');
    await press('Chạm để lật thẻ bài');
    expect(navigation.navigate).toHaveBeenCalledWith('Discovery', expect.anything());
    await screen.unmount();

    api.getDiscoveryDeckApi.mockRejectedValue(offline);
    await open(CheckedInScreen, { ...venue(), momentCount: 1 });
    await see('Mở Khám phá để xem thẻ · Bạn có 1 Moment');
  });

  it('chưa có Moment, đã xem hết và lỗi tải hiện khác nhau (TC-028)', async () => {
    api.getDiscoveryDeckApi.mockResolvedValue({ data: [], page });
    await open(DiscoveryScreen);
    await see('Chưa có Moment để khám phá');
    await screen.unmount();

    api.getDiscoveryDeckApi.mockResolvedValue({ data: [card('m1')], page });
    await open(DiscoveryScreen);
    await see('Mood m1');
    await pressLabel('Chuyển sang thẻ khoảnh khắc tiếp theo');
    await see('Đã xem hết Moment');
    await screen.unmount();

    for (const error of [offline, new realApi.ApiError('Lỗi máy chủ', 500)]) {
      api.getDiscoveryDeckApi.mockRejectedValueOnce(error);
      await open(DiscoveryScreen);
      await see('Không tải được Moment');
      expect(screen.getByText(error.message)).toBeTruthy();
      await press('Thử lại');
      await see('Mood m1');
      await screen.unmount();
    }
  });

  it('Report: thiếu lý do hoặc hủy thì không gửi; gửi xong thẻ bị loại (TC-037)', async () => {
    api.reportMomentApi.mockResolvedValue(undefined);
    await open(DiscoveryScreen);
    await see('Mood m1');
    await press('Báo cáo');
    await press('Chọn lý do để tiếp tục');
    expect(screen.queryByText('Bạn chắc chắn muốn báo cáo?')).toBeNull();
    await press('Spam / quảng cáo');
    await press('Gửi báo cáo');
    await press('Hủy');
    expect(api.reportMomentApi).not.toHaveBeenCalled();
    expect(screen.getByText('Mood m1')).toBeTruthy();

    await press('Báo cáo');
    await press('Spam / quảng cáo');
    await press('Gửi báo cáo');
    await press('Xác nhận');
    await see('Đã gửi báo cáo thành công');
    expect(api.reportMomentApi).toHaveBeenCalledTimes(1);
    expect(api.reportMomentApi).toHaveBeenCalledWith('tok', 'm1', 'spam');
    expect(screen.queryByText('Mood m1')).toBeNull();
    expect(api.reactToMomentApi).not.toHaveBeenCalled();
  });
});

describe('Chat', () => {
  const message = (id: string, content: string, senderId: string) => ({
    id,
    content,
    senderId,
    createdAt: new Date().toISOString(),
  });
  const openChat = async () => {
    await open(ChatScreen, { matchId: 'match-1', partnerName: 'QA-B' });
    await see('chào A');
  };
  const type = (text: string) => fireEvent.changeText(screen.getByLabelText('Nhập tin nhắn'), text);

  beforeEach(() => {
    api.getMessagesApi.mockResolvedValue({ data: [message('1', 'chào A', 'other')], page });
    api.getMatchApi.mockResolvedValue({ partner: { displayName: 'QA-B', avatarUrl: null } });
  });

  it('gửi tin thì hiện trong cuộc trò chuyện; tin rỗng không gửi (TC-043)', async () => {
    await openChat();
    await type('   ');
    await pressLabel('Gửi tin nhắn');
    expect(api.sendMessageApi).not.toHaveBeenCalled();
    let confirm = (_: unknown) => {};
    api.sendMessageApi.mockReturnValue(new Promise((resolve) => (confirm = resolve)));
    await type('chào B');
    await pressLabel('Gửi tin nhắn');
    await see('Đang gửi...');
    await act(async () => confirm(message('2', 'chào B', 'me')));
    await see('chào B');
    expect(screen.queryByText('Đang gửi...')).toBeNull();
    expect(api.sendMessageApi).toHaveBeenCalledWith('tok', 'match-1', 'chào B', expect.any(String));
    expect(screen.getByLabelText('Nhập tin nhắn').props.value).toBe('');
  });

  it('gửi lỗi thì giữ nội dung, gửi lại dùng cùng khóa, tin mới dùng khóa khác (TC-044)', async () => {
    api.sendMessageApi.mockRejectedValueOnce(offline).mockResolvedValueOnce(message('2', 'chào B', 'me'));
    await openChat();
    await type('chào B');
    await pressLabel('Gửi tin nhắn');
    await see('mất mạng');
    expect(screen.getByLabelText('Nhập tin nhắn').props.value).toBe('chào B');
    await pressLabel('Gửi tin nhắn');
    await see('chào B');

    api.sendMessageApi.mockResolvedValueOnce(message('3', 'chào B', 'me'));
    await type('chào B');
    await pressLabel('Gửi tin nhắn');
    await waitFor(() => expect(api.sendMessageApi).toHaveBeenCalledTimes(3));
    const keys = api.sendMessageApi.mock.calls.map((call) => call[3]);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it.each([
    ['Báo cáo người dùng', 'reportMatchUserApi', 'Đã gửi báo cáo thành công'],
    ['Chặn người dùng', 'blockUserApi', 'Đã chặn người dùng'],
    ['Bỏ Match', 'unmatchApi', null],
  ])('%s: hủy và lỗi không báo thành công, xác nhận mới gọi API (TC-040, 041, 042)', async (label, fn, success) => {
    const start = async () => {
      await pressLabel('Tùy chọn trò chuyện');
      await press(label);
      if (fn === 'reportMatchUserApi') {
        await press('Chọn lý do để tiếp tục');
        expect(screen.queryByText('Xác nhận')).toBeNull();
        await press('Quấy rối hoặc thiếu tôn trọng');
        await press('Gửi báo cáo');
      }
    };
    await openChat();
    await start();
    await press('Hủy');
    expect(api[fn]).not.toHaveBeenCalled();

    api[fn].mockRejectedValueOnce(offline);
    await start();
    await press('Xác nhận');
    await see('mất mạng');
    if (success) expect(screen.queryByText(success)).toBeNull();
    expect(navigation.navigate).not.toHaveBeenCalled();

    api[fn].mockResolvedValueOnce(undefined);
    await start();
    await press('Xác nhận');
    if (success) {
      await see(success);
      await press('Đã hiểu');
    }
    expect(api[fn]).toHaveBeenCalledTimes(2);
    const others = ['reportMatchUserApi', 'blockUserApi', 'unmatchApi'].filter((name) => name !== fn);
    others.forEach((name) => expect(api[name]).not.toHaveBeenCalled());
    if (fn === 'reportMatchUserApi') {
      expect(api[fn]).toHaveBeenLastCalledWith('tok', 'match-1', 'harassment');
      expect(navigation.navigate).not.toHaveBeenCalled();
    } else {
      expect(navigation.navigate).toHaveBeenCalledWith('ChatList', { removedId: 'match-1' });
    }
  });
});

describe('Hồ sơ', () => {
  it('đổi tên và avatar rồi Lưu; lỗi giữ bản nhập; Hủy không lưu (TC-045)', async () => {
    (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file://new.jpg', mimeType: 'image/jpeg', fileName: 'new.jpg' }],
    });
    const saved = { id: 'me', displayName: 'Tên mới' };
    api.updateMeApi.mockRejectedValueOnce(offline).mockResolvedValueOnce(saved);

    await open(EditProfileScreen);
    await fireEvent.changeText(screen.getByDisplayValue('QA-A'), 'Tên mới');
    await pressLabel('Đổi ảnh đại diện');
    await press('Lưu');
    await see('mất mạng');
    expect(screen.getByDisplayValue('Tên mới')).toBeTruthy();
    expect(useSession().setSession).not.toHaveBeenCalled();
    expect(navigation.goBack).not.toHaveBeenCalled();

    await press('Lưu');
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalledTimes(1));
    expect(api.updateMeApi).toHaveBeenLastCalledWith(
      'tok',
      expect.objectContaining({ displayName: 'Tên mới' }),
      expect.objectContaining({ uri: 'file://new.jpg' }),
    );
    expect(useSession().setSession).toHaveBeenCalledWith(expect.objectContaining({ user: saved }));
    await screen.unmount();

    await open(EditProfileScreen);
    await fireEvent.changeText(screen.getByDisplayValue('QA-A'), 'Bỏ đi');
    await pressLabel('Quay lại');
    expect(api.updateMeApi).toHaveBeenCalledTimes(2);
  });

  it('đăng xuất khi mất mạng vẫn xóa phiên và về màn đầu (TC-008)', async () => {
    api.getMeApi.mockRejectedValue(offline);
    api.getCurrentMomentsApi.mockRejectedValue(offline);
    api.logoutApi.mockRejectedValue(offline);
    await open(ProfileScreen);
    await press('Đăng xuất');
    await waitFor(() => expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'WelcomeStart' }] }));
    expect(useSession().setSession).toHaveBeenCalledWith(null);
    expect(api.cancelCheckinApi).not.toHaveBeenCalled();
  });
});

describe('Thông báo', () => {
  it('tải lỗi thì báo lỗi và thử lại được, không hiện như danh sách rỗng (TC-035)', async () => {
    const like = { id: '1', type: 'like', text: 'tb 1', readAt: null, createdAt: new Date().toISOString() };
    api.getNotificationsApi.mockRejectedValueOnce(offline).mockResolvedValueOnce({ data: [like], page });
    await open(NotificationsScreen);
    await see('mất mạng Chạm để thử lại.');
    expect(screen.queryByText('Bạn chưa có thông báo nào mới')).toBeNull();
    await press('mất mạng Chạm để thử lại.');
    await see('tb 1');
    expect(screen.queryByText('mất mạng Chạm để thử lại.')).toBeNull();
  });

  it('badge đúng số, danh sách không trùng, Đọc hết đưa badge về 0 (TC-053)', async () => {
    const item = (id: string, type: string) => ({ id, type, text: `tb ${id}`, readAt: null, createdAt: new Date().toISOString() });
    let unread = 3;
    api.getUnreadNotificationCountApi.mockImplementation(async () => unread);
    api.getNotificationsApi.mockImplementation(async (_token: string, cursor?: string) =>
      cursor
        ? { data: [item('2', 'match'), item('1', 'like')], page }
        : { data: [item('3', 'message'), item('2', 'match')], page: { hasMore: true, nextCursor: 'c' } },
    );
    api.markAllNotificationsReadApi.mockImplementation(async () => {
      unread = 0;
    });

    await open(NotificationsScreen);
    await see('3');
    await see('tb 3');
    await fireEvent(screen.getByText('tb 3'), 'endReached');
    await see('tb 1');
    expect(screen.getAllByText(/^tb /).map((node) => node.props.children)).toEqual(['tb 3', 'tb 2', 'tb 1']);
    expect(screen.getAllByHintText('Chưa đọc')).toHaveLength(3);

    await press('Đọc hết');
    await waitFor(() => expect(screen.queryByText('3')).toBeNull());
    expect(screen.queryAllByHintText('Chưa đọc')).toHaveLength(0);
  });
});
