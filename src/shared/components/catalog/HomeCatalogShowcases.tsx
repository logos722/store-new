'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CatalogShowcase } from '@/types/catalog';
import { fetchCatalogTree, type CatalogTree } from '@/shared/api/catalogTree';
import { parseProductPage } from '@/shared/api/parseProduct';
import { catalogQueryOptions } from '@/shared/api/catalogFreshness';
import { useCatalogTree } from '@/shared/hooks/useCatalogTree';
import CatalogShowcaseList from './CatalogShowcaseList';

export default function HomeCatalogShowcases({
  showcases,
  initialTree,
}: {
  showcases: CatalogShowcase[];
  initialTree?: CatalogTree;
}) {
  const tree = useCatalogTree(initialTree);
  const client = useQueryClient();
  // Header may create the shared tree query before this SSR initialData arrives.
  const currentTree = tree.data ?? initialTree;
  const query = useQuery({
    ...catalogQueryOptions,
    queryKey: ['showcase', 'home', currentTree?.catalogVersion],
    enabled: Boolean(currentTree),
    initialData:
      initialTree &&
      currentTree?.catalogVersion === initialTree.catalogVersion &&
      showcases.every(
        showcase =>
          !showcase.catalogVersion ||
          showcase.catalogVersion === initialTree.catalogVersion,
      )
        ? showcases
        : undefined,
    queryFn: async ({ signal }) =>
      Promise.all(
        (currentTree?.categories || [])
          .filter(node => node.parentId === null)
          .map(async node => {
            const response = await fetch(
              `/api/catalog/${encodeURIComponent(node.id)}?page=1&limit=4`,
              {
                cache: 'no-store',
                signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
              },
            );
            if (!response.ok) throw new Error('Не удалось обновить витрины');
            const page = parseProductPage(await response.json());
            if (
              page.catalogVersion &&
              page.catalogVersion !== currentTree?.catalogVersion
            ) {
              const updatedTree = await fetchCatalogTree('', signal);
              client.setQueryData(['catalog-tree'], updatedTree);
              throw new Error(
                'Каталог обновился. Загружаем витрины новой версии.',
              );
            }
            return {
              categoryId: node.id,
              slug: node.slug,
              title: node.name,
              products: page.products,
              totalProducts: page.total,
            };
          }),
      ),
  });
  return (
    <CatalogShowcaseList
      showcases={query.data || []}
      isLoading={query.isPending || (!currentTree && tree.isPending)}
      error={
        tree.isError || query.isError
          ? 'Не удалось обновить каталог. Повторите загрузку.'
          : null
      }
    />
  );
}
