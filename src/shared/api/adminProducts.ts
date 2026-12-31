import { notifyCatalogChanged } from './catalogFreshness';
import { AdminApiError } from './adminSession';
import { parseProduct } from './parseProduct';
import type { Product } from '@/types/product';

export type DraftAttribute = { definitionId: string } & (
  | { type: 'text' | 'enum'; value: string }
  | { type: 'number'; value: number }
  | { type: 'bool'; value: boolean }
);
export interface ProductDraft {
  name: string;
  description: string;
  categoryId: string | null;
  attributes: DraftAttribute[];
  gallery: { assetId: string; alt: string }[];
}
export interface AdminProductSummary {
  id: string;
  slug: string;
  name: string;
  article: string | null;
  publication: 'draft' | 'published';
  hasUnpublishedChanges: boolean;
  revision: number;
  updatedAt: string;
  updatedBy: string;
  erpPresence: 'present' | 'missing';
}
export interface AdminProduct {
  id: string;
  slug: string;
  revision: number;
  publication: 'draft' | 'published';
  hasUnpublishedChanges: boolean;
  draft: ProductDraft;
  published: null | {
    revision: number;
    content: ProductDraft;
    publishedAt: string;
    publishedBy: string;
  };
  erp: {
    importId: string | null;
    presence: 'present' | 'missing';
    sourceName: string | null;
    article: string | null;
    price: number | null;
    priceTypeId: string | null;
    currency: string | null;
    quantity: number | null;
    unit: string | null;
    unitCode: string | null;
    groupId: string | null;
  };
  updatedAt: string;
  updatedBy: string;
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
const nullableText = (value: unknown) => value === null || text(value);
const revision = (value: unknown) =>
  Number.isSafeInteger(value) && Number(value) > 0;
const date = (value: unknown) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));
const amount = (value: unknown) =>
  value === null ||
  (typeof value === 'number' && Number.isFinite(value) && value >= 0);

export function parseDraft(value: unknown): ProductDraft {
  const data = object(value);
  if (
    typeof data.name !== 'string' ||
    data.name.length > 300 ||
    typeof data.description !== 'string' ||
    data.description.length > 20000 ||
    !nullableText(data.categoryId) ||
    !Array.isArray(data.attributes) ||
    data.attributes.length > 100 ||
    !Array.isArray(data.gallery) ||
    data.gallery.length > 20
  )
    invalid();
  const attributes = (data.attributes as unknown[]).map(value => {
    const item = object(value);
    if (
      !text(item.definitionId) ||
      !(
        (['text', 'enum'].includes(String(item.type)) &&
          typeof item.value === 'string') ||
        (item.type === 'number' &&
          typeof item.value === 'number' &&
          Number.isFinite(item.value)) ||
        (item.type === 'bool' && typeof item.value === 'boolean')
      )
    )
      invalid();
    // Staff attributes intentionally omit the public DTO's derived unit field.
    return {
      definitionId: item.definitionId,
      type: item.type,
      value: item.value,
    } as DraftAttribute;
  });
  const gallery = (data.gallery as unknown[]).map(value => {
    const item = object(value);
    if (
      !text(item.assetId) ||
      typeof item.alt !== 'string' ||
      item.alt.length > 300
    )
      invalid();
    return { assetId: item.assetId as string, alt: item.alt as string };
  });
  if (
    new Set(attributes.map(item => item.definitionId)).size !==
      attributes.length ||
    new Set(gallery.map(item => item.assetId)).size !== gallery.length
  )
    invalid();
  return {
    name: data.name as string,
    description: data.description as string,
    categoryId: data.categoryId as string | null,
    attributes,
    gallery,
  };
}

export function parseAdminProduct(value: unknown): AdminProduct {
  const data = object(value);
  if (
    data.contractVersion !== 1 ||
    !text(data.id) ||
    !text(data.slug) ||
    !revision(data.revision) ||
    !['draft', 'published'].includes(String(data.publication)) ||
    typeof data.hasUnpublishedChanges !== 'boolean' ||
    !date(data.updatedAt) ||
    !text(data.updatedBy)
  )
    invalid();
  const erp = object(data.erp);
  if (
    !['present', 'missing'].includes(String(erp.presence)) ||
    !amount(erp.price) ||
    !amount(erp.quantity) ||
    [
      'importId',
      'sourceName',
      'article',
      'priceTypeId',
      'currency',
      'unit',
      'unitCode',
      'groupId',
    ].some(key => !nullableText(erp[key])) ||
    (erp.presence === 'missing' &&
      (erp.price !== null || erp.quantity !== null))
  )
    invalid();
  const draft = parseDraft(data.draft);
  let published: AdminProduct['published'] = null;
  if (data.published !== null) {
    const saved = object(data.published);
    if (
      !revision(saved.revision) ||
      Number(saved.revision) > Number(data.revision) ||
      !date(saved.publishedAt) ||
      !text(saved.publishedBy)
    )
      invalid();
    published = {
      revision: Number(saved.revision),
      content: parseDraft(saved.content),
      publishedAt: String(saved.publishedAt),
      publishedBy: String(saved.publishedBy),
    };
  }
  if ((data.publication === 'published') !== (published !== null)) invalid();
  return { ...data, draft, published, erp } as unknown as AdminProduct;
}

async function request(
  path: string,
  signal: AbortSignal,
  options: RequestInit = {},
  expected = 200,
) {
  const response = await fetch(`/api/admin/${path}`, {
    ...options,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.any([
      signal,
      AbortSignal.timeout(path === 'media' ? 45_000 : 15_000),
    ]),
  });
  if (!response.ok) {
    let code = 'REQUEST_FAILED';
    try {
      const body = await response.json();
      if (typeof body?.error?.code === 'string') code = body.error.code;
    } catch {
      /* Gateway HTML is an error too. */
    }
    throw new AdminApiError(response.status, code);
  }
  if (response.status !== expected) invalid();
  try {
    const body = object(await response.json());
    if (body.contractVersion !== 1) invalid();
    return body;
  } catch {
    return invalid();
  }
}

export async function loadAdminProduct(id: string, signal: AbortSignal) {
  const product = parseAdminProduct(
    await request(`products/${encodeURIComponent(id)}`, signal),
  );
  if (product.id !== id) invalid();
  return product;
}

export interface ProductFilters {
  q: string;
  categoryId: string;
  publication: string;
  erp: string;
}
export async function loadAdminProducts(
  filters: ProductFilters,
  page: number,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ page: String(page), limit: '20' });
  Object.entries(filters).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  const data = await request(`products?${query}`, signal);
  if (
    data.page !== page ||
    data.limit !== 20 ||
    !Number.isSafeInteger(data.total) ||
    Number(data.total) < 0 ||
    data.totalPages !== Math.ceil(Number(data.total) / 20) ||
    !Array.isArray(data.items)
  )
    invalid();
  const items = (data.items as unknown[]).map(value => {
    const item = object(value);
    if (
      !text(item.id) ||
      !text(item.slug) ||
      typeof item.name !== 'string' ||
      !nullableText(item.article) ||
      !revision(item.revision) ||
      !date(item.updatedAt) ||
      !text(item.updatedBy) ||
      !['draft', 'published'].includes(String(item.publication)) ||
      typeof item.hasUnpublishedChanges !== 'boolean' ||
      !['present', 'missing'].includes(String(item.erpPresence))
    )
      invalid();
    return item as unknown as AdminProductSummary;
  });
  if (
    items.length !==
      Math.max(0, Math.min(20, Number(data.total) - (page - 1) * 20)) ||
    new Set(items.map(item => item.id)).size !== items.length
  )
    invalid();
  return {
    items,
    total: Number(data.total),
    totalPages: Number(data.totalPages),
  };
}

export async function saveAdminProduct(
  id: string,
  currentRevision: number,
  draft: ProductDraft,
  csrfToken: string,
  signal: AbortSignal,
) {
  const product = parseAdminProduct(
    await request(`products/${encodeURIComponent(id)}`, signal, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        revision: currentRevision,
        draft: parseDraft(draft),
      }),
    }),
  );
  if (product.id !== id || product.revision !== currentRevision + 1) invalid();
  return product;
}

export async function publishAdminProduct(
  id: string,
  currentRevision: number,
  csrfToken: string,
  signal: AbortSignal,
) {
  const data = await request(
    `products/${encodeURIComponent(id)}/publish`,
    signal,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ revision: currentRevision }),
    },
  );
  if (
    !text(data.catalogVersion) ||
    !['pending', 'complete'].includes(String(data.invalidation))
  )
    invalid();
  const product = parseAdminProduct(data.product);
  if (
    product.id !== id ||
    product.revision !== currentRevision + 1 ||
    product.publication !== 'published'
  )
    invalid();
  notifyCatalogChanged();
  return { product, invalidation: data.invalidation as 'pending' | 'complete' };
}

export async function loadProductPreview(
  id: string,
  expectedRevision: number,
  signal: AbortSignal,
): Promise<Product> {
  const data = await request(
    `products/${encodeURIComponent(id)}/preview`,
    signal,
  );
  if (data.revision !== expectedRevision)
    throw new AdminApiError(409, 'REVISION_CONFLICT');
  if (!text(data.catalogVersion)) invalid();
  const dto = object(data.product);
  if (dto.id !== id || typeof dto.name !== 'string') invalid();
  // Incomplete draft names are allowed only at this protected boundary.
  const product = parseProduct({ ...dto, name: dto.name || 'Без названия' });
  if (
    (product.gallery || []).some(
      image =>
        image.url !==
        `/api/admin/media/${encodeURIComponent(image.id)}/preview`,
    )
  )
    invalid();
  return {
    ...product,
    image: product.gallery?.[0]?.url || '/Placeholred_One.webp',
  };
}

export async function uploadProductImage(
  id: string,
  file: File,
  csrfToken: string,
  signal: AbortSignal,
) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size === 0 ||
    file.size > 10 * 1024 * 1024
  )
    throw new AdminApiError(422, 'INVALID_IMAGE');
  const body = new FormData();
  body.set('file', file);
  body.set('productExternalId', id);
  const data = await request(
    'media',
    signal,
    { method: 'POST', headers: { 'X-CSRF-Token': csrfToken }, body },
    201,
  );
  const asset = object(data.asset);
  if (
    !text(asset.id) ||
    asset.productExternalId !== id ||
    asset.previewUrl !==
      `/api/admin/media/${encodeURIComponent(asset.id)}/preview`
  )
    invalid();
  return { assetId: asset.id as string, alt: '' };
}

export function productEditorError(error: unknown) {
  if (error instanceof AdminApiError) {
    if (error.code === 'REVISION_CONFLICT')
      return 'Карточка изменена другим сотрудником. Локальная форма сохранена. Сравните версии перед продолжением.';
    if (error.code === 'INVALID_IMAGE')
      return 'Выберите JPEG, PNG или WebP размером до 10 МиБ.';
    if ([400, 413, 415, 422].includes(error.status))
      return 'Проверьте поля и ограничения. Для публикации нужны название и активная конечная категория. Изображения: JPEG, PNG, WebP до 10 МиБ; до 20 фото.';
    if (error.status === 404)
      return 'Карточка или API редактора недоступны. Проверьте готовность backend AC-12.';
    if (error.status === 429)
      return 'Слишком много запросов. Подождите перед повтором.';
  }
  return 'Результат не подтверждён: операция могла сохраниться. Перечитайте серверную версию и сравните с локальной формой перед повтором.';
}
