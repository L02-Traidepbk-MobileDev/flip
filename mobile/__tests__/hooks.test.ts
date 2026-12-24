/**
 * Hook dùng chung: chặn bấm lặp khi đang gửi (TC-023) và tải lại dữ liệu định kỳ.
 */
import { act, renderHook, waitFor } from '@testing-library/react-native';

jest.mock('../src/services/api', () => ({ api: jest.fn() }));

import { api } from '../src/services/api';
import { useFeed } from '../src/services/useFeed';
import { useRequest } from '../src/services/useRequest';

describe('useRequest', () => {
  it('bấm liên tiếp khi đang gửi chỉ chạy một lần', async () => {
    let finish!: () => void;
    const action = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { result } = await renderHook(() => useRequest());

    let first!: Promise<void>;
    await act(async () => {
      first = result.current.run(action);
    });
    await act(() => result.current.run(action));
    expect(action).toHaveBeenCalledTimes(1);
    expect(result.current.busy).toBe(true);

    await act(async () => {
      finish();
      await first;
    });
    expect(result.current.busy).toBe(false);
  });

  it('lỗi được hiện thành thông báo và lần sau xóa thông báo cũ', async () => {
    const { result } = await renderHook(() => useRequest());
    await act(() => result.current.run(() => Promise.reject(new Error('Mất mạng'))));
    expect(result.current.error).toBe('Mất mạng');
    await act(() => result.current.run(() => Promise.reject('not an error')));
    expect(result.current.error).toBe('Có lỗi xảy ra.');
    await act(() => result.current.run(async () => {}));
    expect(result.current.error).toBe('');
  });
});

describe('useFeed', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('tải ngay, rồi tải lại mỗi 3 giây', async () => {
    (api as jest.Mock).mockResolvedValue({ n: 1 });
    const { result, unmount } = await renderHook(() => useFeed<{ n: number }>('/api/v1/matches', 'tok'));
    await waitFor(() => expect(result.current.data).toEqual({ n: 1 }));
    expect(api).toHaveBeenCalledWith('/api/v1/matches', 'tok');

    (api as jest.Mock).mockResolvedValue({ n: 2 });
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    await waitFor(() => expect(result.current.data).toEqual({ n: 2 }));
    unmount();
  });

  it('lỗi tải hiện thông báo nhưng giữ dữ liệu cũ', async () => {
    (api as jest.Mock).mockResolvedValueOnce({ n: 1 }).mockRejectedValue(new Error('Không tải được'));
    const { result, unmount } = await renderHook(() => useFeed<{ n: number }>('/x', 'tok'));
    await waitFor(() => expect(result.current.data).toEqual({ n: 1 }));
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    await waitFor(() => expect(result.current.error).toBe('Không tải được'));
    expect(result.current.data).toEqual({ n: 1 });
    unmount();
  });
});
