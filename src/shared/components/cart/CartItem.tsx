import React from 'react';
import Image from 'next/image';
import styles from './CartItem.module.scss';
import {
  CartItem as CartItemType,
  isRequestQuantity,
} from '@/stores/useCartStore';
import { canPurchaseProduct } from '@/shared/utils/productAvailability';

interface CartItemProps {
  item: CartItemType;
  onUpdateQuantity: (id: string, quantity: number) => void;
  onRemove: (id: string) => void;
}

const CartItemComponent: React.FC<CartItemProps> = ({
  item,
  onUpdateQuantity,
  onRemove,
}) => {
  const { image, name, price, quantity, id, stock } = item;
  const available = canPurchaseProduct(item);

  return (
    <div className={styles.cartItem}>
      <div className={styles.imageWrapper}>
        <Image
          src={image ?? '/Placeholred_One.webp'}
          alt={name}
          width={80}
          height={80}
          className={styles.image}
        />
      </div>
      <div className={styles.content}>
        <h3 className={styles.title}>{name}</h3>
        <p className={styles.price}>
          {price === null ? 'Цена недоступна' : `${price.toFixed(2)} ₽`}
        </p>
        {item.previousPrice !== undefined &&
          price !== null &&
          item.previousPrice !== price && (
            <p role="status">
              Цена изменилась: {item.previousPrice.toFixed(2)} ₽ →{' '}
              {price.toFixed(2)} ₽
            </p>
          )}
        {!available && (
          <p role="status">Товар недоступен. Удалите его перед оформлением.</p>
        )}
        {available && (stock <= 0 || quantity > stock) && (
          <p>Под заказ — наличие подтвердит менеджер.</p>
        )}

        <p className={styles.total}>
          {price !== null && available && (
            <>
              {quantity} × {price.toFixed(2)} ₽ ={' '}
              {(quantity * price).toFixed(2)} ₽
            </>
          )}
        </p>
        <div className={styles.quantity}>
          <button
            onClick={() => onUpdateQuantity(id, quantity - 1)}
            disabled={!available || quantity <= 1}
            aria-label={`Уменьшить количество: ${name}`}
          >
            -
          </button>
          <span>{quantity}</span>
          <button
            onClick={() => onUpdateQuantity(id, quantity + 1)}
            disabled={!available || !isRequestQuantity(quantity + 1)}
            aria-label={`Увеличить количество: ${name}`}
          >
            +
          </button>
        </div>
      </div>
      <button
        className={styles.removeButton}
        onClick={() => onRemove(id)}
        aria-label={`Удалить из корзины: ${name}`}
      >
        ×
      </button>
    </div>
  );
};

export default React.memo(CartItemComponent);
