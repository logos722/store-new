'use client';
import { useQuery } from '@tanstack/react-query';
import { CatalogTree, fetchCatalogTree } from '@/shared/api/catalogTree';

export function useCatalogTree(initialData?: CatalogTree) {
  return useQuery({
    queryKey: ['catalog-tree'],
    queryFn: ({ signal }) => fetchCatalogTree('', signal),
    initialData,
    staleTime: 0,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
}
