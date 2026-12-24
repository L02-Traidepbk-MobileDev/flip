import { useEffect, useState } from 'react';
import { api } from './api';

export function useFeed<T>(path: string, token: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const result = await api<T>(path, token);
        if (current) {
          setData(result);
          setError('');
        }
      } catch (error) {
        if (current) setError(error instanceof Error ? error.message : 'Không tải được dữ liệu.');
      } finally {
        pending = false;
      }
    }

    void load();
    const timer = setInterval(load, 3000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [path, token, revision]);

  return { data, error, refresh: () => setRevision((value) => value + 1) };
}
