import { proxyAdmin } from '@/shared/api/proxyAdmin';

export const dynamic = 'force-dynamic';
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyAdmin(request, `attribute-definitions/${encodeURIComponent(id)}`);
}
export const DELETE = PATCH;
