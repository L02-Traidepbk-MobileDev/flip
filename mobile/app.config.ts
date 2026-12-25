/// <reference types="node" />
import { parseEnv } from '@expo/env';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * EXPO_OWNER and EAS_PROJECT_ID. EAS CLI reads the app config with .env files
 * turned off (EXPO_NO_DOTENV), so it would not see them in .env.local and
 * would ask to set up the project again. These two are read from .env.local
 * directly; a value already in the environment (for example `eas env` on the
 * build server) wins. Other variables still come from `eas env` on EAS.
 */
function easProject(projectRoot: string) {
  const file = path.join(projectRoot, '.env.local');
  const local = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  const pick = (key: string) => process.env[key]?.trim() || local[key]?.trim() || undefined;
  return { owner: pick('EXPO_OWNER'), projectId: pick('EAS_PROJECT_ID') };
}


/**
 * Extends app.json with sign-in providers whose native config comes from
 * environment variables (.env.local locally, `eas env` for EAS builds):
 *
 * - GOOGLE_IOS_URL_SCHEME: the iOS OAuth client's reversed client ID, for
 *   example com.googleusercontent.apps.1234-abc. iOS only; Android needs no
 *   config because Google matches the package name and SHA-1.
 * - FACEBOOK_APP_ID, FACEBOOK_CLIENT_TOKEN: from the Facebook app's
 *   Settings > Basic and Settings > Advanced. Without them the Facebook SDK is
 *   not configured and the button shows a message instead.
 * - EXPO_OWNER, EAS_PROJECT_ID: the Expo account (or organization) and EAS
 *   project to build with, from `eas init` or the project page on expo.dev.
 *   Only `eas build` needs them; `npx expo start` works without.
 */
export default ({ config, projectRoot }: ConfigContext): ExpoConfig => {
  const plugins = [...(config.plugins ?? [])];
  if (!plugins.includes('expo-secure-store')) {
    plugins.push('expo-secure-store');
  }

  const iosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME?.trim();
  if (iosUrlScheme) {
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme }]);
  }

  const facebookAppId = process.env.FACEBOOK_APP_ID?.trim();
  const facebookClientToken = process.env.FACEBOOK_CLIENT_TOKEN?.trim();
  if (facebookAppId && facebookClientToken) {
    plugins.push([
      'react-native-fbsdk-next',
      {
        appID: facebookAppId,
        clientToken: facebookClientToken,
        displayName: 'Flip',
        scheme: `fb${facebookAppId}`,
        // Login only: no analytics events or advertising ID.
        isAutoInitEnabled: true,
        autoLogAppEventsEnabled: false,
        advertiserIDCollectionEnabled: false,
      },
    ]);
  }

  // Sentry native crash reporting. Source maps are uploaded during release
  // builds only when SENTRY_AUTH_TOKEN is set (as an `eas env` secret).
  plugins.push([
    '@sentry/react-native/expo',
    {
      url: 'https://sentry.io/',
      organization: process.env.SENTRY_ORG?.trim(),
      project: process.env.SENTRY_PROJECT?.trim(),
      disableAutoUpload: !process.env.SENTRY_AUTH_TOKEN?.trim(),
    },
  ]);

  const { owner, projectId } = easProject(projectRoot);

  return {
    ...config,
    name: config.name ?? 'Flip local',
    slug: config.slug ?? 'flip-local',
    owner: owner ?? config.owner,
    plugins,
    extra: {
      ...config.extra,
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}),
      facebookConfigured: !!(facebookAppId && facebookClientToken),
      // The iOS client ID is the URL scheme reversed. Null: Google sign-in is not set up for iOS.
      googleIosClientId: iosClientIdFromScheme(iosUrlScheme),
    },
  };
};

/** com.googleusercontent.apps.1234-abc -> 1234-abc.apps.googleusercontent.com */
function iosClientIdFromScheme(scheme: string | undefined): string | null {
  const prefix = 'com.googleusercontent.apps.';
  return scheme?.startsWith(prefix) ? `${scheme.slice(prefix.length)}.apps.googleusercontent.com` : null;
}
