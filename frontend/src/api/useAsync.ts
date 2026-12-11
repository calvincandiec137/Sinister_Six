import { useCallback, useState } from 'react';
import { ApiError, errorMessage } from './client';

/** Run a backend mutation with busy/error state. Success messages are only shown after the
 *  server confirms; failures never show a success toast. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);

  const run = useCallback(async <T,>(key: string, fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(key);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      setError(err instanceof Error ? err : new Error(errorMessage(err)));
      return undefined;
    } finally {
      setBusy(null);
    }
  }, []);

  return { busy, error, setError, run };
}
