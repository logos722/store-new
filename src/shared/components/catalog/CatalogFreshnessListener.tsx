'use client';
import { useEffect } from 'react';
import { focusManager, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { subscribeCatalogChanges } from '@/shared/api/catalogFreshness';

export default function CatalogFreshnessListener() {
  const client = useQueryClient();
  const router = useRouter();
  useEffect(() => {
    focusManager.setEventListener(handleFocus => {
      const onFocus = () => handleFocus();
      const onVisibility = () => handleFocus();
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onVisibility);
      return () => {
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    });
  }, []);
  useEffect(
    () =>
      subscribeCatalogChanges(() => {
        void client.invalidateQueries({
          predicate: query =>
            [
              'catalog-tree',
              'catalog',
              'search',
              'product',
              'showcase',
            ].includes(String(query.queryKey[0])),
        });
        router.refresh();
      }),
    [client, router],
  );
  return null;
}
