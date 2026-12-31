'use client';

import React, { useState, useEffect } from 'react';
import { Product } from '@/types/product';
import { canPurchaseProduct } from '@/shared/utils/productAvailability';
import styles from './QuantityToggleButton.module.scss';
import { isRequestQuantity, useCartStore } from '@/stores/useCartStore';
import { useCartTracking } from '@/hooks/useAnalyticsTracking';

interface QuantityToggleButtonProps {
  product: Product;
  disabled?: boolean;
}

/**
 * Кнопка управления количеством товара в корзине
 *
 * Аналитика:
 * - Отслеживает добавление товара в корзину
 * - Отслеживает изменение количества товара
 * - Отслеживает удаление товара из корзины
 */
const QuantityToggleButton: React.FC<QuantityToggleButtonProps> = ({
  product,
  disabled = false,
}) => {
  const updateQuantity = useCartStore(s => s.updateQuantity);
  const addToCart = useCartStore(s => s.addItem);
  const qty = useCartStore(s => s.getQuantity(product.id));
  const savedItem = useCartStore(s =>
    s.items.find(item => item.id === product.id),
  );

  // Аналитика
  const { trackAddToCart, trackUpdateCartQuantity } = useCartTracking();

  // Решение hydration error: показываем состояние только после монтирования на клиенте
  const [isClient, setIsClient] = useState(false);
  const purchasable =
    canPurchaseProduct(product) &&
    (!isClient || !savedItem || canPurchaseProduct(savedItem));

  useEffect(() => {
    setIsClient(true);
  }, []);

  // Обработчик добавления товара в корзину
  const handleAddToCart = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!purchasable || disabled) return;
    addToCart(product);
    trackAddToCart(product, 1);
  };

  // Обработчик увеличения количества
  const handleIncrease = (e: React.MouseEvent) => {
    e.stopPropagation();
    const oldQty = qty;
    if (!purchasable || disabled || !isRequestQuantity(qty + 1)) return;
    addToCart(product);
    trackUpdateCartQuantity(product, oldQty, oldQty + 1);
  };

  // Обработчик уменьшения количества
  const handleDecrease = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    const oldQty = qty;
    updateQuantity(product.id, qty - 1);
    trackUpdateCartQuantity(product, oldQty, qty - 1);
  };

  if (!purchasable) {
    return null;
  }

  const addLabel =
    product.stock <= 0 ? 'Оставить заявку' : 'Добавить в корзину';

  // На сервере всегда показываем кнопку "Добавить"
  if (!isClient) {
    return (
      <div className={styles.wrapper}>
        <button
          disabled={disabled}
          className={styles.addBtn}
          onClick={handleAddToCart}
        >
          {addLabel}
        </button>
      </div>
    );
  }

  return (
    <div className={styles.wrapper}>
      <button
        type="button"
        className={`${styles.addBtn} ${qty > 0 ? styles.hidden : ''}`}
        disabled={disabled}
        onClick={handleAddToCart}
      >
        {addLabel}
      </button>
      <div className={`${styles.counter} ${qty === 0 ? styles.hidden : ''}`}>
        <button
          type="button"
          className={styles.minus}
          disabled={disabled}
          onClick={handleDecrease}
        >
          −
        </button>
        <span className={styles.quantity}>{qty}</span>
        <button
          type="button"
          className={styles.plus}
          onClick={handleIncrease}
          disabled={disabled || !isRequestQuantity(qty + 1)}
        >
          +
        </button>
      </div>
    </div>
  );
};

export default QuantityToggleButton;
