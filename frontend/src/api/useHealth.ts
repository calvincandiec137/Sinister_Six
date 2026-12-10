import { useCallback, useEffect, useState } from 'react';
import { api } from './client';
import type { Health } from '../types/api';

/* Real backend status (database + AI provider), shared by the shell, landing and security pages.
   One in-flight request is shared; consumers can refresh. Never contains secrets. */
let cached: Health | null = null;
let inflight: Promise<Health> | null = null;

function load(force = false): Promise<Health> {
  if (!force && inflight) return inflight;
  inflight = api.health().then((h) => { cached = h; return h; }).finally(() => { setTimeout(() => { inflight = null; }, 0); });
  return inflight;
}

export function useHealth() {
  const [health, setHealth] = useState<Health | null>(cached);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async (force = true) => {
    try {
      const h = await load(force);
      setHealth(h);
      setError(null);
    } catch (e) {
      setError(e as Error);
    }
  }, []);

  useEffect(() => {
    refresh(false);
  }, [refresh]);

  return { health, error, refresh };
}
