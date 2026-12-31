'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  CatalogFreshness,
  loadCatalogFreshness,
} from '@/shared/api/adminFreshness';
import { AdminApiError } from '@/shared/api/adminSession';
import { useAdminSession } from './AdminSessionProvider';
import { subscribeCatalogChanges } from '@/shared/api/catalogFreshness';

export function CatalogFreshnessStatus() {
  const { rejectAccess } = useAdminSession();
  const [status, setStatus] = useState<CatalogFreshness | null>(null);
  const [error, setError] = useState(false);
  const refresh = useCallback(
    async (signal: AbortSignal) => {
      try {
        const data = await loadCatalogFreshness(signal);
        if (!signal.aborted) {
          setStatus(data);
          setError(false);
        }
      } catch (error) {
        if (!signal.aborted) {
          if (
            error instanceof AdminApiError &&
            [401, 403].includes(error.status)
          )
            rejectAccess(error);
          else setError(true);
        }
      }
    },
    [rejectAccess],
  );
  useEffect(() => {
    const controller = new AbortController();
    const update = () => {
      if (document.visibilityState === 'visible' && navigator.onLine)
        void refresh(controller.signal);
    };
    update();
    const timer = window.setInterval(update, 5_000);
    window.addEventListener('focus', update);
    window.addEventListener('online', update);
    const unsubscribe = subscribeCatalogChanges(update);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      unsubscribe();
      window.removeEventListener('focus', update);
      window.removeEventListener('online', update);
    };
  }, [refresh]);
  return (
    <section aria-label="Обновление каталога">
      <h2>Обновление каталога</h2>
      {error ? (
        <p role="alert">
          Не удалось проверить обработку обновлений на сервере.
        </p>
      ) : !status ? (
        <p>Проверяем состояние…</p>
      ) : status.invalidation === 'pending' ? (
        <p role="status">
          Сервер обрабатывает обновления: ERP — {status.pending.erp},
          справочники — {status.pending.references}, публикации —{' '}
          {status.pending.publications}, импорты — {status.pending.imports}.
        </p>
      ) : (
        <p role="status">
          Сервер обработал обновления. Открытая витрина обновляется
          автоматически.
        </p>
      )}
      <p>
        Если обработка не завершается, проверьте worker и БД. Повторять
        применение импорта или публикацию не нужно.
      </p>
      <button onClick={() => void refresh(new AbortController().signal)}>
        Проверить состояние
      </button>
    </section>
  );
}
