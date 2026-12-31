import { getApiUrl } from '@/shared/utils/getApiUrl';

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

// Development transport only. Production Nginx sends /api/ straight to Express.
type AdminEndpoint =
  | 'catalog-freshness'
  | 'me'
  | 'session'
  | 'categories'
  | 'attribute-definitions'
  | 'imports'
  | `imports/${string}`
  | 'products'
  | 'media'
  | `products/${string}`
  | `media/${string}/preview`
  | `categories/${string}`
  | `attribute-definitions/${string}`;

export async function proxyAdmin(request: Request, endpoint: AdminEndpoint) {
  const headers = new Headers();
  for (const name of [
    'Cookie',
    'Origin',
    'X-CSRF-Token',
    'Content-Type',
    'Sec-Fetch-Site',
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  try {
    const query = new URL(request.url).search;
    const upstream = await fetch(
      `${getApiUrl()}/api/admin/${endpoint}${query}`,
      {
        method: request.method,
        headers,
        ...(['POST', 'PATCH', 'DELETE'].includes(request.method)
          ? { body: request.body, duplex: 'half' as const }
          : {}),
        cache: 'no-store',
        redirect: 'manual',
        signal: AbortSignal.any([
          request.signal,
          AbortSignal.timeout(
            endpoint.startsWith('imports') && request.method === 'POST'
              ? 660_000
              : endpoint === 'media'
                ? 45_000
                : 15_000,
          ),
        ]),
      },
    );
    if (upstream.status >= 300 && upstream.status < 400)
      throw new Error('Unexpected upstream redirect');
    const responseHeaders = new Headers(privateHeaders);
    for (const name of ['Content-Type', 'Retry-After']) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    for (const cookie of upstream.headers.getSetCookie())
      responseHeaders.append('Set-Cookie', cookie);
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    return Response.json(
      { error: { code: 'GATEWAY_ERROR', message: 'Staff API unavailable' } },
      {
        status:
          error instanceof Error && error.name === 'TimeoutError' ? 504 : 502,
        headers: privateHeaders,
      },
    );
  }
}
