import { proxyPublicCatalog } from '@/shared/api/proxyPublicCatalog';
export const dynamic = 'force-dynamic';
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return proxyPublicCatalog(
    request,
    `product/${encodeURIComponent(id)}${new URL(request.url).search}`,
  );
}
