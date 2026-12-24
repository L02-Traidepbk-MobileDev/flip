import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Session } from './api';

const SESSION_KEY = 'flip_auth_session_v1';

/**
 * Persists the signed-in session across app restarts:
 * - iOS / Android: Keychain / Keystore via expo-secure-store
 * - Web: localStorage
 * Wrapped in try/catch so missing native modules or quota errors never crash the app.
 */
export async function loadStoredSession(): Promise<Session | null> {
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      raw = typeof globalThis.localStorage !== 'undefined'
        ? globalThis.localStorage.getItem(SESSION_KEY)
        : null;
    } else {
      raw = await SecureStore.getItemAsync(SESSION_KEY);
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session> | null;
    if (!parsed || typeof parsed.token !== 'string' || typeof parsed.account !== 'string') {
      return null;
    }
    return {
      token: parsed.token,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : undefined,
      account: parsed.account,
      user: parsed.user,
    };
  } catch {
    return null;
  }
}

export async function saveStoredSession(session: Session): Promise<void> {
  try {
    const serialized = JSON.stringify(session);
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.setItem(SESSION_KEY, serialized);
      }
      return;
    }
    await SecureStore.setItemAsync(SESSION_KEY, serialized);
  } catch {
    // Best-effort persistence: ignore storage failures.
  }
}

export async function clearStoredSession(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.removeItem(SESSION_KEY);
      }
      return;
    }
    await SecureStore.deleteItemAsync(SESSION_KEY);
  } catch {
    // Ignore storage failures.
  }
}
