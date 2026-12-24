/**
 * Lấy vị trí để check-in (UC-02, UC-03): quyền vị trí, GPS lỗi, độ chính xác.
 * Test case QA: TC-006, TC-010, TC-013.
 */
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

import * as Location from 'expo-location';
import { captureVerifiedLocation } from '../src/screens/check-in/useDeviceLocation';

const permission = Location.requestForegroundPermissionsAsync as jest.Mock;
const position = Location.getCurrentPositionAsync as jest.Mock;

const fix = (accuracy: number | null) => ({
  coords: { latitude: 10, longitude: 106, accuracy },
  timestamp: Date.parse('2026-12-01T10:00:00Z'),
});

beforeEach(() => {
  permission.mockReset();
  position.mockReset();
});

describe('captureVerifiedLocation', () => {
  it('từ chối quyền vị trí thì không lấy GPS', async () => {
    permission.mockResolvedValue({ granted: false });
    const result = await captureVerifiedLocation();
    expect(result).toMatchObject({ ok: false, reason: 'denied' });
    expect(position).not.toHaveBeenCalled();
  });

  it('độ chính xác 50 m được nhận, kèm thời điểm lấy GPS', async () => {
    permission.mockResolvedValue({ granted: true });
    position.mockResolvedValue(fix(50));
    const result = await captureVerifiedLocation();
    expect(result).toEqual({
      ok: true,
      snapshot: { latitude: 10, longitude: 106, accuracy: 50, capturedAt: '2026-12-01T10:00:00.000Z' },
    });
    expect(position).toHaveBeenCalledWith({ accuracy: Location.Accuracy.High });
  });

  it('độ chính xác 51 m hoặc không có giá trị bị coi là chưa đủ chính xác', async () => {
    permission.mockResolvedValue({ granted: true });
    position.mockResolvedValue(fix(51));
    const inaccurate = await captureVerifiedLocation();
    expect(inaccurate).toMatchObject({ ok: false, reason: 'inaccurate' });
    expect(inaccurate.ok === false && inaccurate.message).toContain('±51 m');

    position.mockResolvedValue(fix(null));
    expect(await captureVerifiedLocation()).toMatchObject({ ok: false, reason: 'inaccurate', snapshot: { accuracy: 999 } });
  });

  it('GPS tắt hoặc hết thời gian chờ báo không lấy được vị trí', async () => {
    permission.mockResolvedValue({ granted: true });
    position.mockRejectedValue(new Error('Location request timed out'));
    expect(await captureVerifiedLocation()).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('quyền bị thu hồi giữa chừng được nhận diện là từ chối quyền', async () => {
    permission.mockResolvedValue({ granted: true });
    position.mockRejectedValue(Object.assign(new Error('unauthorized'), { code: 'E_LOCATION_UNAUTHORIZED' }));
    expect(await captureVerifiedLocation()).toMatchObject({ ok: false, reason: 'denied' });
  });
});
