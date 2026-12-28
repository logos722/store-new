import { proxyOrder } from '@/shared/api/proxyOrder';
export const POST = (request: Request) => proxyOrder(request, false);
