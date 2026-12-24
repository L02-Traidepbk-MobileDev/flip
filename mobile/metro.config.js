// Same as Expo's default Metro config, plus Sentry debug IDs for source maps.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
