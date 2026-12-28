import { getApiUrl } from '@/shared/utils/getApiUrl';
import {
  parseOrderConfirmation,
  parseOrderRequest,
} from '@/shared/api/orderContract';
import { NextResponse } from 'next/server';

const headers = { 'Cache-Control': 'no-store' };
const keyPattern =
  /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
// Local proxy; production /api/ is routed directly to Express.
export async function proxyOrder(request: Request, lookup: boolean) {
  const key = request.headers.get('Idempotency-Key');
  if (!key || !keyPattern.test(key))
    return NextResponse.json(
      { error: 'INVALID_IDEMPOTENCY_KEY' },
      { status: 400, headers },
    );
  let payload;
  if (!lookup) {
    try {
      payload = parseOrderRequest(await request.json());
    } catch {
      return NextResponse.json(
        { error: 'INVALID_ORDER' },
        { status: 400, headers },
      );
    }
  }
  try {
    const response = await fetch(
      `${getApiUrl()}/api/orders${lookup ? '/result' : ''}`,
      {
        method: lookup ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        ...(lookup ? {} : { body: JSON.stringify(payload) }),
        cache: 'no-store',
        signal: AbortSignal.timeout(25_000),
      },
    );
    if (!response.ok)
      return NextResponse.json(
        { error: 'Order not confirmed' },
        { status: response.status, headers },
      );
    if (response.status !== (lookup ? 200 : 201))
      throw new Error('Invalid confirmation status');
    const result = parseOrderConfirmation(
      await response.json(),
      response.status,
    );
    return NextResponse.json(
      { ...result, success: true },
      { status: lookup ? 200 : 201, headers },
    );
  } catch (error) {
    return NextResponse.json(
      { error: 'Order not confirmed' },
      {
        status:
          error instanceof Error && error.name === 'TimeoutError' ? 504 : 502,
        headers,
      },
    );
  }
}
