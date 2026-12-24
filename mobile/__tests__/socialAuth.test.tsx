/**
 * Đăng nhập Google và Facebook (UC-01, UC-15). Test case QA: TC-003, TC-005.
 * SDK native được thay bằng bản giả: trên máy thật cần development build/APK,
 * Expo Go không có module native của hai SDK này.
 */
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { NativeModules, TurboModuleRegistry } from 'react-native';

const mockGoogle = {
  configure: jest.fn(),
  hasPlayServices: jest.fn(),
  hasPreviousSignIn: jest.fn(() => false),
  signOut: jest.fn(),
  signIn: jest.fn(),
};
const mockStatusCodes = { SIGN_IN_CANCELLED: 'CANCELLED', IN_PROGRESS: 'IN_PROGRESS', PLAY_SERVICES_NOT_AVAILABLE: 'NO_PLAY' };
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: mockGoogle,
  statusCodes: mockStatusCodes,
  isSuccessResponse: (r: { type: string }) => r.type === 'success',
  isErrorWithCode: (e: unknown) => typeof e === 'object' && e !== null && 'code' in e,
}));

const mockFacebook = { logOut: jest.fn(), logInWithPermissions: jest.fn(), getCurrentAccessToken: jest.fn() };
jest.mock('react-native-fbsdk-next', () => ({
  LoginManager: { logOut: mockFacebook.logOut, logInWithPermissions: mockFacebook.logInWithPermissions },
  AccessToken: { getCurrentAccessToken: mockFacebook.getCurrentAccessToken },
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { facebookConfigured: true, googleIosClientId: 'ios-id' } } },
}));

jest.mock('../src/services/api', () => {
  const actual = jest.requireActual('../src/services/api');
  return { ...actual, googleAuthApi: jest.fn(), facebookAuthApi: jest.fn(), getDeviceId: () => 'device-1' };
});

import { facebookAuthApi, googleAuthApi } from '../src/services/api';
import { signInWithFacebook } from '../src/services/facebookAuth';
import { signInWithGoogle } from '../src/services/googleAuth';
import { SessionContext } from '../src/services/session';
import { useSocialAuth } from '../src/screens/auth/useSocialAuth';

const nativeModules = NativeModules as Record<string, unknown>;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-id';
  nativeModules.RNGoogleSignin = {};
  nativeModules.FBLoginManager = {};
  jest.spyOn(TurboModuleRegistry, 'get').mockReturnValue(null);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('signInWithGoogle', () => {
  it('trả ID token khi chọn tài khoản thành công; cấu hình bằng Web client ID', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: 'id-token' } });
    await expect(signInWithGoogle()).resolves.toEqual({ type: 'success', idToken: 'id-token' });
    expect(mockGoogle.configure).toHaveBeenCalledWith(expect.objectContaining({ webClientId: 'web-id' }));
  });

  it('đăng xuất phiên Google cũ để luôn hiện bảng chọn tài khoản', async () => {
    mockGoogle.hasPreviousSignIn.mockReturnValueOnce(true);
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: 't' } });
    await signInWithGoogle();
    expect(mockGoogle.signOut).toHaveBeenCalled();
  });

  it('người dùng hủy thì trả cancelled, không báo lỗi', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'cancelled' });
    await expect(signInWithGoogle()).resolves.toEqual({ type: 'cancelled' });
    mockGoogle.signIn.mockRejectedValue({ code: 'CANCELLED' });
    await expect(signInWithGoogle()).resolves.toEqual({ type: 'cancelled' });
  });

  it('thiếu ID token, đang đăng nhập hoặc lỗi khác đều có thông báo cho người dùng', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: null } });
    await expect(signInWithGoogle()).rejects.toThrow('ID token');
    mockGoogle.signIn.mockRejectedValue({ code: 'IN_PROGRESS' });
    await expect(signInWithGoogle()).rejects.toThrow('Đang đăng nhập Google');
    mockGoogle.signIn.mockRejectedValue(new Error('DEVELOPER_ERROR'));
    await expect(signInWithGoogle()).rejects.toThrow('Không đăng nhập được bằng Google');
  });

  it('Expo Go không có module native: báo cần development build', async () => {
    delete nativeModules.RNGoogleSignin;
    await expect(signInWithGoogle()).rejects.toThrow('development build');
    expect(mockGoogle.signIn).not.toHaveBeenCalled();
  });
});

describe('signInWithFacebook', () => {
  it('trả access token sau khi đăng nhập, chỉ xin quyền public_profile, không xin email', async () => {
    mockFacebook.logInWithPermissions.mockResolvedValue({ isCancelled: false });
    mockFacebook.getCurrentAccessToken.mockResolvedValue({ accessToken: 'fb-token' });
    await expect(signInWithFacebook()).resolves.toEqual({ type: 'success', accessToken: 'fb-token' });
    expect(mockFacebook.logOut).toHaveBeenCalled();
    expect(mockFacebook.logInWithPermissions).toHaveBeenCalledWith(['public_profile']);
  });

  it('người dùng hủy thì trả cancelled', async () => {
    mockFacebook.logInWithPermissions.mockResolvedValue({ isCancelled: true });
    await expect(signInWithFacebook()).resolves.toEqual({ type: 'cancelled' });
  });

  it('không có token hoặc SDK lỗi thì báo lỗi dễ hiểu', async () => {
    mockFacebook.logInWithPermissions.mockResolvedValue({ isCancelled: false });
    mockFacebook.getCurrentAccessToken.mockResolvedValue(null);
    await expect(signInWithFacebook()).rejects.toThrow('access token');
    mockFacebook.logInWithPermissions.mockRejectedValue(new Error('Invalid key hash'));
    await expect(signInWithFacebook()).rejects.toThrow('Không đăng nhập được bằng Facebook');
  });

  it('Expo Go không có module native: báo cần development build', async () => {
    delete nativeModules.FBLoginManager;
    await expect(signInWithFacebook()).rejects.toThrow('development build');
  });
});

describe('useSocialAuth (màn Đăng nhập / Đăng ký)', () => {
  const user = { id: 'u1', displayName: 'QA Google' };
  const session = { accessToken: 'a', refreshToken: 'r', user };

  async function setup() {
    const setSession = jest.fn();
    const navigation = { reset: jest.fn() };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SessionContext.Provider value={{ session: null, setSession, activeCheckin: null, setActiveCheckin: () => {} }}>
        {children}
      </SessionContext.Provider>
    );
    const hook = await renderHook(() => useSocialAuth(navigation as never), { wrapper });
    return { hook, setSession, navigation };
  }

  it('tài khoản mới đi tới bước chọn biệt danh', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: 'g' } });
    (googleAuthApi as jest.Mock).mockResolvedValue({ ...session, isNewAccount: true });
    const { hook, setSession, navigation } = await setup();
    await act(() => hook.result.current.continueWith('Google'));
    expect(googleAuthApi).toHaveBeenCalledWith({ idToken: 'g', deviceId: 'device-1' });
    expect(setSession).toHaveBeenCalledWith({ token: 'a', refreshToken: 'r', account: 'QA Google', user });
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'ChooseNickname' }] });
  });

  it('tài khoản đã có đi thẳng vào trang chủ check-in', async () => {
    mockFacebook.logInWithPermissions.mockResolvedValue({ isCancelled: false });
    mockFacebook.getCurrentAccessToken.mockResolvedValue({ accessToken: 'f' });
    (facebookAuthApi as jest.Mock).mockResolvedValue({ ...session, isNewAccount: false });
    const { hook, navigation } = await setup();
    await act(() => hook.result.current.continueWith('Facebook'));
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'CheckInHome' }] });
  });

  it('hủy đăng nhập không mở phiên và không hiện lỗi', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'cancelled' });
    const { hook, setSession } = await setup();
    await act(() => hook.result.current.continueWith('Google'));
    expect(setSession).not.toHaveBeenCalled();
    expect(hook.result.current.notice).toBe('');
    expect(hook.result.current.busyProvider).toBeNull();
  });

  it('backend từ chối token thì hiện thông báo và cho thử lại', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: 'g' } });
    (googleAuthApi as jest.Mock).mockRejectedValue(new Error('Không xác minh được tài khoản Google.'));
    const { hook, setSession } = await setup();
    await act(() => hook.result.current.continueWith('Google'));
    expect(setSession).not.toHaveBeenCalled();
    expect(hook.result.current.notice).toBe('Không xác minh được tài khoản Google.');
    expect(hook.result.current.busyProvider).toBeNull();
  });
});
