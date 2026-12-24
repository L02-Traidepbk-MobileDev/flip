import { isLocationExpired } from '../src/screens/check-in/useDeviceLocation';

describe('isLocationExpired (GPS result valid for 5 minutes)', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const secondsAgo = (s: number) => new Date(now.getTime() - s * 1000).toISOString();

  beforeEach(() => jest.useFakeTimers({ now }));
  afterEach(() => jest.useRealTimers());

  it('is still valid at exactly 300 s', () => {
    expect(isLocationExpired(secondsAgo(300))).toBe(false);
  });

  it('expires at 301 s', () => {
    expect(isLocationExpired(secondsAgo(301))).toBe(true);
  });

  it('treats a missing or broken time as expired', () => {
    expect(isLocationExpired(undefined)).toBe(true);
    expect(isLocationExpired('not-a-date')).toBe(true);
  });
});
