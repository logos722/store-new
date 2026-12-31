import type { Product, SavedProduct } from '@/types/product';
import { useCartStore } from '@/stores/useCartStore';
import { useFavoritesStore } from '@/stores/useFavoritesStore';
import { canPurchaseProduct } from '@/shared/utils/productAvailability';
import { parseProduct } from './parseProduct';
import type { OrderRequest } from './orderContract';

export type SavedProductsScope = 'cart' | 'favorites';
const inFlight = new Map<string, Promise<Product | null>>();
export const REFRESH_ERROR =
  'Не удалось обновить товары. Сохранённые данные оставлены; повторите проверку перед оформлением.';

async function fetchSavedProduct(id: string): Promise<Product | null> {
  const response = await fetch(`/api/product/${encodeURIComponent(id)}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(REFRESH_ERROR);
  const product = parseProduct(await response.json());
  if (product.id !== id) throw new Error(REFRESH_ERROR);
  return product;
}

function fetchSharedProduct(id: string) {
  let pending = inFlight.get(id);
  if (!pending) {
    pending = fetchSavedProduct(id).finally(() => inFlight.delete(id));
    inFlight.set(id, pending);
  }
  return pending;
}

function mergeSavedProduct(
  saved: Omit<SavedProduct, 'availability'> & { availability?: string },
  product: Product | null,
): SavedProduct {
  const current = product ?? {
    ...saved,
    price: null,
    stock: 0,
    canPurchase: false,
    availability: 'unavailable' as const,
    reason: 'PRODUCT_NOT_FOUND',
  };
  return {
    ...current,
    quantity: saved.quantity,
    ...(saved.previousPrice !== undefined
      ? { previousPrice: saved.previousPrice }
      : {}),
    ...(typeof saved.price === 'number' &&
    typeof current.price === 'number' &&
    saved.price !== current.price
      ? { previousPrice: saved.price }
      : {}),
  };
}

// Read the current arrays when applying responses: removed rows stay removed and quantities survive.
export async function refreshSavedProducts(scope: SavedProductsScope) {
  const ids =
    scope === 'cart'
      ? useCartStore.getState().items.map(item => item.id)
      : useFavoritesStore.getState().products.map(product => product.id);
  let failed = false;
  let priceChanged = false;
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(6, ids.length) }, async () => {
      while (cursor < ids.length) {
        const id = ids[cursor++];
        try {
          const product = await fetchSharedProduct(id);
          // Apply each response immediately; a slow sibling must not overwrite a newer refresh.
          useCartStore.setState(state => ({
            items: state.items.map(item => {
              if (item.id !== id) return item;
              const updated = mergeSavedProduct(item, product);
              if (item.price !== updated.price) priceChanged = true;
              return updated;
            }),
          }));
          useFavoritesStore.setState(state => ({
            products: state.products.map(saved =>
              saved.id === id ? mergeSavedProduct(saved, product) : saved,
            ),
          }));
        } catch {
          failed = true;
        }
      }
    }),
  );
  if (failed) throw new Error(REFRESH_ERROR);
  return { priceChanged };
}

export async function prepareNewCartOrder(request: OrderRequest) {
  const { priceChanged } = await refreshSavedProducts('cart');
  const items = useCartStore.getState().items;
  if (
    items.length !== request.items.length ||
    request.items.some(
      line =>
        !items.some(
          item => item.id === line.id && item.quantity === line.quantity,
        ),
    )
  )
    throw new Error(
      'Состав корзины изменился. Проверьте его и повторите оформление.',
    );
  if (items.some(item => !canPurchaseProduct(item)))
    throw new Error(
      'В корзине есть недоступные товары. Удалите их перед оформлением.',
    );
  if (priceChanged)
    throw new Error(
      'Цена изменилась. Проверьте обновлённую сумму и повторите оформление.',
    );
}
