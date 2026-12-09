import { useCallback, useEffect, useRef, useState } from 'react';
import type { LootAward } from '@flocksync/shared-types';
import { fetchLootAwards } from '../../lib/apiLootLocks';

export const useLootAwards = (token: string, sessionId: string) => {
  const [awards, setAwards] = useState<LootAward[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const requestId = ++generation.current;
    setLoading(true);
    try {
      const next = await fetchLootAwards(token, sessionId);
      if (requestId === generation.current) { setAwards(next); setError(null); }
    } catch (err) {
      if (requestId === generation.current) {
        setAwards([]);
        setError(err instanceof Error ? err.message : 'Could not load confirmed loot awards.');
      }
    } finally {
      if (requestId === generation.current) setLoading(false);
    }
  }, [sessionId, token]);
  useEffect(() => {
    setAwards([]);
    void refresh();
    return () => { generation.current++; };
  }, [refresh]);
  return { awards, error, loading, refresh };
};
