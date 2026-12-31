import { proxyAdmin } from '@/shared/api/proxyAdmin';

export const dynamic = 'force-dynamic';
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyAdmin(request, `products/${encodeURIComponent(id)}`);
}
export const PATCH = GET;
