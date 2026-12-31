import type { Product, ProductAttribute, ProductImage } from '@/types/product';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid product response');
  }
  return value as Record<string, unknown>;
}

function optionalArray(value: unknown): unknown[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error('Invalid product array');
  return value;
}

function parseImage(value: unknown): ProductImage {
  const image = record(value);
  if (
    typeof image.id !== 'string' ||
    !image.id ||
    typeof image.url !== 'string' ||
    !image.url.trim()
  ) {
    throw new Error('Invalid product image');
  }
  return {
    id: image.id,
    url: image.url,
    alt: typeof image.alt === 'string' ? image.alt : '',
  };
}

function parseAttribute(value: unknown): ProductAttribute {
  const attribute = record(value);
  if (typeof attribute.definitionId !== 'string' || !attribute.definitionId)
    throw new Error('Invalid product attribute');
  const definitionId = attribute.definitionId;
  if (
    (attribute.type === 'text' || attribute.type === 'enum') &&
    typeof attribute.value === 'string'
  ) {
    return { definitionId, type: attribute.type, value: attribute.value };
  }
  if (attribute.type === 'bool' && typeof attribute.value === 'boolean') {
    return { definitionId, type: 'bool', value: attribute.value };
  }
  if (
    attribute.type === 'number' &&
    typeof attribute.value === 'number' &&
    Number.isFinite(attribute.value) &&
    (attribute.unit == null || typeof attribute.unit === 'string')
  ) {
    return {
      definitionId,
      type: 'number',
      value: attribute.value,
      unit: typeof attribute.unit === 'string' ? attribute.unit : null,
    };
  }
  throw new Error('Invalid product attribute');
}

/** Public detail, listing and search share the same legacy/persistent DTO boundary. */
export function parseProduct(value: unknown): Product {
  const dto = record(value);
  const catalogVersion = parseCatalogVersion(dto);
  if (
    typeof dto.id !== 'string' ||
    !dto.id.trim() ||
    typeof dto.name !== 'string' ||
    !dto.name.trim() ||
    (dto.price !== null &&
      (typeof dto.price !== 'number' ||
        !Number.isFinite(dto.price) ||
        dto.price < 0)) ||
    (dto.stock != null &&
      (typeof dto.stock !== 'number' ||
        !Number.isFinite(dto.stock) ||
        dto.stock < 0)) ||
    (dto.canPurchase != null && typeof dto.canPurchase !== 'boolean') ||
    (dto.reason != null && typeof dto.reason !== 'string') ||
    (dto.availability != null &&
      !['available', 'on_request', 'unavailable'].includes(
        String(dto.availability),
      )) ||
    dto.status === 'draft' ||
    dto.publicationStatus === 'draft' ||
    dto.published === false
  )
    throw new Error('Invalid product response');

  const stock = typeof dto.stock === 'number' ? dto.stock : 0;
  const canPurchase =
    dto.canPurchase !== false &&
    dto.price !== null &&
    dto.availability !== 'unavailable' &&
    !dto.reason;
  // Contradictory purchase claims indicate a broken contract, not a free product.
  if (
    (dto.canPurchase === true && !canPurchase) ||
    (dto.availability === 'available' && (!canPurchase || stock <= 0)) ||
    (dto.availability === 'on_request' && (!canPurchase || stock > 0))
  )
    throw new Error('Invalid product availability');

  const gallery = optionalArray(dto.gallery).map(parseImage);
  const categoryPath = optionalArray(dto.categoryPath).map(id => {
    if (typeof id !== 'string' || !id)
      throw new Error('Invalid product category');
    return id;
  });
  const characteristics =
    dto.characteristics == null ? {} : record(dto.characteristics);
  if (Object.values(characteristics).some(value => typeof value !== 'string'))
    throw new Error('Invalid product characteristics');

  return {
    ...(catalogVersion ? { catalogVersion } : {}),
    id: dto.id,
    name: dto.name,
    price: canPurchase && typeof dto.price === 'number' ? dto.price : null,
    stock,
    canPurchase,
    reason: typeof dto.reason === 'string' ? dto.reason : null,
    availability: canPurchase
      ? stock > 0
        ? 'available'
        : 'on_request'
      : 'unavailable',
    article: typeof dto.article === 'string' ? dto.article : null,
    description: typeof dto.description === 'string' ? dto.description : '',
    category: typeof dto.category === 'string' ? dto.category : '',
    image:
      gallery[0]?.url ||
      (typeof dto.image === 'string' && dto.image
        ? dto.image
        : '/Placeholred_One.webp'),
    gallery,
    attributes: optionalArray(dto.attributes).map(parseAttribute),
    characteristics: Object.fromEntries(
      Object.entries(characteristics).map(([name, value]) => [
        name,
        String(value),
      ]),
    ),
    categoryPath,
    ...(typeof dto.categoryId === 'string' && dto.categoryId
      ? { categoryId: dto.categoryId }
      : {}),
    ...(typeof dto.groupId === 'string' && dto.groupId
      ? { groupId: dto.groupId }
      : {}),
    ...(typeof dto.slug === 'string' && dto.slug ? { slug: dto.slug } : {}),
    // Stock belongs to the catalog; quantity belongs to the cart line.
    quantity: 0,
  };
}

export function parseProducts(value: unknown): Product[] {
  if (!Array.isArray(value)) throw new Error('Invalid products response');
  return value.map(parseProduct);
}

export function parseProductPage(value: unknown) {
  const dto = record(value);
  if (
    !Number.isSafeInteger(dto.page) ||
    Number(dto.page) < 1 ||
    !Number.isSafeInteger(dto.totalPages) ||
    Number(dto.totalPages) < 0 ||
    !Number.isSafeInteger(dto.total) ||
    Number(dto.total) < 0
  )
    throw new Error('Invalid product pagination');
  return {
    catalogVersion: parseCatalogVersion(dto),
    category: typeof dto.category === 'string' ? dto.category : '',
    products: parseProducts(dto.products),
    page: Number(dto.page),
    totalPages: Number(dto.totalPages),
    total: Number(dto.total),
  };
}

export function parseProductSearch(value: unknown): Product[] {
  return parseProductSearchResponse(value).results;
}

export function parseProductSearchResponse(value: unknown) {
  const dto = record(value);
  return {
    catalogVersion: parseCatalogVersion(dto),
    results: parseProducts(dto.results),
  };
}

export function parseCatalogVersion(
  dto: Record<string, unknown>,
): string | undefined {
  if (dto.catalogVersion === undefined && dto.contractVersion === undefined)
    return undefined;
  if (
    dto.contractVersion !== 1 ||
    typeof dto.catalogVersion !== 'string' ||
    !dto.catalogVersion.trim()
  )
    throw new Error('Invalid public catalog version');
  return dto.catalogVersion;
}
