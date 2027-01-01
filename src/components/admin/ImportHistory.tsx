'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AdminApiError } from '@/shared/api/adminSession';
import {
  ImportJob,
  ImportState,
  Page,
  importErrorMessage,
  loadImports,
} from '@/shared/api/adminImports';
import { useAdminSession } from './AdminSessionProvider';
import styles from './Imports.module.scss';

export const importStateLabels: Record<ImportState, string> = {
  uploaded: 'В очереди',
  validating: 'Проверка',
  ready: 'Отчёт готов',
  applying: 'Применяется',
  applied: 'Применён',
  failed: 'Ошибка',
  cancelled: 'Отменён',
};
export function importTime(value: string) {
  return new Date(value).toLocaleString('ru-RU');
}

export function importActorName(
  id: string,
  name: string | null | undefined,
  currentUser?: { id: string; name: string },
) {
  return (
    name ??
    (id === currentUser?.id
      ? currentUser.name
      : id === 'worker'
        ? 'Обработчик'
        : id)
  );
}

export function ImportHistory({ generation = 0 }: { generation?: number }) {
  const { session, rejectAccess } = useAdminSession();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<ImportJob> | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setData(null);
    setError('');
    void loadImports(page, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof AdminApiError && [401, 403].includes(error.status))
          rejectAccess(error);
        else setError(importErrorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, reload, generation, rejectAccess]);
  return (
    <section className={styles.panel} aria-label="История импорта">
      <h2>История импорта</h2>
      <button disabled={loading} onClick={() => setReload(value => value + 1)}>
        Обновить историю
      </button>
      {loading && <p role="status">Загружаем историю…</p>}
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          {data.items.length === 0 && <p>На этой странице заданий нет.</p>}
          <ul className={styles.list}>
            {data.items.map(job => (
              <li key={job.id}>
                <Link href={`/admin/imports?job=${encodeURIComponent(job.id)}`}>
                  {job.id}
                </Link>
                <p>
                  {importStateLabels[job.state]} · {importTime(job.createdAt)} ·
                  Автор:{' '}
                  {importActorName(
                    job.createdBy,
                    job.createdByName,
                    session?.user,
                  )}
                </p>
                <p>
                  Обновлено: {importTime(job.updatedAt)}
                  {job.result
                    ? ` · Применено: ${importTime(job.result.appliedAt)}`
                    : ''}
                </p>
              </li>
            ))}
          </ul>
          <nav className={styles.actions} aria-label="Страницы истории">
            <button
              disabled={loading || page === 1}
              onClick={() => setPage(value => value - 1)}
            >
              Назад
            </button>
            <span>
              Страница {page} из {Math.max(1, data.totalPages)} · Всего:{' '}
              {data.total}
            </span>
            <button
              disabled={loading || page >= data.totalPages}
              onClick={() => setPage(value => value + 1)}
            >
              Далее
            </button>
          </nav>
        </>
      )}
    </section>
  );
}
