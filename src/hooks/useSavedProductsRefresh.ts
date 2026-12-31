'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  refreshSavedProducts,
  SavedProductsScope,
  REFRESH_ERROR,
} from '@/shared/api/refreshSavedProducts';

export function useSavedProductsRefresh(
  scope: SavedProductsScope,
  enabled = true,
) {
  const [mounted, setMounted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      await refreshSavedProducts(scope);
    } catch {
      setError(REFRESH_ERROR);
    } finally {
      setRefreshing(false);
    }
  }, [scope]);

  useEffect(() => {
    setMounted(true);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [enabled, refresh]);

  return { mounted, refreshing, error, refresh };
}
