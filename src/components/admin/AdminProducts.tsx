'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminSession } from './AdminSessionProvider';
import { AdminApiError } from '@/shared/api/adminSession';
import {
  loadAdminProducts,
  loadAdminProduct,
  productEditorError,
  type ProductFilters,
  type AdminProductSummary,
} from '@/shared/api/adminProducts';
import {
  loadAdminReferences,
  categoryPath,
  type AdminCategory,
} from '@/shared/api/adminReferences';
import styles from './ProductEditor.module.scss';

const emptyFilters: ProductFilters = {
  q: '',
  categoryId: '',
  publication: '',
  erp: '',
};
export default function AdminProducts() {
  const { rejectAccess } = useAdminSession();
  const [input, setInput] = useState(emptyFilters);
  const [query, setQuery] = useState({ filters: emptyFilters, page: 1 });
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [result, setResult] = useState<{
    items: (AdminProductSummary & { categoryId: string | null })[];
    total: number;
    totalPages: number;
  } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError('');
    void (async () => {
      try {
        const [references, page] = await Promise.all([
          loadAdminReferences(controller.signal),
          loadAdminProducts(query.filters, query.page, controller.signal),
        ]);
        // v1 summaries omit categoryId. Read the bounded page's drafts instead of guessing from ERP groupId.
        const items = await Promise.all(
          page.items.map(async item => {
            const detail = await loadAdminProduct(item.id, controller.signal);
            return { ...item, categoryId: detail.draft.categoryId };
          }),
        );
        if (controller.signal.aborted) return;
        setCategories(references.categories);
        setResult({ ...page, items });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof AdminApiError && [401, 403].includes(error.status))
          rejectAccess(error);
        else setError(productEditorError(error));
      }
    })();
    return () => controller.abort();
  }, [query, rejectAccess]);
  return (
    <section className={styles.editor}>
      <h1>Товары</h1>
      <form
        className={styles.filters}
        onSubmit={event => {
          event.preventDefault();
          setQuery({ filters: { ...input, q: input.q.trim() }, page: 1 });
        }}
      >
        <label>
          Название, ID или артикул
          <input
            maxLength={200}
            value={input.q}
            onChange={event => setInput({ ...input, q: event.target.value })}
          />
        </label>
        <label>
          Категория
          <select
            value={input.categoryId}
            onChange={event =>
              setInput({ ...input, categoryId: event.target.value })
            }
          >
            <option value="">Все категории</option>
            {categories.map(node => (
              <option key={node.id} value={node.id}>
                {categoryPath(categories, node.id)
                  .map(item => item.name)
                  .join(' / ')}
              </option>
            ))}
          </select>
        </label>
        <label>
          Публикация
          <select
            value={input.publication}
            onChange={event =>
              setInput({ ...input, publication: event.target.value })
            }
          >
            <option value="">Все статусы</option>
            <option value="draft">Только draft</option>
            <option value="published">Опубликованные</option>
          </select>
        </label>
        <label>
          Данные 1С
          <select
            value={input.erp}
            onChange={event => setInput({ ...input, erp: event.target.value })}
          >
            <option value="">Все товары</option>
            <option value="present">Есть в 1С</option>
            <option value="missing">Отсутствуют в 1С</option>
          </select>
        </label>
        <button>Найти</button>
      </form>
      {error && (
        <>
          <p role="alert">{error}</p>
          <button type="button" onClick={() => setQuery({ ...query })}>
            Повторить загрузку
          </button>
        </>
      )}
      {!result && !error && <p role="status">Загружаем товары…</p>}
      {result && (
        <>
          <p role="status">
            Найдено: {result.total}. Страница {query.page} из{' '}
            {Math.max(1, result.totalPages)}.
          </p>
          {result.items.length === 0 && <p>Товаров нет.</p>}
          <ul className={styles.products}>
            {result.items.map(item => (
              <li key={item.id}>
                <Link href={`/admin/products/${encodeURIComponent(item.id)}`}>
                  {item.name || 'Без названия'}
                </Link>
                <p>
                  ID: {item.id} · Артикул: {item.article || '—'}
                </p>
                <p>
                  Категория:{' '}
                  {item.categoryId
                    ? categoryPath(categories, item.categoryId)
                        .map(node => node.name)
                        .join(' / ')
                    : 'Не выбрана'}
                </p>
                <p>
                  {item.publication === 'published' ? 'Опубликован' : 'Draft'}
                  {item.hasUnpublishedChanges
                    ? ' · Есть неопубликованные изменения'
                    : ''}
                  {item.erpPresence === 'missing'
                    ? ' · Отсутствует в 1С'
                    : ' · Есть в 1С'}
                </p>
              </li>
            ))}
          </ul>
          <nav className={styles.buttons} aria-label="Страницы товаров">
            <button
              type="button"
              disabled={query.page <= 1}
              onClick={() => setQuery({ ...query, page: query.page - 1 })}
            >
              Назад
            </button>
            <button
              type="button"
              disabled={query.page >= result.totalPages}
              onClick={() => setQuery({ ...query, page: query.page + 1 })}
            >
              Далее
            </button>
          </nav>
        </>
      )}
    </section>
  );
}
