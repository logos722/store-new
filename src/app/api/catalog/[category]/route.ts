import { proxyPublicCatalog } from '@/shared/api/proxyPublicCatalog';
export const dynamic = 'force-dynamic';
export async function GET(
  request: Request,
  { params }: { params: Promise<{ category: string }> },
) {
  const { category } = await params;
  return proxyPublicCatalog(
    request,
    `catalog/${encodeURIComponent(category)}${new URL(request.url).search}`,
  );
}
