/**
 * Màn hình Khám phá và Xem lại ảnh. Test case QA: TC-030 (Like giữ nguyên thẻ),
 * TC-017 (nút gửi và nút X vẫn hiện khi bàn phím mở).
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { DeviceEventEmitter, Keyboard } from 'react-native';

jest.mock('@react-navigation/native', () => {
  const React = jest.requireActual('react');
  return { useFocusEffect: (cb: () => void) => React.useEffect(cb, [cb]) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../src/components/ProtectedImage', () => ({ ProtectedImage: () => null }));
jest.mock('../src/screens/check-in/CheckInShared', () => ({
  CheckInScaffold: ({ children }: { children: unknown }) => children,
}));
jest.mock('../src/services/session', () => {
  const value = { session: { token: 'tok' }, activeCheckin: null, setActiveCheckin: jest.fn() };
  return { useSession: () => value };
});
jest.mock('../src/services/api', () => ({
  ...jest.requireActual('../src/services/api'),
  getDiscoveryDeckApi: jest.fn(),
  getCurrentCheckinApi: jest.fn(),
  reactToMomentApi: jest.fn(),
}));

import DiscoveryScreen from '../src/screens/discovery/DiscoveryScreen';
import { CreateMomentScreen } from '../src/screens/check-in/CreateMomentScreen';
import { getCurrentCheckinApi, getDiscoveryDeckApi, reactToMomentApi } from '../src/services/api';

// The first render loads React Native lazily, which can take more than 5 s on a cold start.
jest.setTimeout(30_000);

const card = (id: string) => ({
  id,
  caption: `Mood ${id}`,
  photoUrl: `http://x/${id}.jpg`,
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  venue: { id: 'v', name: 'Zone A' },
});
const navigation = { navigate: jest.fn(), goBack: jest.fn(), reset: jest.fn() };
const nextCard = 'Chuyển sang thẻ khoảnh khắc tiếp theo';

async function openDeck() {
  await render(<DiscoveryScreen navigation={navigation as never} route={{ params: undefined } as never} />);
  await waitFor(() => expect(screen.getByText('Mood m1')).toBeTruthy());
}

beforeEach(() => {
  jest.clearAllMocks();
  (getDiscoveryDeckApi as jest.Mock).mockResolvedValue({
    data: [card('m1'), card('m2')],
    page: { hasMore: false, nextCursor: null },
  });
  (getCurrentCheckinApi as jest.Mock).mockResolvedValue({ checkin: null });
  (reactToMomentApi as jest.Mock).mockResolvedValue({ matched: false, match: null });
});

describe('Khám phá', () => {
  it('Like giữ nguyên thẻ, đổi nút, bấm lại không gửi thêm và chuyển thẻ không ghi Pass', async () => {
    await openDeck();
    await fireEvent.press(screen.getByText('Like'));
    await waitFor(() => expect(screen.getByText('Đã Like')).toBeTruthy());
    expect(screen.getByText('Mood m1')).toBeTruthy();

    await fireEvent.press(screen.getByText('Đã Like'));
    await fireEvent.press(screen.getByLabelText(nextCard));
    expect(screen.getByText('Mood m2')).toBeTruthy();
    expect(screen.getByText('Like')).toBeTruthy();
    expect(reactToMomentApi).toHaveBeenCalledTimes(1);
    expect(reactToMomentApi).toHaveBeenCalledWith('m1', 'like', 'tok', expect.any(String));
  });

  it('chuyển thẻ chưa Like thì ghi Pass', async () => {
    await openDeck();
    await fireEvent.press(screen.getByLabelText(nextCard));
    expect(reactToMomentApi).toHaveBeenCalledWith('m1', 'pass', 'tok', expect.any(String));
  });

  it('Like lỗi thì không đổi nút và cho thử lại', async () => {
    (reactToMomentApi as jest.Mock).mockRejectedValueOnce(new Error('mất mạng'));
    await openDeck();
    await fireEvent.press(screen.getByText('Like'));
    await waitFor(() => expect(screen.getByText('Không thể gửi lượt thích lúc này.')).toBeTruthy());
    expect(screen.getByText('Like')).toBeTruthy();
    expect(screen.getByText('Mood m1')).toBeTruthy();
  });

  it('Like đối ứng mở màn Match', async () => {
    (reactToMomentApi as jest.Mock).mockResolvedValue({
      matched: true,
      match: { id: 'match-1', partner: { displayName: 'B', avatarUrl: null } },
    });
    await openDeck();
    await fireEvent.press(screen.getByText('Like'));
    await waitFor(() =>
      expect(navigation.navigate).toHaveBeenCalledWith('Match', expect.objectContaining({ matchId: 'match-1' })),
    );
  });
});

describe('Xem lại ảnh', () => {
  it('nút gửi và nút X vẫn hiện khi bàn phím mở', async () => {
    const listeners: Record<string, () => void> = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, cb: () => void) => {
      listeners[name] = cb;
      return DeviceEventEmitter.addListener(name, cb);
    }) as never);
    const params = { id: 'v', name: 'Zone A', fullName: 'Zone A', latitude: 1, longitude: 1, photoUri: 'file://a.jpg' };
    await render(<CreateMomentScreen navigation={navigation as never} route={{ params } as never} />);
    await act(async () => listeners.keyboardWillShow());
    expect(screen.getByLabelText('Đăng khoảnh khắc')).toBeTruthy();
    expect(screen.getByLabelText('Hủy và chọn lại ảnh')).toBeTruthy();
  });
});
