import { proxyPublicCatalog } from '@/shared/api/proxyPublicCatalog';
export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  return proxyPublicCatalog(request, `product${new URL(request.url).search}`);
}
