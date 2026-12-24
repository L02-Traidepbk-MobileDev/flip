import { useRef, useState } from 'react';

export function useRequest() {
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Có lỗi xảy ra.');
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  return { run, busy, error };
}
