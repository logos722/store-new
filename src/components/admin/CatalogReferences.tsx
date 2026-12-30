'use client';

import { useEffect, useRef, useState } from 'react';
import { AdminApiError } from '@/shared/api/adminSession';
import {
  CatalogReferenceData,
  ReferenceKind,
  categoryPath,
  loadAdminReferences,
  mutateAdminReference,
  referenceErrorMessage,
} from '@/shared/api/adminReferences';
import { useAdminSession } from './AdminSessionProvider';
import { CategoryForm } from './CategoryForm';
import { DefinitionForm } from './DefinitionForm';
import styles from './CatalogReferences.module.scss';

type Selection = { kind: ReferenceKind; id: string | null };

export function CatalogReferences() {
  const { session, rejectAccess } = useAdminSession();
  const [data, setData] = useState<CatalogReferenceData | null>(null);
  const [selection, setSelection] = useState<Selection>({
    kind: 'categories',
    id: null,
  });
  const [busy, setBusy] = useState(true);
  const [needsReload, setNeedsReload] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [generation, setGeneration] = useState(0);
  const request = useRef<AbortController | null>(null);

  function report(error: unknown) {
    if (error instanceof AdminApiError && [401, 403].includes(error.status)) {
      rejectAccess(error);
      return;
    }
    setError(referenceErrorMessage(error));
    setNeedsReload(true);
  }

  async function reload() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const next = await loadAdminReferences(controller.signal);
      if (controller.signal.aborted) return;
      setData(next);
      setNeedsReload(false);
      setGeneration(value => value + 1);
      setSelection(current => ({ ...current, id: null }));
    } catch (error) {
      if (!controller.signal.aborted) report(error);
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    void reload();
    return () => {
      request.current?.abort();
      request.current = null;
    };
    // The session gate mounts this component only after authentication.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function mutate(body: Record<string, unknown>, remove = false) {
    if (!session || request.current || needsReload) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await mutateAdminReference(
        selection.kind,
        remove ? 'DELETE' : selection.id ? 'PATCH' : 'POST',
        selection.id,
        body,
        session.csrfToken,
        controller.signal,
      );
      const next = await loadAdminReferences(controller.signal);
      if (controller.signal.aborted) return;
      setData(next);
      setNeedsReload(false);
      setGeneration(value => value + 1);
      setSelection(current => ({ ...current, id: null }));
      setMessage(
        'Изменение сохранено. Справочники перечитаны. Обновление публичного каталога выполняется отдельно.',
      );
    } catch (error) {
      if (!controller.signal.aborted) report(error);
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  const category =
    data?.categories.find(item => item.id === selection.id) ?? null;
  const definition =
    data?.definitions.find(item => item.id === selection.id) ?? null;
  const selected = selection.kind === 'categories' ? category : definition;
  const paths =
    data?.categories.map(node => ({
      node,
      path: categoryPath(data.categories, node.id),
    })) ?? [];
  paths.sort((a, b) => {
    for (
      let index = 0;
      index < Math.min(a.path.length, b.path.length);
      index++
    ) {
      const left = a.path[index],
        right = b.path[index];
      if (left.id !== right.id)
        return (
          left.sortOrder - right.sortOrder || left.id.localeCompare(right.id)
        );
    }
    return a.path.length - b.path.length;
  });

  return (
    <section className={styles.catalog} aria-busy={busy}>
      <h1>Категории и характеристики</h1>
      <button type="button" disabled={busy} onClick={() => void reload()}>
        Перечитать справочники (сбросить форму)
      </button>
      {busy && <p role="status">Загружаем справочники…</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {needsReload && (
        <p>
          Сохранение заблокировано до перечитывания. Автоматический повтор
          операции не выполняется.
        </p>
      )}
      {data && (
        <fieldset disabled={busy || needsReload} className={styles.workspace}>
          <legend>Редактирование справочников</legend>
          <div className={styles.columns}>
            <nav className={styles.list} aria-label="Справочники">
              <h2>Дерево категорий</h2>
              <button
                type="button"
                onClick={() => setSelection({ kind: 'categories', id: null })}
              >
                Новая категория
              </button>
              {!paths.length && <p>Категорий пока нет.</p>}
              <ul>
                {paths.map(({ node, path }) => (
                  <li key={node.id}>
                    <button
                      type="button"
                      aria-pressed={
                        selection.kind === 'categories' &&
                        selection.id === node.id
                      }
                      onClick={() =>
                        setSelection({ kind: 'categories', id: node.id })
                      }
                    >
                      {path.map(item => item.name).join(' / ')}
                      {!node.active ? ' (неактивна)' : ''} · {node.sortOrder}
                    </button>
                  </li>
                ))}
              </ul>
              <h2>Определения характеристик</h2>
              <button
                type="button"
                onClick={() =>
                  setSelection({ kind: 'attribute-definitions', id: null })
                }
              >
                Новое определение
              </button>
              {!data.definitions.length && <p>Определений пока нет.</p>}
              <ul>
                {data.definitions.map(item => (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-pressed={
                        selection.kind === 'attribute-definitions' &&
                        selection.id === item.id
                      }
                      onClick={() =>
                        setSelection({
                          kind: 'attribute-definitions',
                          id: item.id,
                        })
                      }
                    >
                      {item.name} · {item.type}
                      {item.unit ? ` (${item.unit})` : ''}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
            {selection.kind === 'categories' ? (
              <CategoryForm
                key={`category-${selection.id}-${generation}`}
                category={category}
                categories={data.categories}
                onSave={body => void mutate(body)}
                onDelete={() =>
                  selected && void mutate({ revision: selected.revision }, true)
                }
              />
            ) : (
              <DefinitionForm
                key={`definition-${selection.id}-${generation}`}
                definition={definition}
                categories={data.categories}
                onSave={body => void mutate(body)}
                onDelete={() =>
                  selected && void mutate({ revision: selected.revision }, true)
                }
              />
            )}
          </div>
        </fieldset>
      )}
    </section>
  );
}
