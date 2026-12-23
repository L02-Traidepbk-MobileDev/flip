import Constants from 'expo-constants';
import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

type GoogleSignInModule = typeof import('@react-native-google-signin/google-signin');

export type GoogleSignInResult = { type: 'success'; idToken: string } | { type: 'cancelled' };

/** A failure to show to the user as is. */
export class GoogleSignInError extends Error {}

let configured = false;

/**
 * Loads the native module on first use. Expo Go and the web build do not
 * include it, and importing it there throws, so it is not imported at the top.
 */
function loadModule(): GoogleSignInModule {
  if (Platform.OS === 'web') {
    throw new GoogleSignInError('Đăng nhập Google chưa hỗ trợ trên bản web.');
  }
  // Checked before require: in Expo Go the module throws while loading, which
  // floods the dev console with errors. Same check as Facebook.
  if (!TurboModuleRegistry.get('RNGoogleSignin') && !NativeModules.RNGoogleSignin) {
    throw new GoogleSignInError(
      'Đăng nhập Google cần bản development build, không chạy trong Expo Go.',
    );
  }
  // iOS needs the iOS OAuth client; without it signIn() crashes the app.
  const iosClientId = Constants.expoConfig?.extra?.googleIosClientId as string | null | undefined;
  if (Platform.OS === 'ios' && !iosClientId) {
    throw new GoogleSignInError('Đăng nhập Google trên iPhone chưa được cấu hình (thiếu GOOGLE_IOS_URL_SCHEME).');
  }
  const mod = require('@react-native-google-signin/google-signin') as GoogleSignInModule;
  if (!configured) {
    const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
    if (!webClientId) {
      throw new GoogleSignInError('Thiếu EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID trong cấu hình app.');
    }
    // webClientId makes the ID token's audience the Web client, which the backend checks.
    mod.GoogleSignin.configure({ webClientId, ...(iosClientId ? { iosClientId } : {}) });
    configured = true;
  }
  return mod;
}

/** Opens the Google account picker and returns an ID token for POST /auth/social. */
export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = loadModule();
  try {
    if (Platform.OS === 'android') {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    }
    // Sign out first so the account picker shows every time.
    if (GoogleSignin.hasPreviousSignIn()) {
      await GoogleSignin.signOut();
    }
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) {
      return { type: 'cancelled' };
    }
    if (!response.data.idToken) {
      throw new GoogleSignInError('Google không trả về ID token. Kiểm tra lại Web client ID.');
    }
    return { type: 'success', idToken: response.data.idToken };
  } catch (error) {
    if (error instanceof GoogleSignInError) throw error;
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) return { type: 'cancelled' };
      if (error.code === statusCodes.IN_PROGRESS) {
        throw new GoogleSignInError('Đang đăng nhập Google, vui lòng chờ.');
      }
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new GoogleSignInError('Thiết bị chưa có Google Play Services.');
      }
    }
    if (__DEV__) {
      // DEVELOPER_ERROR here usually means the package name or SHA-1 does not
      // match an Android OAuth client in Google Cloud Console.
      console.warn('Google sign-in failed', error);
    }
    throw new GoogleSignInError('Không đăng nhập được bằng Google. Vui lòng thử lại.');
  }
}
