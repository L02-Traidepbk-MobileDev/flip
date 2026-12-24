import { ApiError, formatPhoneE164, resolveApiUrl } from '../src/services/api';

describe('formatPhoneE164', () => {
  it.each([
    ['0912345678', '+84912345678'],
    ['84912345678', '+84912345678'],
    ['091 234 5678', '+84912345678'],
  ])('%p -> %p', (input, expected) => {
    expect(formatPhoneE164(input)).toBe(expected);
  });
});

describe('resolveApiUrl', () => {
  it('keeps absolute URLs', () => {
    expect(resolveApiUrl('https://example.com/a.jpg')).toBe('https://example.com/a.jpg');
  });

  it('prefixes paths with the backend address', () => {
    expect(resolveApiUrl('api/v1/venues')).toMatch(/^https?:\/\/[^/]+\/api\/v1\/venues$/);
  });
});

describe('ApiError', () => {
  it('reports which fields are invalid', () => {
    const error = new ApiError('bad', 422, 'VALIDATION_ERROR', undefined, [{ field: 'phone', issue: 'sai' }]);
    expect(error.hasFieldError('phone')).toBe(true);
    expect(error.hasFieldError('caption')).toBe(false);
  });
});
