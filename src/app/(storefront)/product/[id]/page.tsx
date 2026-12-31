import { cache } from 'react';
import { getCatalogTree } from '@/shared/api/serverCatalogTree';
import { getApiUrl } from '@/shared/utils/getApiUrl';
import { parseProduct } from '@/shared/api/parseProduct';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { Product } from '@/types/product';
import { generateProductMetadata } from '@/shared/utils/seo';
import { generateProductSchema } from '@/shared/utils/structuredDataUtils';
import ServerStructuredData from '@/shared/components/seo/ServerStructuredData';
import ProductPageClient from './ProductPageClient';
import { notFound, permanentRedirect } from 'next/navigation';

/**
 * Серверный компонент страницы продукта
 * Генерирует метаданные для SEO и рендерит клиентский компонент
 */

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

/**
 * Получает данные продукта с сервера
 * Используется для генерации метаданных
 */
const getProduct = cache(async (id: string): Promise<Product> => {
  const response = await fetch(
    `${getApiUrl()}/api/product/${encodeURIComponent(id)}`,
    {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error('Каталог временно недоступен');
  return parseProduct(await response.json());
});

/**
 * Генерирует метаданные для страницы продукта на сервере
 * Это обеспечивает правильную индексацию поисковыми системами
 *
 * Примечание: если продукт не найден, getProduct вызовет notFound(),
 * который прервет выполнение и отобразит страницу not-found.tsx
 */
export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const id = decodeURIComponent((await params).id);
  const product = await getProduct(id);

  return generateProductMetadata(product);
}

/**
 * Основной компонент страницы продукта
 * Рендерит структурированные данные и клиентский компонент
 */
export default async function ProductPage({ params }: PageProps) {
  const id = decodeURIComponent((await params).id);

  // Пытаемся получить данные продукта для структурированных данных
  // Если не удается, клиентский компонент сам загрузит данные
  const product = await getProduct(id);

  if (typeof product.slug === 'string' && product.slug && id !== product.slug) {
    permanentRedirect(`/product/${encodeURIComponent(product.slug)}`);
  }

  // Product content remains readable during an independent navigation API outage.
  const initialTree = await getCatalogTree().catch(() => undefined);
  return (
    <>
      {/* Структурированные данные для SEO (если продукт загружен) */}
      {product && (
        <ServerStructuredData data={generateProductSchema(product)} />
      )}

      {/* Клиентский компонент с интерактивностью */}
      <ProductPageClient
        key={product.id}
        product={product}
        initialTree={initialTree}
      />
    </>
  );
}
