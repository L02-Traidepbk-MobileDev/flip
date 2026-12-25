import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

/**
 * Sentry: crashes, JS errors, crash-free sessions (reliability) and a few
 * counters for how people use the app (interaction).
 *
 * Off unless EXPO_PUBLIC_SENTRY_DSN is set. Never send phone numbers, names,
 * photos, chat text or GPS coordinates: only event names and small enums.
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();

export const navigationIntegration = Sentry.reactNavigationIntegration();

Sentry.init({
  dsn,
  enabled: !!dsn,
  environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ?? (__DEV__ ? 'development' : 'production'),
  release: `flip@${Constants.expoConfig?.version ?? 'unknown'}`,
  sendDefaultPii: false,
  attachScreenshot: false,
  attachViewHierarchy: false,
  enableAutoSessionTracking: true,
  tracesSampleRate: __DEV__ ? 1.0 : 0.2,
  integrations: [navigationIntegration],
});

/** Interaction events counted on the Sentry metrics dashboard. */
export type TrackEvent =
  | 'moment_create_started'
  | 'moment_create_success'
  | 'discovery_photo_view'
  | 'discovery_like'
  | 'discovery_pass'
  | 'match_created'
  | 'api_network_error';

export function track(event: TrackEvent, attributes?: Record<string, string | number | boolean>) {
  Sentry.metrics.count(event, 1, { attributes });
  Sentry.addBreadcrumb({ category: 'interaction', message: event, data: attributes });
}

/** Reports an unexpected error without crashing the app. */
export function reportError(error: unknown, context?: Record<string, string | number>) {
  Sentry.captureException(error, context ? { tags: context } : undefined);
}

export { Sentry };
