import { Product } from '@/types/product';
import {
  generateProductSchema,
  generateCatalogPageSchema,
} from './structuredDataUtils';

/**
 * Серверные утилиты для создания структурированных данных Schema.org
 * Эти функции могут использоваться в серверных компонентах Next.js
 */

/**
 * Интерфейсы для структурированных данных
 */
export interface OrganizationSchema {
  '@context': string;
  '@type': 'Organization';
  name: string;
  url: string;
  logo: string;
  sameAs?: string[];
  contactPoint?: {
    '@type': 'ContactPoint';
    telephone: string;
    contactType: string;
    availableLanguage: string;
  };
}

export interface ArticlesPageSchema {
  '@context': string;
  '@type': 'Article';
  headline: string;
  datePublished: string;
  dateModified: string;
  author: {
    '@type': 'Person';
    name: string;
  };
  publisher: {
    '@type': 'Organization';
    name: string;
  };
}

export interface WebsiteSchema {
  '@context': string;
  '@type': 'WebSite';
  name: string;
  url: string;
  potentialAction?: {
    '@type': 'SearchAction';
    target: string;
    'query-input': string;
  };
}

export type ProductSchema = ReturnType<typeof generateProductSchema>;

export interface BreadcrumbSchema {
  '@context': string;
  '@type': 'BreadcrumbList';
  itemListElement: Array<{
    '@type': 'ListItem';
    position: number;
    name: string;
    item: string;
  }>;
}

/**
 * Серверные утилиты для создания структурированных данных Schema.org
 */
export class ServerStructuredDataGenerator {
  private static baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL || 'https://gelionaqua.ru';

  /**
   * Генерирует схему организации
   */
  static generateOrganizationSchema(): OrganizationSchema {
    return {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Гелион',
      url: this.baseUrl,
      logo: `${this.baseUrl}/logo.png`,
      // sameAs: [
      //   'https://vk.com/store-new',
      //   'https://t.me/store-new',
      //   'https://instagram.com/store-new',
      // ],
      contactPoint: {
        '@type': 'ContactPoint',
        telephone: '+7-800-123-45-67',
        contactType: 'customer service',
        availableLanguage: 'Russian',
      },
    };
  }

  static generateArticlesPageSchema(): ArticlesPageSchema {
    return {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: 'Статьи',
      datePublished: new Date().toISOString(),
      dateModified: new Date().toISOString(),
      author: {
        '@type': 'Person',
        name: 'Гелион',
      },
      publisher: {
        '@type': 'Organization',
        name: 'Гелион',
      },
    };
  }

  /**
   * Генерирует схему веб-сайта с поиском
   */
  static generateWebsiteSchema(): WebsiteSchema {
    return {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Гелион - Интернет-магазин сантехники',
      url: this.baseUrl,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${this.baseUrl}/search?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    };
  }

  /**
   * Генерирует схему товара
   */
  static generateProductSchema(
    product: Product & { rating?: number; ratingCount?: number },
  ): ProductSchema {
    return generateProductSchema(product);
  }

  /**
   * Генерирует хлебные крошки
   */
  static generateBreadcrumbSchema(
    items: Array<{
      name: string;
      url: string;
    }>,
  ): BreadcrumbSchema {
    return {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        item: item.url.startsWith('http')
          ? item.url
          : `${this.baseUrl}${item.url}`,
      })),
    };
  }

  /**
   * Генерирует схему для страницы каталога
   */
  static generateCatalogPageSchema(
    categoryName: string,
    products: Product[],
    categoryUrl: string,
  ) {
    return generateCatalogPageSchema(categoryName, products, categoryUrl);
  }

  /**
   * Генерирует схему для страницы избранного
   */
  static generateFavoritesPageSchema() {
    return {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: 'Избранные товары - Гелион',
      description: 'Список избранных товаров пользователя',
      url: `${this.baseUrl}/favorites`,
      isPartOf: {
        '@type': 'WebSite',
        name: 'Гелион',
        url: this.baseUrl,
      },
    };
  }
}
