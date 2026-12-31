import { notifyCatalogChanged } from './catalogFreshness';
import { AdminApiError } from './adminSession';

export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  aliases: string[];
  legacyGroupIds: string[];
  parentId: string | null;
  sortOrder: number;
  active: boolean;
  revision: number;
}
export interface AttributeDefinition {
  id: string;
  name: string;
  type: 'text' | 'number' | 'enum' | 'bool';
  unit: string | null;
  options: { id: string; label: string }[];
  categoryIds: string[];
  filterable: boolean;
  revision: number;
}
export type ReferenceKind = 'categories' | 'attribute-definitions';
export interface CatalogReferenceData {
  categories: AdminCategory[];
  definitions: AttributeDefinition[];
}

const invalid = (): never => {
  throw new AdminApiError(502, 'INVALID_RESPONSE');
};
const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : invalid();
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.every(text) &&
  new Set(value).size === value.length;
const revision = (value: unknown) =>
  Number.isSafeInteger(value) && Number(value) > 0;

export function parseCategory(value: unknown): AdminCategory {
  const data = object(value);
  if (
    !text(data.id) ||
    !text(data.name) ||
    !text(data.slug) ||
    !strings(data.aliases) ||
    !strings(data.legacyGroupIds) ||
    !(data.parentId === null || text(data.parentId)) ||
    !Number.isSafeInteger(data.sortOrder) ||
    Number(data.sortOrder) < 0 ||
    typeof data.active !== 'boolean' ||
    !revision(data.revision)
  )
    invalid();
  return data as unknown as AdminCategory;
}

export function parseDefinition(value: unknown): AttributeDefinition {
  const data = object(value);
  if (
    !text(data.id) ||
    !text(data.name) ||
    !['text', 'number', 'enum', 'bool'].includes(String(data.type)) ||
    !(data.unit === null || text(data.unit)) ||
    !strings(data.categoryIds) ||
    typeof data.filterable !== 'boolean' ||
    !revision(data.revision) ||
    !Array.isArray(data.options)
  )
    invalid();
  const options = (data.options as unknown[]).map(value => {
    const option = object(value);
    if (!text(option.id) || !text(option.label)) invalid();
    return option as { id: string; label: string };
  });
  if (
    new Set(options.map(option => option.id)).size !== options.length ||
    (data.type !== 'number' && data.unit !== null) ||
    (data.type === 'enum' ? options.length === 0 : options.length !== 0)
  )
    invalid();
  return { ...data, options } as unknown as AttributeDefinition;
}

function envelope(value: unknown) {
  const data = object(value);
  if (data.contractVersion !== 1 || !text(data.catalogVersion)) invalid();
  return data;
}

async function request(
  path: string,
  signal: AbortSignal,
  options: RequestInit = {},
) {
  const response = await fetch(`/api/admin/${path}`, {
    ...options,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) {
    let code = 'REQUEST_FAILED';
    try {
      const body = await response.json();
      if (typeof body?.error?.code === 'string') code = body.error.code;
    } catch {
      /* Gateway may return HTML. */
    }
    throw new AdminApiError(response.status, code);
  }
  return response;
}

async function json(response: Response) {
  try {
    return (await response.json()) as unknown;
  } catch {
    return invalid();
  }
}

// Every page must describe the same registry. A concurrent mutation requires an explicit reload.
export async function loadAdminReferences(
  signal: AbortSignal,
): Promise<CatalogReferenceData> {
  const response = await request('categories', signal);
  if (response.status !== 200) invalid();
  const data = envelope(await json(response));
  if (!Array.isArray(data.categories)) invalid();
  const categories = (data.categories as unknown[]).map(parseCategory);
  if (
    categories.length > 1000 ||
    new Set(categories.map(node => node.id)).size !== categories.length
  )
    invalid();
  for (const node of categories) categoryPath(categories, node.id);
  const definitions: AttributeDefinition[] = [];
  for (let page = 1; page <= 10; page++) {
    const response = await request(
      `attribute-definitions?page=${page}&limit=100`,
      signal,
    );
    if (response.status !== 200) invalid();
    const result = envelope(await json(response));
    if (result.catalogVersion !== data.catalogVersion)
      throw new AdminApiError(409, 'REFERENCE_CHANGED');
    if (
      result.page !== page ||
      result.limit !== 100 ||
      !Number.isSafeInteger(result.total) ||
      Number(result.total) < 0 ||
      Number(result.total) > 1000 ||
      result.totalPages !== Math.ceil(Number(result.total) / 100) ||
      !Array.isArray(result.items)
    )
      invalid();
    const items = (result.items as unknown[]).map(parseDefinition);
    if (
      items.length !==
      Math.max(0, Math.min(100, Number(result.total) - (page - 1) * 100))
    )
      invalid();
    definitions.push(...items);
    if (page >= Number(result.totalPages)) {
      if (
        definitions.length !== result.total ||
        new Set(definitions.map(item => item.id)).size !== definitions.length ||
        definitions.some(item =>
          item.categoryIds.some(id => !categories.some(node => node.id === id)),
        )
      )
        invalid();
      return { categories, definitions };
    }
  }
  return invalid();
}

export function categoryPath(
  categories: AdminCategory[],
  id: string,
): AdminCategory[] {
  const byId = new Map(categories.map(node => [node.id, node]));
  const path: AdminCategory[] = [];
  const seen = new Set<string>();
  let current: string | null = id;
  while (current !== null) {
    const node: AdminCategory | undefined = byId.get(current);
    if (!node || seen.has(current)) invalid();
    seen.add(current);
    path.unshift(node);
    current = node.parentId;
  }
  return path;
}

export async function mutateAdminReference(
  kind: ReferenceKind,
  method: 'POST' | 'PATCH' | 'DELETE',
  id: string | null,
  body: unknown,
  csrfToken: string,
  signal: AbortSignal,
) {
  const response = await request(
    `${kind}${id ? `/${encodeURIComponent(id)}` : ''}`,
    signal,
    {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(body),
    },
  );
  if (method === 'DELETE') {
    if (response.status !== 204) invalid();
    notifyCatalogChanged();
    return;
  }
  if (response.status !== (method === 'POST' ? 201 : 200)) invalid();
  const data = envelope(await json(response));
  if (!['pending', 'complete'].includes(String(data.invalidation))) invalid();
  const item =
    kind === 'categories'
      ? parseCategory(data.category)
      : parseDefinition(data.definition);
  if (id && item.id !== id) invalid();
  notifyCatalogChanged();
}

export function referenceErrorMessage(error: unknown): string {
  if (error instanceof AdminApiError) {
    const messages: Record<string, string> = {
      CATEGORY_CYCLE: 'Перенос создаёт цикл. Выберите родителя вне этой ветки.',
      CATEGORY_IN_USE:
        'Узел занят: есть товары, дочерние категории, определения или старые ссылки. Сначала перенесите связи либо попробуйте деактивацию.',
      REFERENCE_IN_USE:
        'Изменение нарушает связи товаров или значения характеристик. Сначала перенесите товары или исправьте значения. Опубликованные товары блокируют деактивацию ветки.',
      DEFINITION_IN_USE:
        'Определение используется. Нельзя менять тип или единицу и удалять его до переноса значений.',
      CATEGORY_IDENTIFIER_CONFLICT:
        'Slug или идентификатор уже занят, в том числе старой ссылкой.',
      REVISION_CONFLICT:
        'Запись изменена другим сотрудником. Перечитайте справочники перед повторным редактированием.',
      REFERENCE_CHANGED:
        'Справочники изменились во время загрузки. Перечитайте их.',
      REFERENCE_BUSY:
        'Справочники заняты другой операцией. Перечитайте состояние перед повтором.',
      REFERENCE_LIMIT: 'Достигнут лимит справочника.',
      INVALID_DEFINITION:
        'Проверьте тип, единицу, варианты и область применения определения.',
      INVALID_BODY: 'Проверьте поля формы и ограничения значений.',
    };
    if (messages[error.code]) return messages[error.code];
    if (error.status === 404)
      return 'Запись больше не существует. Перечитайте справочники.';
    if (error.status === 429)
      return 'Слишком много запросов. Подождите перед повтором.';
  }
  return 'Результат операции не подтверждён. Перечитайте справочники перед повтором: изменение могло сохраниться.';
}
