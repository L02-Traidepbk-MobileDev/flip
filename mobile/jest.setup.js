/* global jest */
// Sentry is not needed in unit tests (and its ESM build does not load in Jest).
jest.mock('./src/services/monitoring', () => ({
  track: jest.fn(),
  reportError: jest.fn(),
  navigationIntegration: { registerNavigationContainer: jest.fn() },
  Sentry: { wrap: (component) => component },
}));
