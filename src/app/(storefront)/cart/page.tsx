'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Container from '@/shared/components/container/Container';
import CartItem from '@/shared/components/cart/CartItem';
import OrderModal from '@/shared/components/orderModal/OrderModal';
import styles from './CartPage.module.scss';
import Link from 'next/link';
import { OrderFormData } from '@/types/order';
import { useCartStore } from '@/stores/useCartStore';
import {
  createBrowserOrderSubmitter,
  PENDING_ORDER_KEY,
  UNCONFIRMED_ORDER_MESSAGE,
} from '@/shared/api/submitOrder';
import { COMPANY_INFO } from '@/constants/footerPages';
import {
  useCartTracking,
  useOrderTracking,
} from '@/hooks/useAnalyticsTracking';
import { useNotification } from '@/hooks/useNotification';
import { useSavedProductsRefresh } from '@/hooks/useSavedProductsRefresh';
import { prepareNewCartOrder } from '@/shared/api/refreshSavedProducts';
import { canPurchaseProduct } from '@/shared/utils/productAvailability';

/**
 * Страница корзины
 *
 * Аналитика:
 * - Отслеживает начало оформления заказа (клик на кнопку "Оформить заказ")
 * - Отслеживает успешное завершение заказа
 */
const CartPage = () => {
  const router = useRouter();
  const notification = useNotification();

  const cartItems = useCartStore(s => s.getCart());
  const totalPrice = useCartStore(s => s.totalPrice());
  const updateQuantity = useCartStore(s => s.updateQuantity);
  const removeItem = useCartStore(s => s.removeItem);
  const clearCart = useCartStore(s => s.clearCart);
  const {
    mounted,
    refreshing,
    error: refreshError,
    refresh,
  } = useSavedProductsRefresh('cart');
  const hasUnavailable = cartItems.some(item => !canPurchaseProduct(item));
  const [hasPendingOrder, setHasPendingOrder] = useState(false);

  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const submittingRef = useRef(false);
  const submitterRef = useRef<ReturnType<
    typeof createBrowserOrderSubmitter
  > | null>(null);

  useEffect(() => {
    const showPending = () => {
      try {
        const pending = !!window.localStorage.getItem(PENDING_ORDER_KEY);
        setHasPendingOrder(pending);
        if (pending) setOrderError(UNCONFIRMED_ORDER_MESSAGE);
      } catch {
        /* Submission handles unavailable storage before making a request. */
      }
    };
    showPending();
    window.addEventListener('storage', showPending);
    return () => window.removeEventListener('storage', showPending);
  }, []);

  // Аналитика
  const { trackBeginCheckout } = useCartTracking();
  const { trackPurchase } = useOrderTracking();

  // Обработчик открытия модального окна оформления заказа
  const handleCheckoutClick = () => {
    setIsOrderModalOpen(true);
    trackBeginCheckout(cartItems);
  };

  /**
   * Обработчик отправки заказа
   * - Показывает состояние загрузки
   * - Отправляет данные заказа на сервер
   * - Отслеживает покупку в аналитике
   * - Показывает уведомление об успехе/ошибке
   * - Закрывает модалку и перенаправляет на главную страницу
   */
  const handleOrderSubmit = async (formData: OrderFormData) => {
    // Предотвращаем повторную отправку
    if (submittingRef.current) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    setOrderError('');

    try {
      submitterRef.current ??= createBrowserOrderSubmitter(prepareNewCartOrder);
      await submitterRef.current(
        { items: useCartStore.getState().items, customerInfo: formData },
        ({ orderId, notificationWarning, items, total }) => {
          clearCart();
          trackPurchase(
            orderId,
            items.map(item => ({
              ...item,
              description: '',
              category: '',
              stock: item.stock ?? 0,
            })),
            { currency: 'RUB', totalValue: total },
          );
          setIsOrderModalOpen(false);
          notification.success(
            `Заказ №${orderId} принят на сумму ${total} ₽. Наличие подтвердит менеджер.${notificationWarning ? ' Уведомление менеджеру пока не доставлено; заказ сохранён.' : ''}`,
          );
        },
      );
      router.push('/');
    } catch (err) {
      // Показываем уведомление об ошибке
      const errorMessage =
        err instanceof Error
          ? err.message
          : 'Не удалось оформить заказ. Пожалуйста, попробуйте снова.';

      setOrderError(errorMessage);
      notification.error(errorMessage);
    } finally {
      try {
        setHasPendingOrder(!!window.localStorage.getItem(PENDING_ORDER_KEY));
      } catch {
        /* The submitter reports unavailable storage. */
      }
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Container>
      <div className={styles.cartPage}>
        <h1>Корзина</h1>
        {refreshing && <p role="status">Обновляем товары…</p>}
        {refreshError && (
          <p role="alert">
            {refreshError} <button onClick={refresh}>Повторить проверку</button>
          </p>
        )}
        {mounted && hasUnavailable && (
          <p role="alert">Удалите недоступные товары перед новым заказом.</p>
        )}

        {!mounted ? (
          <p>Загружаем корзину…</p>
        ) : cartItems.length === 0 ? (
          <div className={styles.emptyCart}>
            <p>Ваша корзина пуста</p>
            <Link href="/catalog" className={styles.continueShopping}>
              Продолжить покупки
            </Link>
          </div>
        ) : (
          <>
            <div className={styles.cartItems}>
              {cartItems.map(item => (
                <CartItem
                  key={item.id}
                  item={item}
                  onUpdateQuantity={updateQuantity}
                  onRemove={removeItem}
                />
              ))}
            </div>

            <div className={styles.cartSummary}>
              <div className={styles.summaryItem}>
                <span>Товаров в корзине:</span>
                <span>
                  {cartItems.reduce((sum, item) => sum + item.quantity, 0)}
                </span>
              </div>
              <div className={styles.summaryItem}>
                <span>Предварительная сумма:</span>
                <span className={styles.total}>{totalPrice} ₽</span>
              </div>
              <p>Окончательную сумму и наличие подтвердит менеджер.</p>
              <button
                className={styles.checkoutButton}
                onClick={handleCheckoutClick}
                disabled={
                  isSubmitting ||
                  (!hasPendingOrder &&
                    (refreshing || !!refreshError || hasUnavailable))
                }
              >
                Оформить заказ
              </button>
            </div>
          </>
        )}
      </div>

      <OrderModal
        isOpen={isOrderModalOpen}
        onClose={() => !isSubmitting && setIsOrderModalOpen(false)}
        onSubmit={handleOrderSubmit}
        isSubmitting={isSubmitting}
        submissionError={orderError}
      />
      {orderError && !isOrderModalOpen && (
        <p role="alert">
          {orderError}{' '}
          <a
            href={`tel:${COMPANY_INFO.contact.phones[0].replace(/[^+\d]/g, '')}`}
          >
            Позвонить менеджеру
          </a>
        </p>
      )}
    </Container>
  );
};

export default CartPage;
