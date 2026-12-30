import type { Product } from '@/types/product';

// Persisted legacy products have no availability fields. A zero price is valid.
export function canPurchaseProduct<
  T extends Pick<Product, 'price' | 'canPurchase' | 'reason'> & {
    availability?: string;
  },
>(product: T): product is T & { price: number } {
  return (
    product.canPurchase !== false &&
    !product.reason &&
    product.availability !== 'unavailable' &&
    typeof product.price === 'number' &&
    Number.isFinite(product.price) &&
    product.price >= 0
  );
}

export function productAvailabilityText(product: Product): string {
  if (!canPurchaseProduct(product)) return 'Товар недоступен';
  if (product.availability === 'on_request' || product.stock <= 0)
    return 'Под заказ — заявка менеджеру';
  return product.stock >= 5
    ? 'В наличии больше 5 шт.'
    : `В наличии (${product.stock} шт.)`;
}
