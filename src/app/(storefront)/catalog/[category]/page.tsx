import { notFound, permanentRedirect } from 'next/navigation';
import { Metadata } from 'next';
import { Suspense } from 'react';
import { getApiUrl } from '@/shared/utils/getApiUrl';
import { catalogPriceParams } from '@/shared/api/catalogPriceParams';
import { getCatalogTree } from '@/shared/api/serverCatalogTree';
import {
  resolveCatalogCategory,
  catalogCategoryHref,
  catalogCategoryPath,
} from '@/shared/api/catalogTree';
import { generateCategoryMetadata } from '@/shared/utils/seo';
import {
  generateCatalogPageSchema,
  generateBreadcrumbSchema,
} from '@/shared/utils/structuredDataUtils';
import ServerStructuredData from '@/shared/components/seo/ServerStructuredData';
import { parseProductPage } from '@/shared/api/parseProduct';
import { PAGE_SIZE } from '@/constants/catalogs';
import CategoryPageClient from './CategoryPageClient';

export const dynamic = 'force-dynamic';
type PageProps = {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

async function getCategoryProducts(id: string) {
  const query = new URLSearchParams({
    page: '1',
    limit: String(PAGE_SIZE),
    ...catalogPriceParams(0, 100_000),
    inStock: '0',
    sort: 'name-asc',
  });
  const response = await fetch(
    `${getApiUrl()}/api/catalog/${encodeURIComponent(id)}?${query}`,
    {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok)
    throw new Error(`Не удалось загрузить товары: ${response.status}`);
  return parseProductPage(await response.json());
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const tree = await getCatalogTree();
  const category = resolveCatalogCategory(
    tree,
    decodeURIComponent((await params).category),
  );
  if (!category)
    return {
      title: 'Категория не найдена',
      robots: { index: false, follow: false },
    };
  return generateCategoryMetadata(
    category.name,
    category.slug,
    category.productCount,
  );
}

export default async function CategoryPage({
  params,
  searchParams,
}: PageProps) {
  const rawCategory = decodeURIComponent((await params).category);
  const tree = await getCatalogTree();
  const category = resolveCatalogCategory(tree, rawCategory);
  if (!category) notFound();
  if (rawCategory !== category.slug) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) {
      for (const item of Array.isArray(value)
        ? value
        : value === undefined
          ? []
          : [value])
        query.append(key, item);
    }
    permanentRedirect(
      `${catalogCategoryHref(category)}${query.size ? `?${query}` : ''}`,
    );
  }
  const categoryData = await getCategoryProducts(category.id);
  const path = catalogCategoryPath(tree, category.id);
  return (
    <>
      <ServerStructuredData
        data={generateCatalogPageSchema(
          category.name,
          categoryData.products,
          catalogCategoryHref(category),
        )}
      />
      <ServerStructuredData
        data={generateBreadcrumbSchema([
          { name: 'Главная', url: '/' },
          { name: 'Каталог', url: '/catalog' },
          ...path.map(node => ({
            name: node.name,
            url: catalogCategoryHref(node),
          })),
        ])}
      />
      <Suspense fallback={<div>Загрузка...</div>}>
        <CategoryPageClient
          key={category.id}
          categoryId={category.id}
          initialTree={tree}
          initialData={categoryData}
        />
      </Suspense>
    </>
  );
}
