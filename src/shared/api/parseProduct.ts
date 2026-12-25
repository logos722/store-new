import type { Product } from '@/types/product';

/** Validate the product endpoint DTO before metadata and the client consume it. */
export function parseProduct(value: unknown): Product {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid product response');
  }

  const dto = value as Record<string, unknown>;
  if (
    typeof dto.id !== 'string' ||
    !dto.id.trim() ||
    typeof dto.name !== 'string' ||
    !dto.name.trim() ||
    typeof dto.price !== 'number' ||
    !Number.isFinite(dto.price) ||
    dto.price < 0 ||
    (dto.stock != null &&
      (typeof dto.stock !== 'number' || !Number.isFinite(dto.stock)))
  ) {
    throw new Error('Invalid product response');
  }

  // The backend permits missing descriptions, categories, images and groups.
  // Unknown group strings remain valid; the UI resolves only registered groups.
  return {
    id: dto.id,
    name: dto.name,
    price: dto.price,
    stock: typeof dto.stock === 'number' ? dto.stock : 0,
    description: typeof dto.description === 'string' ? dto.description : '',
    category: typeof dto.category === 'string' ? dto.category : '',
    image:
      typeof dto.image === 'string' && dto.image
        ? dto.image
        : '/Placeholred_One.webp',
    ...(typeof dto.groupId === 'string' && dto.groupId
      ? { groupId: dto.groupId }
      : {}),
    ...(typeof dto.slug === 'string' && dto.slug ? { slug: dto.slug } : {}),
    // The endpoint returns stock, not a cart line quantity.
    quantity: 0,
  };
}
