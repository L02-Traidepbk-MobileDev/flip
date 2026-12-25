/* global jest */
// Sentry is not needed in unit tests (and its ESM build does not load in Jest).
jest.mock('./src/services/monitoring', () => ({
  track: jest.fn(),
  reportError: jest.fn(),
  navigationIntegration: { registerNavigationContainer: jest.fn() },
  Sentry: { wrap: (component) => component },
}));

// Photos are read from disk with File(uri).bytes() before the upload.
jest.mock('expo-file-system', () => ({
  File: jest.fn((uri) => ({ uri, bytes: async () => new Uint8Array([0xff, 0xd8, 0xff]) })),
}));
