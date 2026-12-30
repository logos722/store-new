import { proxyAdmin } from '@/shared/api/proxyAdmin';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
  return proxyAdmin(request, 'session');
}

export function DELETE(request: Request) {
  return proxyAdmin(request, 'session');
}
