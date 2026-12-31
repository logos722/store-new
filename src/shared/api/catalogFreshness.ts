export const CATALOG_REFRESH_INTERVAL = 25_000;
export const catalogQueryOptions = {
  staleTime: 0,
  refetchInterval: CATALOG_REFRESH_INTERVAL,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: 'always' as const,
  refetchOnReconnect: 'always' as const,
  retry: 1,
};

export const CATALOG_CHANGED_EVENT = 'store-new:catalog-changed';
const storageKey = 'catalog-refresh';

/** A signal only: mutation component versions must never seed public query keys. */
export function notifyCatalogChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(CATALOG_CHANGED_EVENT));
  try {
    window.localStorage.setItem(storageKey, crypto.randomUUID());
  } catch {
    // Polling and focus/reconnect still refresh tabs with unavailable storage.
  }
}

export function subscribeCatalogChanges(refresh: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey) refresh();
  };
  window.addEventListener(CATALOG_CHANGED_EVENT, refresh);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CATALOG_CHANGED_EVENT, refresh);
    window.removeEventListener('storage', onStorage);
  };
}
