'use client';

import {
  categoryPath,
  type CatalogReferenceData,
} from '@/shared/api/adminReferences';
import type { DraftAttribute } from '@/shared/api/adminProducts';

export default function ProductAttributes({
  attributes,
  categoryId,
  references,
  onChange,
}: {
  attributes: DraftAttribute[];
  categoryId: string | null;
  references: CatalogReferenceData;
  onChange: (value: DraftAttribute[]) => void;
}) {
  const ancestors = categoryId
    ? categoryPath(references.categories, categoryId).map(node => node.id)
    : [];
  const available = references.definitions.filter(
    definition =>
      !definition.categoryIds.length ||
      definition.categoryIds.some(id => ancestors.includes(id)),
  );
  return (
    <section>
      <h2>Характеристики</h2>
      <p>Необязательны. Пустую характеристику можно удалить.</p>
      {attributes.map((attribute, index) => {
        const definition = references.definitions.find(
          item => item.id === attribute.definitionId,
        );
        const label = definition?.name || attribute.definitionId;
        const change = (next: DraftAttribute) =>
          onChange(
            attributes.map((item, position) =>
              position === index ? next : item,
            ),
          );
        return (
          <fieldset key={attribute.definitionId}>
            <legend>
              {label}
              {definition?.unit ? ` (${definition.unit})` : ''}
            </legend>
            {(!available.some(item => item.id === attribute.definitionId) ||
              !definition ||
              definition.type !== attribute.type) && (
              <p role="alert">
                Характеристика не соответствует выбранной категории или
                справочнику. Исправьте значение или удалите её перед
                сохранением.
              </p>
            )}
            {attribute.type === 'bool' ? (
              <label>
                {label}
                <select
                  aria-label={label}
                  value={String(attribute.value)}
                  onChange={event =>
                    change({
                      ...attribute,
                      value: event.target.value === 'true',
                    })
                  }
                >
                  <option value="true">Да</option>
                  <option value="false">Нет</option>
                </select>
              </label>
            ) : attribute.type === 'enum' ? (
              <label>
                {label}
                <select
                  aria-label={label}
                  value={attribute.value}
                  onChange={event =>
                    change({ ...attribute, value: event.target.value })
                  }
                >
                  <option value="">Выберите значение</option>
                  {attribute.value &&
                    !definition?.options.some(
                      option => option.id === attribute.value,
                    ) && (
                      <option value={attribute.value}>
                        Недоступное значение: {attribute.value}
                      </option>
                    )}
                  {definition?.options.map(option => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : attribute.type === 'number' ? (
              <label>
                {label}
                <input
                  type="number"
                  step="any"
                  value={
                    Number.isFinite(attribute.value) ? attribute.value : ''
                  }
                  onChange={event =>
                    change({
                      ...attribute,
                      value:
                        event.target.value === ''
                          ? NaN
                          : Number(event.target.value),
                    })
                  }
                />
              </label>
            ) : (
              <label>
                {label}
                <input
                  maxLength={1000}
                  value={attribute.value}
                  onChange={event =>
                    change({ ...attribute, value: event.target.value })
                  }
                />
              </label>
            )}
            <button
              type="button"
              onClick={() =>
                onChange(attributes.filter((_, position) => position !== index))
              }
            >
              Удалить характеристику {label}
            </button>
          </fieldset>
        );
      })}
      <label>
        Добавить характеристику
        <select
          value=""
          disabled={attributes.length >= 100}
          onChange={event => {
            const definition = available.find(
              item => item.id === event.target.value,
            );
            if (!definition) return;
            const base = { definitionId: definition.id };
            const value: DraftAttribute =
              definition.type === 'number'
                ? { ...base, type: 'number', value: NaN }
                : definition.type === 'bool'
                  ? { ...base, type: 'bool', value: false }
                  : { ...base, type: definition.type, value: '' };
            onChange([...attributes, value]);
          }}
        >
          <option value="">Выберите из справочника</option>
          {available
            .filter(
              item => !attributes.some(value => value.definitionId === item.id),
            )
            .map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
        </select>
      </label>
    </section>
  );
}
