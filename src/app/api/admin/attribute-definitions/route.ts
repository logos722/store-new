import { proxyAdmin } from '@/shared/api/proxyAdmin';

export const dynamic = 'force-dynamic';
export const GET = (request: Request) =>
  proxyAdmin(request, 'attribute-definitions');
export const POST = GET;
