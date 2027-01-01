'use client';
import { catalogQueryOptions } from '@/shared/api/catalogFreshness';
import { catalogPriceParams } from '@/shared/api/catalogPriceParams';
import { fetchCatalogTree } from '@/shared/api/catalogTree';
import {
  useInfiniteQuery,
  useQueryClient,
  QueryFunctionContext,
} from '@tanstack/react-query';
import { PAGE_SIZE } from '@/constants/catalogs';
import { SortOption } from '@/types/catalog';
import { Product } from '@/types/product';
import { parseProductPage } from '@/shared/api/parseProduct';
import { InfiniteData } from '@tanstack/react-query';

export interface CategoryPageResponse {
  catalogVersion?: string;
  category: string; // slug или id категории (по желанию можно не использовать)
  products: Product[]; // товары на текущей странице
  page: number; // номер текущей страницы
  totalPages: number; // всего страниц
  total: number; // общее число товаров по текущему фильтру
}

const fetchCategoryPage = async (
  ctx: QueryFunctionContext<
    ['catalog', string, string[], number, number, boolean, SortOption, string],
    number
  >,
): Promise<CategoryPageResponse> => {
  const [
    ,
    category,
    selectedCategories,
    priceMin,
    priceMax,
    inStock,
    sortOption,
  ] = ctx.queryKey;
  const page = ctx.pageParam ?? 1;
  const params = new URLSearchParams({
    page: String(page),
    limit: String(PAGE_SIZE),
    ...catalogPriceParams(priceMin, priceMax),
    inStock: inStock ? '1' : '0',
    sort: sortOption,
  });
  // A selected node scopes the backend's descendant query by stable ID.
  const requestedCategory = selectedCategories[0] || category;

  const res = await fetch(
    `/api/catalog/${encodeURIComponent(requestedCategory)}?${params}`,
    {
      cache: 'no-store',
      signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(10_000)]),
    },
  );
  if (!res.ok) {
    throw new Error(`Ошибка получения товаров: ${res.status}`);
  }
  return parseProductPage(await res.json());
};

export function useCategoryProducts(
  categorySlug: string,
  filters: {
    selectedCategories: string[];
    priceRange: { min: number; max: number };
    inStock: boolean;
    sort: SortOption;
  },
  initialData?: CategoryPageResponse | null,
  catalogVersion = '',
) {
  const client = useQueryClient();
  const isInitialQuery =
    filters.selectedCategories.length === 0 &&
    filters.priceRange.min === 0 &&
    filters.priceRange.max === 100_000 &&
    !filters.inStock &&
    filters.sort === 'name-asc';
  return useInfiniteQuery<
    CategoryPageResponse,
    Error,
    InfiniteData<CategoryPageResponse>,
    [
      'catalog',
      string, // category slug
      string[], // selectedCategories
      number,
      number, // priceMin, priceMax
      boolean, // inStock
      SortOption, // sort
      string, // catalog revision
    ],
    number
  >({
    queryKey: [
      'catalog',
      categorySlug,
      filters.selectedCategories,
      filters.priceRange.min,
      filters.priceRange.max,
      filters.inStock,
      filters.sort,
      catalogVersion,
    ],
    ...catalogQueryOptions,
    queryFn: async ctx => {
      const page = await fetchCategoryPage(ctx);
      if (page.catalogVersion && page.catalogVersion !== catalogVersion) {
        const tree = await fetchCatalogTree('', ctx.signal);
        client.setQueryData(['catalog-tree'], tree);
        throw new Error(
          'Каталог обновился. Загружаем первую страницу новой версии.',
        );
      }
      return page;
    },
    enabled: Boolean(categorySlug),
    initialPageParam: 1,
    initialData:
      initialData &&
      isInitialQuery &&
      (!initialData.catalogVersion ||
        initialData.catalogVersion === catalogVersion)
        ? { pages: [initialData], pageParams: [1] }
        : undefined,
    getNextPageParam: last =>
      last.page < last.totalPages ? last.page + 1 : undefined,
  });
}
