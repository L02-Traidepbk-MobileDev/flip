/**
 * Sentry setup of the app (TC-048, TC-049): off without a DSN, no personal
 * data, counters and error reports in the expected shape.
 */
jest.unmock('../src/services/monitoring');

const mockSentry = {
  init: jest.fn(),
  reactNavigationIntegration: jest.fn(() => ({ name: 'ReactNavigation' })),
  metrics: { count: jest.fn() },
  addBreadcrumb: jest.fn(),
  captureException: jest.fn(),
};
jest.mock('@sentry/react-native', () => mockSentry);
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.2.3' } } }));

function load(env: Record<string, string | undefined>) {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  for (const [key, value] of Object.entries(env)) if (value === undefined) delete process.env[key];
  let monitoring!: typeof import('../src/services/monitoring');
  jest.isolateModules(() => {
    monitoring = require('../src/services/monitoring');
  });
  process.env = saved;
  return monitoring;
}

beforeEach(() => jest.clearAllMocks());

describe('Sentry.init', () => {
  it('không có EXPO_PUBLIC_SENTRY_DSN thì tắt Sentry', () => {
    load({ EXPO_PUBLIC_SENTRY_DSN: undefined });
    expect(mockSentry.init).toHaveBeenCalledWith(expect.objectContaining({ dsn: undefined, enabled: false }));
  });

  it('có DSN thì bật, gắn release và environment, không gửi PII, ảnh chụp màn hình hay cây view', () => {
    load({ EXPO_PUBLIC_SENTRY_DSN: ' https://key@o1.ingest.sentry.io/2 ', EXPO_PUBLIC_SENTRY_ENVIRONMENT: 'qa-test' });
    const options = mockSentry.init.mock.calls[0][0];
    expect(options).toMatchObject({
      dsn: 'https://key@o1.ingest.sentry.io/2',
      enabled: true,
      environment: 'qa-test',
      release: 'flip@1.2.3',
      sendDefaultPii: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      enableAutoSessionTracking: true,
    });
  });
});

describe('track và reportError', () => {
  it('track ghi một bộ đếm và một breadcrumb cùng thuộc tính', () => {
    const { track } = load({});
    track('discovery_photo_view', { position: 2, deckSize: 5 });
    expect(mockSentry.metrics.count).toHaveBeenCalledWith('discovery_photo_view', 1, {
      attributes: { position: 2, deckSize: 5 },
    });
    expect(mockSentry.addBreadcrumb).toHaveBeenCalledWith({
      category: 'interaction',
      message: 'discovery_photo_view',
      data: { position: 2, deckSize: 5 },
    });
  });

  it('reportError gửi lỗi kèm tag ngữ cảnh, hoặc không kèm gì', () => {
    const { reportError } = load({});
    const error = new Error('API 500 GET /discovery/deck');
    reportError(error, { status: 500 });
    expect(mockSentry.captureException).toHaveBeenLastCalledWith(error, { tags: { status: 500 } });
    reportError(error);
    expect(mockSentry.captureException).toHaveBeenLastCalledWith(error, undefined);
  });
});
