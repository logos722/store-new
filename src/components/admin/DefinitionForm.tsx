'use client';

import { useState } from 'react';
import {
  AdminCategory,
  AttributeDefinition,
  categoryPath,
} from '@/shared/api/adminReferences';
import styles from './CatalogReferences.module.scss';

export function DefinitionForm({
  definition,
  categories,
  onSave,
  onDelete,
}: {
  definition: AttributeDefinition | null;
  categories: AdminCategory[];
  onSave: (body: Record<string, unknown>) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(definition?.name ?? '');
  const [type, setType] = useState<AttributeDefinition['type']>(
    definition?.type ?? 'text',
  );
  const [unit, setUnit] = useState(definition?.unit ?? '');
  const [options, setOptions] = useState(definition?.options ?? []);
  const [categoryIds, setCategoryIds] = useState(definition?.categoryIds ?? []);
  const [filterable, setFilterable] = useState(definition?.filterable ?? false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  return (
    <section className={styles.editor}>
      <h2>
        {definition
          ? `Характеристика: ${definition.name}`
          : 'Новое определение'}
      </h2>
      <p>
        Используемые тип и единицу менять нельзя. Удаление вариантов enum и
        сужение области проверяются по существующим значениям товаров.
      </p>
      <form
        onSubmit={event => {
          event.preventDefault();
          if (
            type === 'enum' &&
            (!options.length ||
              new Set(options.map(option => option.id)).size !== options.length)
          ) {
            setError('Добавьте хотя бы один вариант с уникальным ID.');
            return;
          }
          setError('');
          onSave({
            name: name.trim(),
            type,
            unit: type === 'number' ? unit.trim() || null : null,
            options:
              type === 'enum'
                ? options.map(option => ({
                    id: option.id.trim(),
                    label: option.label.trim(),
                  }))
                : [],
            categoryIds,
            filterable,
            ...(definition ? { revision: definition.revision } : {}),
          });
        }}
      >
        <label>
          Название характеристики
          <input
            required
            maxLength={200}
            value={name}
            onChange={event => setName(event.target.value)}
          />
        </label>
        <label>
          Тип
          <select
            value={type}
            onChange={event =>
              setType(event.target.value as AttributeDefinition['type'])
            }
          >
            <option value="text">Текст</option>
            <option value="number">Число с единицей</option>
            <option value="enum">Список вариантов</option>
            <option value="bool">Да / Нет</option>
          </select>
        </label>
        {type === 'number' && (
          <label>
            Единица измерения
            <input
              maxLength={30}
              value={unit}
              onChange={event => setUnit(event.target.value)}
            />
          </label>
        )}
        {type === 'enum' && (
          <fieldset>
            <legend>Варианты (стабильный ID и подпись)</legend>
            {options.map((option, index) => (
              <div key={index} className={styles.option}>
                <label>
                  ID варианта {index + 1}
                  <input
                    required
                    maxLength={200}
                    pattern={'[A-Za-z0-9\\-]+'}
                    value={option.id}
                    onChange={event =>
                      setOptions(
                        options.map((item, position) =>
                          position === index
                            ? { ...item, id: event.target.value }
                            : item,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Подпись варианта {index + 1}
                  <input
                    required
                    maxLength={200}
                    value={option.label}
                    onChange={event =>
                      setOptions(
                        options.map((item, position) =>
                          position === index
                            ? { ...item, label: event.target.value }
                            : item,
                        ),
                      )
                    }
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setOptions(
                      options.filter((_, position) => position !== index),
                    )
                  }
                >
                  Убрать вариант {index + 1}
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={options.length >= 100}
              onClick={() => setOptions([...options, { id: '', label: '' }])}
            >
              Добавить вариант
            </button>
          </fieldset>
        )}
        <fieldset>
          <legend>Область применения</legend>
          <p>
            Без выбранных категорий — весь каталог. Выбранные категории включают
            всех потомков (максимум 100).
          </p>
          {categories.map(node => (
            <label key={node.id} className={styles.check}>
              <input
                type="checkbox"
                checked={categoryIds.includes(node.id)}
                disabled={
                  !categoryIds.includes(node.id) && categoryIds.length >= 100
                }
                onChange={event =>
                  setCategoryIds(
                    event.target.checked
                      ? [...categoryIds, node.id]
                      : categoryIds.filter(id => id !== node.id),
                  )
                }
              />
              {categoryPath(categories, node.id)
                .map(item => item.name)
                .join(' / ')}
            </label>
          ))}
        </fieldset>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={filterable}
            onChange={event => setFilterable(event.target.checked)}
          />
          Доступна в фильтрах
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit">
          {definition ? 'Сохранить определение' : 'Создать определение'}
        </button>
      </form>
      {definition && (
        <div className={styles.danger}>
          {confirmDelete ? (
            <>
              <p>
                Удалить определение «{definition.name}»? Используемое
                определение сервер удалить не разрешит.
              </p>
              <button type="button" onClick={onDelete}>
                Подтвердить удаление определения
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)}>
                Отмена удаления
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)}>
              Удалить определение
            </button>
          )}
        </div>
      )}
    </section>
  );
}
