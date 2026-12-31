'use client';
import Link from 'next/link';
import { CatalogFreshnessStatus } from './CatalogFreshnessStatus';
import { useEffect, useState } from 'react';
import {
  ImportJob,
  importErrorMessage,
  loadImports,
  loadUnpreparedCount,
} from '@/shared/api/adminImports';
import { AdminApiError } from '@/shared/api/adminSession';
import { useAdminSession } from './AdminSessionProvider';
import { importStateLabels, importTime } from './ImportHistory';
import styles from './Imports.module.scss';

export function AdminDashboard() {
  const { rejectAccess } = useAdminSession();
  const [data, setData] = useState<{
    latest: ImportJob | null;
    count: number;
  } | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError('');
    void Promise.all([
      loadImports(1, controller.signal),
      loadUnpreparedCount(controller.signal),
    ])
      .then(([imports, count]) => {
        if (!controller.signal.aborted)
          setData({ latest: imports.items[0] ?? null, count });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof AdminApiError && [401, 403].includes(error.status))
          rejectAccess(error);
        else setError(importErrorMessage(error));
      });
    return () => controller.abort();
  }, [reload, rejectAccess]);
  return (
    <section className={styles.workspace}>
      <h1>Панель управления</h1>
      <CatalogFreshnessStatus />
      <div className={styles.actions}>
        <Link href="/admin/products">Товары и редактор</Link>
        <Link href="/admin/imports">Импорт ERP и история</Link>
        <Link href="/admin/catalog">Категории и определения характеристик</Link>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p role="status">Загружаем сводку…</p>
      ) : (
        <div className={styles.panel}>
          <h2>Сводка</h2>
          <p>Неподготовленные товары (ещё не опубликованы): {data.count}</p>
          {data.latest ? (
            <>
              <Link
                href={`/admin/imports?job=${encodeURIComponent(data.latest.id)}`}
              >
                Последний импорт: {data.latest.id}
              </Link>
              <p>
                {importStateLabels[data.latest.state]} ·{' '}
                {importTime(data.latest.createdAt)} · Автор:{' '}
                {data.latest.createdBy}
              </p>
            </>
          ) : (
            <p>Импортов ещё нет.</p>
          )}
        </div>
      )}
      <button onClick={() => setReload(value => value + 1)}>
        Обновить сводку
      </button>
    </section>
  );
}
