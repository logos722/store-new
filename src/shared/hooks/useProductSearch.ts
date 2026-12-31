'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { parseProductSearchResponse } from '@/shared/api/parseProduct';
import { catalogQueryOptions } from '@/shared/api/catalogFreshness';
import { fetchCatalogTree } from '@/shared/api/catalogTree';

export function useProductSearch(
  query: string,
  version: string,
  enabled: boolean,
) {
  const client = useQueryClient();
  return useQuery({
    ...catalogQueryOptions,
    queryKey: ['search', query.trim(), version],
    enabled: enabled && Boolean(query.trim()),
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `/api/search?query=${encodeURIComponent(query.trim())}`,
        {
          cache: 'no-store',
          signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
        },
      );
      if (!response.ok) throw new Error(`Ошибка поиска: ${response.status}`);
      const data = parseProductSearchResponse(await response.json());
      if (data.catalogVersion && data.catalogVersion !== version) {
        client.setQueryData(
          ['catalog-tree'],
          await fetchCatalogTree('', signal),
        );
        throw new Error('Каталог обновился. Повторяем поиск по новой версии.');
      }
      return data.results;
    },
  });
}
