'use client';

import {
  CATALOG_REFRESH_INTERVAL,
  subscribeCatalogChanges,
} from '@/shared/api/catalogFreshness';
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
    const refreshVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine)
        void refresh();
    };
    const timer = window.setInterval(refreshVisible, CATALOG_REFRESH_INTERVAL);
    window.addEventListener('focus', refreshVisible);
    window.addEventListener('online', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    const unsubscribe = subscribeCatalogChanges(refreshVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshVisible);
      window.removeEventListener('online', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
      unsubscribe();
    };
  }, [enabled, refresh]);

  return { mounted, refreshing, error, refresh };
}
