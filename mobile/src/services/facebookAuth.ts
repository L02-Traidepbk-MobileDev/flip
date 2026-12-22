import Constants from 'expo-constants';
import { NativeModules, Platform } from 'react-native';

type FacebookModule = typeof import('react-native-fbsdk-next');

export type FacebookSignInResult = { type: 'success'; accessToken: string } | { type: 'cancelled' };

/** A failure to show to the user as is. */
export class FacebookSignInError extends Error {}

/**
 * Loads the SDK on first use. Expo Go and the web build do not include the
 * native module, and a build without FACEBOOK_APP_ID has no SDK config.
 */
function loadModule(): FacebookModule {
  if (Platform.OS === 'web') {
    throw new FacebookSignInError('Đăng nhập Facebook chưa hỗ trợ trên bản web.');
  }
  if (!NativeModules.FBLoginManager) {
    throw new FacebookSignInError(
      'Đăng nhập Facebook cần bản development build, không chạy trong Expo Go.',
    );
  }
  if (!Constants.expoConfig?.extra?.facebookConfigured) {
    throw new FacebookSignInError('App chưa được cấu hình Facebook App ID.');
  }
  return require('react-native-fbsdk-next') as FacebookModule;
}

/** Opens Facebook Login and returns an access token for POST /auth/social. */
export async function signInWithFacebook(): Promise<FacebookSignInResult> {
  const { AccessToken, LoginManager } = loadModule();
  try {
    // Start clean so a stale token from another account is not reused.
    LoginManager.logOut();
    const result = await LoginManager.logInWithPermissions(['public_profile', 'email']);
    if (result.isCancelled) return { type: 'cancelled' };

    const token = await AccessToken.getCurrentAccessToken();
    if (!token?.accessToken) {
      throw new FacebookSignInError('Facebook không trả về access token. Vui lòng thử lại.');
    }
    return { type: 'success', accessToken: token.accessToken };
  } catch (error) {
    if (error instanceof FacebookSignInError) throw error;
    if (__DEV__) {
      // "Invalid key hash" here means the app's key hash is missing in the
      // Facebook app's Android settings.
      console.warn('Facebook sign-in failed', error);
    }
    throw new FacebookSignInError('Không đăng nhập được bằng Facebook. Vui lòng thử lại.');
  }
}
