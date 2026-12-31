'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useAdminSession } from './AdminSessionProvider';
import ProductAttributes from './ProductAttributes';
import ProductPresentation from '@/shared/components/productCard/ProductPresentation';
import { AdminApiError } from '@/shared/api/adminSession';
import {
  loadAdminReferences,
  categoryPath,
  type CatalogReferenceData,
} from '@/shared/api/adminReferences';
import {
  loadAdminProduct,
  loadProductPreview,
  saveAdminProduct,
  publishAdminProduct,
  uploadProductImage,
  productEditorError,
  type AdminProduct,
  type ProductDraft,
} from '@/shared/api/adminProducts';
import type { Product } from '@/types/product';
import styles from './ProductEditor.module.scss';

export default function ProductEditor({ id }: { id: string }) {
  const { session, rejectAccess } = useAdminSession();
  const [product, setProduct] = useState<AdminProduct | null>(null);
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [references, setReferences] = useState<CatalogReferenceData | null>(
    null,
  );
  const [remote, setRemote] = useState<AdminProduct | null>(null);
  const [preview, setPreview] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const active = useRef<AbortController | null>(null);
  const dirty =
    !!draft &&
    !!product &&
    JSON.stringify(draft) !== JSON.stringify(product.draft);
  const accessError = useCallback(
    (error: unknown) => {
      if (error instanceof AdminApiError && [401, 403].includes(error.status))
        rejectAccess(error);
      else setError(productEditorError(error));
    },
    [rejectAccess],
  );

  const load = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError('');
    try {
      const [next, registry] = await Promise.all([
        loadAdminProduct(id, controller.signal),
        loadAdminReferences(controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setProduct(next);
      setDraft(next.draft);
      setReferences(registry);
      setRemote(null);
      setBlocked(false);
      setPreview(null);
    } catch (error) {
      if (!controller.signal.aborted) accessError(error);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }, [id, accessError]);
  useEffect(() => {
    void load();
    return () => active.current?.abort();
  }, [load]);
  useEffect(() => {
    if (!dirty && !blocked) return;
    const preventLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const confirmNavigation = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link =
        event.target instanceof Element
          ? event.target.closest('a[href]')
          : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target === '_blank' ||
        link.hasAttribute('download')
      )
        return;
      if (!window.confirm('Покинуть редактор и потерять локальную форму?')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', preventLeave);
    document.addEventListener('click', confirmNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', preventLeave);
      document.removeEventListener('click', confirmNavigation, true);
    };
  }, [dirty, blocked]);

  async function compare(signal: AbortSignal) {
    const [next, registry] = await Promise.all([
      loadAdminProduct(id, signal),
      loadAdminReferences(signal),
    ]);
    if (signal.aborted) return;
    setRemote(next);
    setReferences(registry);
    setPreview(null);
  }
  async function operate(
    kind: 'save' | 'publish' | 'preview' | 'compare' | 'upload',
    file?: File,
  ) {
    if ((active.current && busy) || !product || !draft || !session) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (kind === 'compare') await compare(controller.signal);
      else if (kind === 'preview') {
        const next = await loadProductPreview(
          id,
          product.revision,
          controller.signal,
        );
        if (!controller.signal.aborted) setPreview(next);
      } else if (kind === 'upload' && file) {
        const image = await uploadProductImage(
          id,
          file,
          session.csrfToken,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setDraft({ ...draft, gallery: [...draft.gallery, image] });
          setPreview(null);
          setMessage(
            'Фото загружено. Сохраните draft, чтобы привязать его к карточке.',
          );
        }
      } else {
        const result =
          kind === 'save'
            ? {
                product: await saveAdminProduct(
                  id,
                  product.revision,
                  draft,
                  session.csrfToken,
                  controller.signal,
                ),
                invalidation: null,
              }
            : await publishAdminProduct(
                id,
                product.revision,
                session.csrfToken,
                controller.signal,
              );
        if (controller.signal.aborted) return;
        setProduct(result.product);
        setDraft(result.product.draft);
        setPreview(null);
        setRemote(null);
        setBlocked(false);
        setMessage(
          kind === 'save'
            ? 'Draft сохранён. Витрина не изменена.'
            : result.invalidation === 'pending'
              ? 'Публикация сохранена. Обновление кэша витрины ещё ожидается.'
              : 'Товар опубликован.',
        );
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      accessError(error);
      if (error instanceof AdminApiError && [401, 403].includes(error.status))
        return;
      if (
        kind === 'save' ||
        kind === 'publish' ||
        (error instanceof AdminApiError && error.status === 409)
      ) {
        setBlocked(true);
        setPreview(null);
        try {
          await compare(controller.signal);
        } catch (readError) {
          if (!controller.signal.aborted) accessError(readError);
        }
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function update(next: ProductDraft) {
    setDraft(next);
    setPreview(null);
    setMessage('');
  }
  const canPublish =
    !!draft?.name.trim() &&
    !!references?.categories.some(
      node =>
        node.id === draft.categoryId &&
        categoryPath(references.categories, node.id).every(
          parent => parent.active,
        ) &&
        !references.categories.some(child => child.parentId === node.id),
    );
  function movePhoto(index: number, destination: number) {
    if (!draft) return;
    const gallery = [...draft.gallery];
    const [photo] = gallery.splice(index, 1);
    gallery.splice(destination, 0, photo);
    update({ ...draft, gallery });
  }

  return (
    <section className={styles.editor}>
      <Link href="/admin/products">К списку товаров</Link>
      <h1>Редактор товара</h1>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {busy && <p role="status">Выполняем запрос…</p>}
      {!product && !busy && (
        <button type="button" onClick={() => void load()}>
          Повторить загрузку
        </button>
      )}
      {product && draft && references && (
        <>
          <p>
            ID: {product.id} · Slug: {product.slug} · Revision:{' '}
            {product.revision}
          </p>
          <p>
            {product.publication === 'published'
              ? 'Опубликован'
              : 'Только draft'}
            {product.hasUnpublishedChanges
              ? ' · Есть неопубликованные изменения'
              : ''}
            {dirty ? ' · Есть локальные изменения' : ''}
          </p>
          {product.erp.presence === 'missing' && (
            <p className={styles.warning}>
              Товар отсутствует в текущей выгрузке 1С. После публикации он
              останется недоступным для покупки.
            </p>
          )}
          {blocked && (
            <section className={styles.warning} aria-label="Сравнение версий">
              <h2>Сначала сравните версии</h2>
              <p>
                Локальная форма сохранена. Автоматического объединения нет.
                Использование новой revision разрешает следующему сохранению
                заменить серверный draft вашей формой.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void operate('compare')}
              >
                Перечитать серверную версию
              </button>
              {remote && (
                <>
                  <p>
                    Серверная revision: {remote.revision} · {remote.updatedAt} ·{' '}
                    {remote.updatedBy}
                  </p>
                  <div className={styles.comparison}>
                    <div>
                      <h3>Локальная форма</h3>
                      <pre>{JSON.stringify(draft, null, 2)}</pre>
                    </div>
                    <div>
                      <h3>Серверный draft</h3>
                      <pre>{JSON.stringify(remote.draft, null, 2)}</pre>
                      <h3>Опубликовано</h3>
                      <pre>
                        {JSON.stringify(
                          remote.published?.content || null,
                          null,
                          2,
                        )}
                      </pre>
                    </div>
                  </div>
                  <div className={styles.buttons}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          !window.confirm(
                            'Заменить локальную форму серверным draft?',
                          )
                        )
                          return;
                        setProduct(remote);
                        setDraft(remote.draft);
                        setRemote(null);
                        setBlocked(false);
                        setError('');
                      }}
                    >
                      Загрузить серверный draft
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          !window.confirm(
                            'Продолжить с локальной формой и новой revision? Следующее сохранение заменит серверный draft.',
                          )
                        )
                          return;
                        setProduct(remote);
                        setRemote(null);
                        setBlocked(false);
                        setError('');
                      }}
                    >
                      Оставить локальную форму с новой revision
                    </button>
                  </div>
                </>
              )}
            </section>
          )}
          <form
            className={styles.form}
            onSubmit={event => {
              event.preventDefault();
              if (!busy && !blocked) void operate('save');
            }}
          >
            <fieldset disabled={busy}>
              <legend>Редакторский draft</legend>
              <label>
                Название
                <input
                  maxLength={300}
                  value={draft.name}
                  onChange={event =>
                    update({ ...draft, name: event.target.value })
                  }
                />
              </label>
              <label>
                Описание (простой текст)
                <textarea
                  maxLength={20000}
                  value={draft.description}
                  onChange={event =>
                    update({ ...draft, description: event.target.value })
                  }
                />
              </label>
              <label>
                Категория
                <select
                  value={draft.categoryId || ''}
                  onChange={event =>
                    update({ ...draft, categoryId: event.target.value || null })
                  }
                >
                  <option value="">Не выбрана</option>
                  {references.categories.map(node => (
                    <option
                      key={node.id}
                      value={node.id}
                      disabled={references.categories.some(
                        child => child.parentId === node.id,
                      )}
                    >
                      {categoryPath(references.categories, node.id)
                        .map(
                          item =>
                            `${item.name}${item.active ? '' : ' (неактивна)'}`,
                        )
                        .join(' / ')}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Для публикации нужны название и активная конечная категория.
                Остальное необязательно.
              </p>
              <ProductAttributes
                attributes={draft.attributes}
                categoryId={draft.categoryId}
                references={references}
                onChange={attributes => update({ ...draft, attributes })}
              />
              <section>
                <h2>Галерея</h2>
                <p>
                  Первое фото — главное. Удаление из draft не меняет
                  опубликованную галерею до публикации.
                </p>
                <ol className={styles.gallery}>
                  {draft.gallery.map((photo, index) => (
                    <li key={photo.assetId}>
                      <Image
                        unoptimized
                        src={`/api/admin/media/${encodeURIComponent(photo.assetId)}/preview`}
                        alt={photo.alt || `Фото ${index + 1}`}
                        width={140}
                        height={140}
                      />
                      <span>
                        {index === 0 ? 'Главное фото' : `Фото ${index + 1}`}
                      </span>
                      <label>
                        Описание фото {index + 1}
                        <input
                          maxLength={300}
                          value={photo.alt}
                          onChange={event =>
                            update({
                              ...draft,
                              gallery: draft.gallery.map((item, position) =>
                                position === index
                                  ? { ...item, alt: event.target.value }
                                  : item,
                              ),
                            })
                          }
                        />
                      </label>
                      <div className={styles.buttons}>
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => movePhoto(index, 0)}
                        >
                          Сделать главным фото {index + 1}
                        </button>
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => movePhoto(index, index - 1)}
                        >
                          Выше фото {index + 1}
                        </button>
                        <button
                          type="button"
                          disabled={index === draft.gallery.length - 1}
                          onClick={() => movePhoto(index, index + 1)}
                        >
                          Ниже фото {index + 1}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            update({
                              ...draft,
                              gallery: draft.gallery.filter(
                                (_, position) => position !== index,
                              ),
                            })
                          }
                        >
                          Удалить фото {index + 1}
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
                <label>
                  Загрузить фото (JPEG, PNG, WebP до 10 МиБ)
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={draft.gallery.length >= 20 || blocked}
                    onChange={event => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void operate('upload', file);
                    }}
                  />
                </label>
              </section>
            </fieldset>
            <div className={styles.buttons}>
              <button type="submit" disabled={busy || blocked}>
                Сохранить draft
              </button>
              <button
                type="button"
                disabled={busy || blocked || dirty || !canPublish}
                onClick={() => {
                  if (
                    window.confirm('Опубликовать сохранённый draft на витрине?')
                  )
                    void operate('publish');
                }}
              >
                Опубликовать
              </button>
              <button
                type="button"
                disabled={busy || blocked || dirty}
                onClick={() => void operate('preview')}
              >
                Preview сохранённого draft
              </button>
            </div>
            {dirty && <p>Сохраните draft перед preview или публикацией.</p>}
          </form>
          <section aria-label="Данные 1С">
            <h2>Данные 1С — только чтение</h2>
            <dl className={styles.erp}>
              {Object.entries(product.erp).map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value === null ? '—' : String(value)}</dd>
                </div>
              ))}
            </dl>
          </section>
          {preview && (
            <section aria-label="Preview draft">
              <h2>Preview draft · revision {product.revision}</h2>
              <p>Защищённый просмотр сохранённого draft. Покупка отключена.</p>
              <ProductPresentation
                key={product.revision}
                product={preview}
                preview
              />
            </section>
          )}
        </>
      )}
    </section>
  );
}
