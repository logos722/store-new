import { parseProductPage } from './parseProduct';
import { CatalogShowcase } from '@/types/catalog';
import { getCatalogTree } from './serverCatalogTree';
import { getApiUrl } from '@/shared/utils/getApiUrl';
import { CatalogCategory } from './catalogTree';

async function fetchShowcase(
  category: CatalogCategory,
  limit: number,
): Promise<CatalogShowcase | null> {
  try {
    const response = await fetch(
      `${getApiUrl()}/api/catalog/${encodeURIComponent(category.id)}?page=1&limit=${limit}`,
      {
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
    const data = parseProductPage(await response.json());
    return {
      catalogVersion: data.catalogVersion,
      categoryId: category.id,
      title: category.name,
      slug: category.slug,
      products: data.products,
      totalProducts: data.total,
    };
  } catch (error) {
    console.error('Не удалось загрузить витрину', error);
    return null;
  }
}

export async function fetchCatalogShowcase(categoryId: string, limit = 4) {
  const tree = await getCatalogTree();
  const category = tree.categories.find(node => node.id === categoryId);
  return category ? fetchShowcase(category, limit) : null;
}

export async function fetchAllCatalogShowcases(
  categoryIds: string[],
  itemsPerShowcase = 4,
) {
  const tree = await getCatalogTree();
  const showcases = await Promise.all(
    tree.categories
      .filter(node => categoryIds.includes(node.id))
      .map(node => fetchShowcase(node, itemsPerShowcase)),
  );
  return showcases.filter(
    (showcase): showcase is CatalogShowcase => showcase !== null,
  );
}

export async function fetchHomePageShowcases(
  itemsPerShowcase = 4,
): Promise<CatalogShowcase[]> {
  try {
    const tree = await getCatalogTree();
    const showcases = await Promise.all(
      tree.categories
        .filter(node => node.parentId === null)
        .map(node => fetchShowcase(node, itemsPerShowcase)),
    );
    return showcases.filter(
      (showcase): showcase is CatalogShowcase => showcase !== null,
    );
  } catch (error) {
    console.error('Каталог временно недоступен', error);
    return [];
  }
}
