import { AdminApiError } from './adminSession';

export interface CatalogFreshness {
  invalidation: 'pending' | 'complete';
  pending: {
    erp: number;
    references: number;
    publications: number;
    imports: number;
  };
}

export async function loadCatalogFreshness(
  signal: AbortSignal,
): Promise<CatalogFreshness> {
  const response = await fetch('/api/admin/catalog-freshness', {
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });
  if (!response.ok)
    throw new AdminApiError(response.status, 'CATALOG_UNAVAILABLE');
  const data = await response.json();
  const keys = ['erp', 'references', 'publications', 'imports'] as const;
  if (
    data?.contractVersion !== 1 ||
    data.policy !== 'no-store' ||
    data.scope !== 'backend' ||
    !['pending', 'complete'].includes(data.invalidation) ||
    !data.pending ||
    keys.some(
      key => !Number.isSafeInteger(data.pending[key]) || data.pending[key] < 0,
    )
  )
    throw new AdminApiError(502, 'INVALID_RESPONSE');
  return { invalidation: data.invalidation, pending: data.pending };
}
