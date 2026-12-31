import { proxyAdmin } from '@/shared/api/proxyAdmin';

export const dynamic = 'force-dynamic';
export const POST = (request: Request) => proxyAdmin(request, 'media');
