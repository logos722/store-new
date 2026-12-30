// src/stores/useCartStore.ts
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { Product } from '@/types/product';
import { canPurchaseProduct } from '@/shared/utils/productAvailability';

export interface CartItem extends Omit<Product, 'availability'> {
  availability?: Product['availability'] | 'unknown';
  quantity: number;
  price: number;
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

// Persist to localStorage under key "nextjs-cart"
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
        get().items.reduce((sum, i) => sum + i.price * i.quantity, 0),

      addItem: (item, qty = 1) => {
        if (!canPurchaseProduct(item)) return;
        try {
          set(state => {
            const exists = state.items.find(i => i.id === item.id);
            if (exists) {
              return {
                items: state.items.map(i =>
                  i.id === item.id ? { ...i, quantity: i.quantity + qty } : i,
                ),
              };
            }
            const newItem: CartItem = { ...item, quantity: qty };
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
        if (qty <= 0) {
          // remove if zero or negative
          get().removeItem(id);
        } else {
          set(state => ({
            items: state.items.map(i =>
              i.id === id ? { ...i, quantity: qty } : i,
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

// Usage in a component:
// const { items, addItem, totalItems } = useCartStore(
//   (s) => ({ items: s.items, addItem: s.addItem, totalItems: s.totalItems }),
//   shallow
// );
