import type { AnalyticsConfig } from '@/types/analytics';

// NEXT_PUBLIC values are fixed by the frontend build, including the consent policy.
const consentPolicy = process.env.NEXT_PUBLIC_ANALYTICS_REQUIRE_CONSENT;
if (consentPolicy && consentPolicy !== 'true')
  throw new Error('Explicit analytics consent is required');
const enabled = process.env.NEXT_PUBLIC_ANALYTICS_ENABLED === 'true';
const yandexId = process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID?.trim();
const googleId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
if (enabled && yandexId && !/^[1-9]\d{0,14}$/.test(yandexId))
  throw new Error('Invalid YANDEX_METRIKA_ID');
if (enabled && googleId && !/^G-[A-Z0-9]{4,32}$/.test(googleId))
  throw new Error('Invalid GA_MEASUREMENT_ID');

export const ANALYTICS_CONFIG: AnalyticsConfig = {
  requireConsent: true,
  yandexMetrika:
    enabled && yandexId
      ? {
          id: yandexId,
          clickmap: true,
          trackLinks: true,
          accurateTrackBounce: true,
          webvisor: false,
          ecommerce: true,
          triggerEvent: true,
        }
      : undefined,
  googleAnalytics:
    enabled && googleId ? { measurementId: googleId } : undefined,
  debug: process.env.NODE_ENV === 'development',
};

/**
 * Названия целей для Яндекс.Метрики
 *
 * После настройки целей в интерфейсе Яндекс.Метрики,
 * используйте эти константы для отслеживания
 */
export const YANDEX_GOALS = {
  // E-commerce цели
  VIEW_PRODUCT: 'view_product',
  ADD_TO_CART: 'add_to_cart',
  REMOVE_FROM_CART: 'remove_from_cart',
  BEGIN_CHECKOUT: 'begin_checkout',
  PURCHASE: 'purchase',

  // Пользовательские цели
  ADD_TO_FAVORITES: 'add_to_favorites',
  SEARCH: 'search',
  CONTACT_FORM_SUBMIT: 'contact_form_submit',
  PHONE_CLICK: 'phone_click',
  EMAIL_CLICK: 'email_click',

  // Социальные сети
  SOCIAL_CLICK: 'social_click',
} as const;

/**
 * Категории событий для аналитики
 */
export const EVENT_CATEGORIES = {
  PRODUCT: 'Product',
  CART: 'Cart',
  CHECKOUT: 'Checkout',
  FAVORITES: 'Favorites',
  SEARCH: 'Search',
  CATALOG: 'Catalog',
  UI: 'UI',
  CONTACT: 'Contact',
  SOCIAL: 'Social',
} as const;

/**
 * Проверка доступности аналитики
 */
export const isAnalyticsAvailable = (): boolean => {
  return !!(ANALYTICS_CONFIG.yandexMetrika || ANALYTICS_CONFIG.googleAnalytics);
};

/**
 * Получение информации о настроенных провайдерах
 */
export const getAnalyticsProviders = (): string[] => {
  const providers: string[] = [];

  if (ANALYTICS_CONFIG.yandexMetrika) {
    providers.push('Яндекс.Метрика');
  }

  if (ANALYTICS_CONFIG.googleAnalytics) {
    providers.push('Google Analytics 4');
  }

  return providers;
};
