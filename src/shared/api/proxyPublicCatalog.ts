import { getApiUrl } from '@/shared/utils/getApiUrl';

/** Local development proxy; production sends /api directly to Express. */
export async function proxyPublicCatalog(request: Request, path: string) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  try {
    const upstream = await fetch(`${getApiUrl()}/api/${path}`, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
    });
    for (const name of [
      'Cache-Control',
      'Content-Type',
      'X-Catalog-Version',
      'X-Catalog-Contract-Version',
      'X-Page',
      'X-Limit',
      'X-Total',
      'X-Total-Pages',
    ]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    const body = await upstream.text();
    // A broken successful JSON response must not be cached or look like an empty catalog.
    if (upstream.ok) JSON.parse(body);
    return new Response(body, {
      status: upstream.status,
      headers,
    });
  } catch {
    return Response.json(
      { error: 'Каталог временно недоступен' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
