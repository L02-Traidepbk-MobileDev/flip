import { useState } from 'react';
import type { ScreenProps } from '../../navigation/types';
import { facebookAuthApi, getDeviceId, googleAuthApi, type OtpVerifyResponse } from '../../services/api';
import { signInWithFacebook } from '../../services/facebookAuth';
import { signInWithGoogle } from '../../services/googleAuth';
import { useSession } from '../../services/session';

type AuthNavigation = ScreenProps<'Login'>['navigation'] | ScreenProps<'SignUp'>['navigation'];
export type SocialProvider = 'Google' | 'Facebook';

/** Gets the provider's token, then exchanges it for a Flip session. Null when cancelled. */
async function authenticate(provider: SocialProvider): Promise<OtpVerifyResponse | null> {
  const deviceId = getDeviceId();
  if (provider === 'Google') {
    const google = await signInWithGoogle();
    return google.type === 'cancelled' ? null : googleAuthApi({ idToken: google.idToken, deviceId });
  }
  const facebook = await signInWithFacebook();
  return facebook.type === 'cancelled'
    ? null
    : facebookAuthApi({ accessToken: facebook.accessToken, deviceId });
}

/** "Tiếp tục với Google / Facebook" for the Login and SignUp screens. */
export function useSocialAuth(navigation: AuthNavigation) {
  const { setSession } = useSession();
  const [busyProvider, setBusyProvider] = useState<SocialProvider | null>(null);
  const [notice, setNotice] = useState('');

  async function continueWith(provider: SocialProvider) {
    if (busyProvider) return;
    setBusyProvider(provider);
    setNotice('');
    try {
      const res = await authenticate(provider);
      if (!res) return;
      setSession({
        token: res.accessToken,
        refreshToken: res.refreshToken,
        account: res.user.displayName,
        user: res.user,
      });
      navigation.reset({
        index: 0,
        // A new account starts with the provider's profile name: let the person change it first.
        routes: [{ name: res.isNewAccount ? 'ChooseNickname' : 'CheckInHome' }],
      });
    } catch (err) {
      // Sign-in errors, ApiError and network errors all carry a message for the user.
      setNotice(
        err instanceof Error ? err.message : `Không đăng nhập được bằng ${provider}. Vui lòng thử lại.`,
      );
    } finally {
      setBusyProvider(null);
    }
  }

  return { busyProvider, notice, continueWith };
}
