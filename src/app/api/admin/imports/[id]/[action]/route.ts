import { proxyAdmin } from '@/shared/api/proxyAdmin';
export const dynamic = 'force-dynamic';
async function handle(
  request: Request,
  context: { params: Promise<{ id: string; action: string }> },
) {
  const { id, action } = await context.params;
  const allowed =
    request.method === 'GET'
      ? ['report']
      : ['review', 'apply', 'cancel', 'recalculate'];
  if (!allowed.includes(action))
    return Response.json(
      { error: { code: 'NOT_FOUND' } },
      {
        status: 404,
        headers: {
          'Cache-Control': 'private, no-store',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      },
    );
  return proxyAdmin(request, `imports/${encodeURIComponent(id)}/${action}`);
}
export const GET = handle;
export const POST = handle;
