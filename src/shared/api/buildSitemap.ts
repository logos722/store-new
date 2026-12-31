import { getApiUrl } from '@/shared/utils/getApiUrl';
import type { MetadataRoute } from 'next';
import { getCatalogTree } from '@/shared/api/serverCatalogTree';
import { catalogCategoryHref } from '@/shared/api/catalogTree';
import { LIMIT_PRODUCTS_FOR_SEO } from '@/constants/seo';
import { parseCatalogVersion, parseProduct } from '@/shared/api/parseProduct';

// The build does not depend on a running backend. Do not cache incomplete data.
export const dynamic = 'force-dynamic';

const staticPaths = [
  '',
  '/catalog',
  '/about',
  '/contact',
  '/articles',
  '/news',
  '/faq',
  '/support',
  '/shipping',
  '/returns',
  '/team',
  '/careers',
  '/partners',
  '/location',
  '/feedback',
  '/privacy',
];
const MAX_SITEMAP_URLS = 50_000;

async function getCategoryProductPaths(
  categoryId: string,
  version: string,
): Promise<string[]> {
  const paths = new Set<string>();
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const url = new URL(
      `/api/catalog/${encodeURIComponent(categoryId)}`,
      getApiUrl(),
    );
    url.searchParams.set('page', String(page));
    url.searchParams.set('limit', String(LIMIT_PRODUCTS_FOR_SEO));
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });
    // A backend failure must not look like a successful, truncated sitemap.
    // The current backend also uses 404 for an empty category; it is ambiguous.
    if (!response.ok) {
      throw new Error(
        `[Sitemap] Category ${categoryId}, page ${page}: HTTP ${response.status}`,
      );
    }
    const data = await response.json();
    const pageVersion = parseCatalogVersion(data);
    if (pageVersion && pageVersion !== version)
      throw new Error(
        '[Sitemap] Catalog changed during generation; retry the request',
      );
    if (
      !Array.isArray(data?.products) ||
      data.page !== page ||
      !Number.isSafeInteger(data.totalPages) ||
      data.totalPages < 0 ||
      data.totalPages > Math.ceil(MAX_SITEMAP_URLS / LIMIT_PRODUCTS_FOR_SEO) ||
      (data.products.length === 0 &&
        !(page === 1 && data.totalPages === 0 && data.total === 0)) ||
      (page > 1 && data.totalPages !== totalPages)
    ) {
      throw new Error(
        `[Sitemap] Invalid pagination for category ${categoryId}`,
      );
    }
    totalPages = data.totalPages;
    for (const value of data.products) {
      const product = parseProduct(value);
      paths.add(`/product/${encodeURIComponent(product.slug || product.id)}`);
    }
  }
  return Array.from(paths);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || 'https://gelionaqua.ru'
  ).replace(/\/+$/, '');
  const { categories, catalogVersion } = await getCatalogTree();
  const productPaths = await Promise.all(
    categories.map(node => getCategoryProductPaths(node.id, catalogVersion)),
  );
  const paths = new Set([
    ...staticPaths,
    ...categories.map(catalogCategoryHref),
    ...productPaths.flat(),
  ]);
  if (paths.size > MAX_SITEMAP_URLS) {
    throw new Error(
      '[Sitemap] More than 50000 URLs; split into multiple sitemaps',
    );
  }
  // Neither catalog DTOs nor static content provide reliable modification dates.
  return Array.from(paths, path => ({ url: `${baseUrl}${path}` }));
}
