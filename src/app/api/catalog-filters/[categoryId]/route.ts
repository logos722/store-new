import { proxyPublicCatalog } from '@/shared/api/proxyPublicCatalog';
export const dynamic = 'force-dynamic';
export async function GET(
  request: Request,
  { params }: { params: Promise<{ categoryId: string }> },
) {
  const { categoryId } = await params;
  return proxyPublicCatalog(
    request,
    `catalog-filters/${encodeURIComponent(categoryId)}${new URL(request.url).search}`,
  );
}
