import { proxyPublicCatalog } from '@/shared/api/proxyPublicCatalog';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  return proxyPublicCatalog(request, 'catalog-tree');
}
