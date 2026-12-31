// src/stores/useCartStore.ts
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { Product, SavedProduct } from '@/types/product';
import { canPurchaseProduct } from '@/shared/utils/productAvailability';

export interface CartItem extends Omit<SavedProduct, 'availability'> {
  availability?: Product['availability'] | 'unknown';
  quantity: number;
}

interface CartState {
  items: CartItem[];
  total: number;
  // selectors
  totalItems: () => number;
  totalPrice: () => number;
  // actions
  addItem: (item: Omit<Product, 'quantity'>, qty?: number) => void;
  removeItem: (id: string) => void;
  updateQuantity: (id: string, qty: number) => void;
  clearCart: () => void;
  getCart: () => CartItem[];
  getQuantity: (productId: string) => number;
}

// Persist catalog snapshots and requested quantities under the existing storage key.
export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      total: 0,

      totalItems: () => get().items.reduce((sum, i) => sum + i.quantity, 0),

      getCart: () => get().items,

      getQuantity: (productId: string) =>
        get().items.find(i => i.id === productId)?.quantity ?? 0,

      totalPrice: () =>
        get().items.reduce(
          (sum, i) => sum + (canPurchaseProduct(i) ? i.price * i.quantity : 0),
          0,
        ),

      addItem: (item, qty = 1) => {
        if (!canPurchaseProduct(item) || !isRequestQuantity(qty)) return;
        try {
          set(state => {
            const exists = state.items.find(i => i.id === item.id);
            if (exists) {
              if (
                !canPurchaseProduct(exists) ||
                !isRequestQuantity(exists.quantity + qty)
              )
                return state;
              return {
                items: state.items.map(i =>
                  i.id === item.id
                    ? {
                        ...i,
                        quantity: Math.round((i.quantity + qty) * 1000) / 1000,
                      }
                    : i,
                ),
              };
            }
            const newItem: CartItem = {
              ...item,
              quantity: Math.round(qty * 1000) / 1000,
            };
            return { items: [...state.items, newItem] };
          });
        } catch (e) {
          console.error('Failed to add item to cart:', e);
        }
      },

      removeItem: id =>
        set(state => ({
          items: state.items.filter(i => i.id !== id),
        })),

      updateQuantity: (id, qty) => {
        if (!Number.isFinite(qty)) return;
        if (qty <= 0) {
          // remove if zero or negative
          get().removeItem(id);
        } else if (isRequestQuantity(qty)) {
          set(state => ({
            items: state.items.map(i =>
              i.id === id && canPurchaseProduct(i)
                ? { ...i, quantity: Math.round(qty * 1000) / 1000 }
                : i,
            ),
          }));
        }
      },

      clearCart: () => set({ items: [] }),
    }),
    {
      name: 'cart-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: state => ({ items: state.items }),
    },
  ),
);

export function isRequestQuantity(quantity: number) {
  return (
    Number.isFinite(quantity) &&
    quantity >= 0.001 &&
    quantity <= 1_000_000 &&
    Math.abs(quantity * 1000 - Math.round(quantity * 1000)) <= 1e-6
  );
}

// Usage in a component:
// const { items, addItem, totalItems } = useCartStore(
//   (s) => ({ items: s.items, addItem: s.addItem, totalItems: s.totalItems }),
//   shallow
// );
