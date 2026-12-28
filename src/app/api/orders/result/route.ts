import { proxyOrder } from '@/shared/api/proxyOrder';
export const GET = (request: Request) => proxyOrder(request, true);
