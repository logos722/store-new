'use client';

import { useState } from 'react';
import { AdminCategory, categoryPath } from '@/shared/api/adminReferences';
import styles from './CatalogReferences.module.scss';

export function CategoryForm({
  category,
  categories,
  onSave,
  onDelete,
}: {
  category: AdminCategory | null;
  categories: AdminCategory[];
  onSave: (body: Record<string, unknown>) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const [slug, setSlug] = useState(category?.slug ?? '');
  const [parentId, setParentId] = useState(category?.parentId ?? '');
  const [sortOrder, setSortOrder] = useState(category?.sortOrder ?? 0);
  const [active, setActive] = useState(category?.active ?? true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const descendants = new Set(
    categories
      .filter(
        node =>
          category &&
          categoryPath(categories, node.id).some(
            ancestor => ancestor.id === category.id,
          ),
      )
      .map(node => node.id),
  );
  const path = parentId
    ? categoryPath(categories, parentId).map(node => node.name)
    : [];

  return (
    <section className={styles.editor}>
      <h2>{category ? `Категория: ${category.name}` : 'Новая категория'}</h2>
      <p>
        Товар выбирает одну конечную подкатегорию. Родители определяются
        автоматически. Перенос категории сохраняет её ID и связи товаров.
      </p>
      <form
        onSubmit={event => {
          event.preventDefault();
          onSave({
            name: name.trim(),
            slug: slug.trim(),
            parentId: parentId || null,
            sortOrder,
            active,
            ...(category ? { revision: category.revision } : {}),
          });
        }}
      >
        <label>
          Название категории
          <input
            required
            maxLength={200}
            value={name}
            onChange={event => setName(event.target.value)}
          />
        </label>
        <label>
          Slug
          <input
            required
            maxLength={100}
            pattern={'[A-Za-z0-9\\-]+'}
            value={slug}
            onChange={event => setSlug(event.target.value)}
          />
        </label>
        <p>
          Латинские буквы, цифры и дефис. При смене slug прежний остаётся
          ссылкой на эту категорию.
        </p>
        <label>
          Родитель
          <select
            value={parentId}
            onChange={event => setParentId(event.target.value)}
          >
            <option value="">Корень каталога</option>
            {categories.map(node => (
              <option
                key={node.id}
                value={node.id}
                disabled={descendants.has(node.id)}
              >
                {categoryPath(categories, node.id)
                  .map(item => item.name)
                  .join(' / ')}
                {!node.active ? ' (неактивна)' : ''}
              </option>
            ))}
          </select>
        </label>
        <p>
          Путь: {[...path, name || 'Новая категория'].join(' / ')}. Собственная
          ветка недоступна для выбора родителя: циклы запрещены.
        </p>
        <label>
          Порядок сортировки
          <input
            required
            type="number"
            min={0}
            max={1000000}
            step={1}
            value={sortOrder}
            onChange={event => setSortOrder(event.target.valueAsNumber)}
          />
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={active}
            onChange={event => setActive(event.target.checked)}
          />
          Активна
        </label>
        <p>
          Деактивация ветки с опубликованными товарами запрещена. Сначала
          перенесите товары в редакторе товаров.
        </p>
        {category && (
          <p>
            Старые slug: {category.aliases.join(', ') || 'нет'}. ERP mapping:{' '}
            {category.legacyGroupIds.join(', ') || 'нет'}. ID: {category.id}
          </p>
        )}
        <button type="submit">
          {category ? 'Сохранить категорию' : 'Создать категорию'}
        </button>
      </form>
      {category && (
        <div className={styles.danger}>
          <p>
            Удалить можно только пустой узел без детей, товаров, определений и
            старых ссылок. При отказе перенесите связи или деактивируйте узел.
          </p>
          {confirmDelete ? (
            <>
              <p>Удалить категорию «{category.name}»?</p>
              <button type="button" onClick={onDelete}>
                Подтвердить удаление категории
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)}>
                Отмена удаления
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)}>
              Удалить категорию
            </button>
          )}
        </div>
      )}
    </section>
  );
}
