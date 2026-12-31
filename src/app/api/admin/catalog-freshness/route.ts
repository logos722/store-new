import { proxyAdmin } from '@/shared/api/proxyAdmin';
export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  return proxyAdmin(request, 'catalog-freshness');
}
