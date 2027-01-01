'use client';

/**
 * Провайдер счётчиков и событий с проверкой разрешения на аналитику
 *
 * Интегрирует:
 * - Яндекс.Метрика (основной для СНГ)
 * - Google Analytics 4 (резервный + международная аудитория)
 * - Разрешение на загрузку счётчиков из AnalyticsConsentProvider
 *
 * Особенности:
 * - Безопасная загрузка скриптов через next/script
 * - Обработка ошибок для каждого провайдера независимо
 * - Поддержка Server Components через клиентский контекст
 * - TypeScript типизация для всех событий
 * - Счётчики и события заблокированы до разрешения
 */

import React, {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useState,
} from 'react';
import Script from 'next/script';
import {
  AnalyticsConfig,
  AnalyticsProvider as IAnalyticsProvider,
  AnalyticsEventParams,
  CustomEvent,
  ViewProductEvent,
  AddToCartEvent,
  RemoveFromCartEvent,
  BeginCheckoutEvent,
  PurchaseEvent,
} from '@/types/analytics';
import { useAnalyticsPermission } from './AnalyticsConsentProvider';

interface AnalyticsContextType extends IAnalyticsProvider {
  isReady: boolean;
}

// Создаем контекст с undefined по умолчанию
const AnalyticsContext = createContext<AnalyticsContextType | undefined>(
  undefined,
);

interface AnalyticsProviderProps {
  config: AnalyticsConfig;
  children: React.ReactNode;
}

export function AnalyticsProvider({
  config,
  children,
}: AnalyticsProviderProps) {
  const [isReady, setIsReady] = useState(false);

  const { allowed } = useAnalyticsPermission();

  /**
   * Хелпер для безопасного выполнения аналитики
   * Блокирует отправку событий при отсутствии разрешения.
   */
  const executeAnalytics = useCallback(
    (callback: () => void, eventName: string) => {
      if (!allowed) return;
      try {
        callback();
      } catch (error) {
        console.error(`Analytics ${eventName} error:`, error);
      }
    },
    [allowed],
  );

  // Проверяем готовность аналитики после загрузки скриптов
  useEffect(() => {
    if (!allowed) {
      setIsReady(false);
      return;
    }
    const checkReady = () => {
      const ymReady = config.yandexMetrika
        ? typeof window.ym !== 'undefined'
        : true;
      const gaReady = config.googleAnalytics
        ? typeof window.gtag !== 'undefined'
        : true;

      if (config.debug) {
        console.log('🔍 Checking Analytics Ready:', {
          ymReady,
          gaReady,
          yandexEnabled: !!config.yandexMetrika,
          gaEnabled: !!config.googleAnalytics,
        });
      }

      if (ymReady && gaReady) {
        setIsReady(true);
        if (config.debug) {
          console.log('✅ Аналитика инициализирована:', {
            yandexMetrika: ymReady,
            googleAnalytics: gaReady,
          });
        }
      }
    };

    // Проверяем сразу и через таймауты (на случай асинхронной загрузки)
    checkReady();
    const timer1 = setTimeout(checkReady, 1000);
    const timer2 = setTimeout(checkReady, 3000);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [config.yandexMetrika, config.googleAnalytics, config.debug, allowed]);

  /**
   * Отслеживание просмотра страницы
   */
  const trackPageView = useCallback(
    (url: string, title?: string) => {
      if (!allowed) return;
      try {
        // Яндекс.Метрика
        if (config.yandexMetrika && window.ym) {
          try {
            window.ym(config.yandexMetrika.id, 'hit', url, {
              title: title || document.title,
            });
          } catch (error) {
            console.error('Yandex.Metrika trackPageView error:', error);
          }
        }

        // Google Analytics 4
        if (config.googleAnalytics && window.gtag) {
          try {
            window.gtag('config', config.googleAnalytics.measurementId, {
              page_path: url,
              page_title: title,
            });
          } catch (error) {
            console.error('Google Analytics trackPageView error:', error);
          }
        }

        if (config.debug) {
          console.log('📊 Page View:', { url, title });
        }
      } catch (error) {
        console.error('Analytics trackPageView error:', error);
      }
    },
    [config, allowed],
  );

  /**
   * Отслеживание пользовательского события
   */
  const trackEvent = useCallback(
    (event: CustomEvent) => {
      if (!allowed) return;
      try {
        // Яндекс.Метрика
        if (config.yandexMetrika && window.ym) {
          try {
            window.ym(config.yandexMetrika.id, 'reachGoal', event.action, {
              category: event.category,
              label: event.label,
              value: event.value,
              ...event.params,
            });
          } catch (error) {
            console.error('Yandex.Metrika trackEvent error:', error);
          }
        }

        // Google Analytics 4
        if (config.googleAnalytics && window.gtag) {
          try {
            window.gtag('event', event.action, {
              event_category: event.category,
              event_label: event.label,
              value: event.value,
              ...event.params,
            });
          } catch (error) {
            console.error('Google Analytics trackEvent error:', error);
          }
        }

        if (config.debug) {
          console.log('📊 Event:', event);
        }
      } catch (error) {
        console.error('Analytics trackEvent error:', error);
      }
    },
    [config, allowed],
  );

  /**
   * E-commerce: Просмотр товара
   */
  const trackViewProduct = useCallback(
    (event: ViewProductEvent) => {
      executeAnalytics(() => {
        const { product, currency = 'RUB' } = event;

        // Яндекс.Метрика (ecommerce)
        if (config.yandexMetrika && window.ym) {
          try {
            window.ym(config.yandexMetrika.id, 'reachGoal', 'view_product');

            // Отправляем данные в dataLayer для ecommerce
            if (config.yandexMetrika.ecommerce) {
              window.dataLayer = window.dataLayer || [];
              window.dataLayer.push({
                ecommerce: {
                  currencyCode: currency,
                  detail: {
                    products: [
                      {
                        id: product.id,
                        name: product.name,
                        price: product.price ?? undefined,
                        brand: product.brand || 'Гелион',
                        category: product.category,
                      },
                    ],
                  },
                },
              });
            }
          } catch (error) {
            console.error('Yandex.Metrika trackViewProduct error:', error);
          }
        }

        // Google Analytics 4
        if (config.googleAnalytics && window.gtag) {
          try {
            window.gtag('event', 'view_item', {
              currency,
              value: product.price ?? undefined,
              items: [
                {
                  item_id: product.id,
                  item_name: product.name,
                  item_brand: product.brand || 'Гелион',
                  item_category: product.category,
                  price: product.price ?? undefined,
                },
              ],
            });
          } catch (error) {
            console.error('Google Analytics trackViewProduct error:', error);
          }
        }

        if (config.debug) {
          console.log('📊 View Product:', event);
        }
      }, 'trackViewProduct');
    },
    [config, executeAnalytics],
  );

  /**
   * E-commerce: Добавление в корзину
   */
  const trackAddToCart = useCallback(
    (event: AddToCartEvent) => {
      executeAnalytics(() => {
        const { product, quantity, currency = 'RUB' } = event;

        // Яндекс.Метрика
        if (config.yandexMetrika && window.ym) {
          try {
            window.ym(config.yandexMetrika.id, 'reachGoal', 'add_to_cart');

            if (config.yandexMetrika.ecommerce) {
              window.dataLayer = window.dataLayer || [];
              window.dataLayer.push({
                ecommerce: {
                  currencyCode: currency,
                  add: {
                    products: [
                      {
                        id: product.id,
                        name: product.name,
                        price: product.price ?? undefined,
                        brand: product.brand || 'Гелион',
                        category: product.category,
                        quantity,
                      },
                    ],
                  },
                },
              });
            }
          } catch (error) {
            console.error('Yandex.Metrika trackAddToCart error:', error);
          }
        }

        // Google Analytics 4
        if (config.googleAnalytics && window.gtag) {
          try {
            window.gtag('event', 'add_to_cart', {
              currency,
              value:
                product.price === null ? undefined : product.price * quantity,
              items: [
                {
                  item_id: product.id,
                  item_name: product.name,
                  item_brand: product.brand || 'Гелион',
                  item_category: product.category,
                  price: product.price ?? undefined,
                  quantity,
                },
              ],
            });
          } catch (error) {
            console.error('Google Analytics trackAddToCart error:', error);
          }
        }

        if (config.debug) {
          console.log('📊 Add to Cart:', event);
        }
      }, 'trackAddToCart');
    },
    [config, executeAnalytics],
  );

  /**
   * E-commerce: Удаление из корзины
   */
  const trackRemoveFromCart = useCallback(
    (event: RemoveFromCartEvent) => {
      executeAnalytics(() => {
        const { product, quantity, currency = 'RUB' } = event;

        // Яндекс.Метрика
        if (config.yandexMetrika && window.ym) {
          try {
            window.ym(config.yandexMetrika.id, 'reachGoal', 'remove_from_cart');

            if (config.yandexMetrika.ecommerce) {
              window.dataLayer = window.dataLayer || [];
              window.dataLayer.push({
                ecommerce: {
                  currencyCode: currency,
                  remove: {
                    products: [
                      {
                        id: product.id,
                        name: product.name,
                        price: product.price ?? undefined,
                        brand: product.brand || 'Гелион',
                        category: product.category,
                        quantity,
                      },
                    ],
                  },
                },
              });
            }
          } catch (error) {
            console.error('Yandex.Metrika trackRemoveFromCart error:', error);
          }
        }

        // Google Analytics 4
        if (config.googleAnalytics && window.gtag) {
          try {
            window.gtag('event', 'remove_from_cart', {
              currency,
              value:
                product.price === null ? undefined : product.price * quantity,
              items: [
                {
                  item_id: product.id,
                  item_name: product.name,
                  item_brand: product.brand || 'Гелион',
                  item_category: product.category,
                  price: product.price ?? undefined,
                  quantity,
                },
              ],
            });
          } catch (error) {
            console.error('Google Analytics trackRemoveFromCart error:', error);
          }
        }

        if (config.debug) {
          console.log('📊 Remove from Cart:', event);
        }
      }, 'trackRemoveFromCart');
    },
    [config, executeAnalytics],
  );

  /**
   * E-commerce: Начало оформления заказа
   */
  const trackBeginCheckout = useCallback(
    (event: BeginCheckoutEvent) => {
      executeAnalytics(() => {
        const { items, totalValue, currency = 'RUB' } = event;

        // Яндекс.Метрика
        if (config.yandexMetrika && window.ym) {
          try {
            window.ym(config.yandexMetrika.id, 'reachGoal', 'begin_checkout');

            if (config.yandexMetrika.ecommerce) {
              window.dataLayer = window.dataLayer || [];
              window.dataLayer.push({
                ecommerce: {
                  currencyCode: currency,
                  checkout: {
                    products: items.map(item => ({
                      id: item.id,
                      name: item.name,
                      price: item.price,
                      brand: item.brand || 'Гелион',
                      category: item.category,
                      quantity: item.quantity,
                    })),
                  },
                },
              });
            }
          } catch (error) {
            console.error('Yandex.Metrika trackBeginCheckout error:', error);
          }
        }

        // Google Analytics 4
        if (config.googleAnalytics && window.gtag) {
          try {
            window.gtag('event', 'begin_checkout', {
              currency,
              value: totalValue,
              items: items.map(item => ({
                item_id: item.id,
                item_name: item.name,
                item_brand: item.brand || 'Гелион',
                item_category: item.category,
                price: item.price,
                quantity: item.quantity,
              })),
            });
          } catch (error) {
            console.error('Google Analytics trackBeginCheckout error:', error);
          }
        }

        if (config.debug) {
          console.log('📊 Begin Checkout:', event);
        }
      }, 'trackBeginCheckout');
    },
    [config, executeAnalytics],
  );

  /**
   * E-commerce: Покупка
   */
  const trackPurchase = useCallback(
    (event: PurchaseEvent) => {
      executeAnalytics(() => {
        const {
          orderId,
          items,
          totalValue,
          currency = 'RUB',
          tax,
          shipping,
        } = event;

        // Яндекс.Метрика
        if (config.yandexMetrika && window.ym) {
          try {
            window.ym(config.yandexMetrika.id, 'reachGoal', 'purchase');

            if (config.yandexMetrika.ecommerce) {
              window.dataLayer = window.dataLayer || [];
              window.dataLayer.push({
                ecommerce: {
                  currencyCode: currency,
                  purchase: {
                    actionField: {
                      id: orderId,
                      revenue: totalValue,
                      tax: tax || 0,
                      shipping: shipping || 0,
                    },
                    products: items.map(item => ({
                      id: item.id,
                      name: item.name,
                      price: item.price,
                      brand: item.brand || 'Гелион',
                      category: item.category,
                      quantity: item.quantity,
                    })),
                  },
                },
              });
            }
          } catch (error) {
            console.error('Yandex.Metrika trackPurchase error:', error);
          }
        }

        // Google Analytics 4
        if (config.googleAnalytics && window.gtag) {
          try {
            window.gtag('event', 'purchase', {
              transaction_id: orderId,
              currency,
              value: totalValue,
              tax: tax || 0,
              shipping: shipping || 0,
              items: items.map(item => ({
                item_id: item.id,
                item_name: item.name,
                item_brand: item.brand || 'Гелион',
                item_category: item.category,
                price: item.price,
                quantity: item.quantity,
              })),
            });
          } catch (error) {
            console.error('Google Analytics trackPurchase error:', error);
          }
        }

        if (config.debug) {
          console.log('📊 Purchase:', event);
        }
      }, 'trackPurchase');
    },
    [config, executeAnalytics],
  );

  /**
   * Отслеживание цели (специфично для Яндекс.Метрики)
   */
  const trackGoal = useCallback(
    (goalId: string, params?: Record<string, AnalyticsEventParams>) => {
      executeAnalytics(() => {
        if (config.yandexMetrika && window.ym) {
          try {
            window.ym(config.yandexMetrika.id, 'reachGoal', goalId, params);

            if (config.debug) {
              console.log('📊 Goal:', { goalId, params });
            }
          } catch (error) {
            console.error('Yandex.Metrika trackGoal error:', error);
          }
        }
      }, 'trackGoal');
    },
    [config, executeAnalytics],
  );

  const contextValue: AnalyticsContextType = {
    isReady,
    trackPageView,
    trackEvent,
    trackViewProduct,
    trackAddToCart,
    trackRemoveFromCart,
    trackBeginCheckout,
    trackPurchase,
    trackGoal,
  };

  return (
    <>
      {/* Яндекс.Метрика */}
      {allowed && config.yandexMetrika && (
        <>
          <Script
            id="yandex-metrika"
            strategy="lazyOnload"
            dangerouslySetInnerHTML={{
              __html: `
                (function(m,e,t,r,i,k,a){
                  m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
                  m[i].l=1*new Date();
                  for (var j = 0; j < document.scripts.length; j++) {
                    if (document.scripts[j].src === r) { return; }
                  }
                  k=e.createElement(t),a=e.getElementsByTagName(t)[0],
                  k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
                })(window, document, "script", "https://mc.yandex.ru/metrika/tag.js", "ym");

                ym(${config.yandexMetrika.id}, "init", {
                  clickmap:${config.yandexMetrika.clickmap ?? true},
                  trackLinks:${config.yandexMetrika.trackLinks ?? true},
                  accurateTrackBounce:${config.yandexMetrika.accurateTrackBounce ?? true},
                  webvisor:${config.yandexMetrika.webvisor ?? false},
                  ecommerce:"${config.yandexMetrika.ecommerce ? 'dataLayer' : ''}",
                  triggerEvent:${config.yandexMetrika.triggerEvent ?? true}
                });
              `,
            }}
          />
        </>
      )}

      {/* Google Analytics 4 */}
      {allowed && config.googleAnalytics && (
        <>
          <Script
            strategy="lazyOnload"
            src={`https://www.googletagmanager.com/gtag/js?id=${config.googleAnalytics.measurementId}`}
          />
          <Script
            id="google-analytics"
            strategy="lazyOnload"
            dangerouslySetInnerHTML={{
              __html: `
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', '${config.googleAnalytics.measurementId}', {
                  page_path: window.location.pathname,
                  send_page_view: true
                });
              `,
            }}
          />
        </>
      )}

      <AnalyticsContext.Provider value={contextValue}>
        {children}
      </AnalyticsContext.Provider>
    </>
  );
}

/**
 * Хук для использования аналитики в компонентах
 *
 * @example
 * ```tsx
 * const { trackAddToCart, isReady } = useAnalytics();
 *
 * const handleAddToCart = () => {
 *   trackAddToCart({ product, quantity: 1 });
 * };
 * ```
 */
export function useAnalytics() {
  const context = useContext(AnalyticsContext);

  if (context === undefined) {
    throw new Error('useAnalytics must be used within AnalyticsProvider');
  }

  return context;
}
