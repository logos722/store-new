'use client';
import { catalogQueryOptions } from '@/shared/api/catalogFreshness';
import { useQuery } from '@tanstack/react-query';
import { CatalogTree, fetchCatalogTree } from '@/shared/api/catalogTree';

export function useCatalogTree(initialData?: CatalogTree) {
  return useQuery({
    queryKey: ['catalog-tree'],
    queryFn: ({ signal }) => fetchCatalogTree('', signal),
    initialData,
    ...catalogQueryOptions,
  });
}
