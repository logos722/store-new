import { parseOrderConfirmation, parseOrderRequest } from './orderContract';
import type { OrderConfirmation, OrderRequest } from './orderContract';

export const PENDING_ORDER_KEY = 'pending-order-submission';
export const ORDER_TIMEOUT_MS = 30_000;
export const UNCONFIRMED_ORDER_MESSAGE =
  'Результат отправки пока неизвестен. Корзина сохранена. Повторите отправку с теми же данными: будет использован прежний ключ заказа.';
const keyPattern =
  /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

export class OrderSubmissionError extends Error {
  constructor(
    message: string,
    public readonly uncertain = true,
  ) {
    super(message);
  }
}

export async function requestOrder(
  payload: unknown,
  key: string,
  fetcher: typeof fetch = fetch,
  timeoutMs = ORDER_TIMEOUT_MS,
): Promise<OrderConfirmation> {
  const body = JSON.stringify(parseOrderRequest(payload));
  try {
    const response = await fetcher('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body,
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    if (!response.ok) {
      const rejected = [400, 422, 429].includes(response.status);
      throw new OrderSubmissionError(
        response.status === 409
          ? 'Ключ уже связан с другим заказом. Корзина сохранена; свяжитесь с менеджером.'
          : rejected
            ? 'Заказ не принят. Проверьте данные и состав корзины или попробуйте позднее.'
            : UNCONFIRMED_ORDER_MESSAGE,
        !rejected,
      );
    }
    if (response.status !== 201) throw new Error('Unconfirmed POST');
    return parseOrderConfirmation(await response.json(), response.status);
  } catch (error) {
    if (error instanceof OrderSubmissionError) throw error;
    throw new OrderSubmissionError(UNCONFIRMED_ORDER_MESSAGE);
  }
}

export async function lookupOrder(
  key: string,
  fetcher: typeof fetch = fetch,
): Promise<OrderConfirmation | null> {
  try {
    const response = await fetcher('/api/orders/result', {
      headers: { 'Idempotency-Key': key },
      cache: 'no-store',
      signal: AbortSignal.timeout(ORDER_TIMEOUT_MS),
    });
    if (response.status === 404) return null;
    if (response.status !== 200) throw new Error('Lookup unavailable');
    return parseOrderConfirmation(await response.json(), response.status);
  } catch {
    throw new OrderSubmissionError(UNCONFIRMED_ORDER_MESSAGE);
  }
}

interface SubmissionDependencies {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  exclusive: (task: () => Promise<void>) => Promise<void>;
  send?: (payload: unknown, key: string) => Promise<OrderConfirmation>;
  lookup?: (key: string) => Promise<OrderConfirmation | null>;
  beforeNewOrder?: (request: OrderRequest) => Promise<void>;
}

// Persist key + request fingerprint, never contacts. A legacy marker has no recoverable key.
export function createOrderSubmitter({
  storage,
  exclusive,
  send = requestOrder,
  lookup = lookupOrder,
  beforeNewOrder,
}: SubmissionDependencies) {
  let busy = false;
  return async (
    payload: unknown,
    onConfirmed: (result: OrderConfirmation) => void,
  ) => {
    if (busy) throw new Error('Заказ уже отправляется.');
    busy = true;
    try {
      const request = parseOrderRequest(payload);
      const hash = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(JSON.stringify(request)),
      );
      const fingerprint = Array.from(new Uint8Array(hash), b =>
        b.toString(16).padStart(2, '0'),
      ).join('');
      await exclusive(async () => {
        let pending: { key: string; fingerprint: string };
        let resuming = false;
        try {
          const raw = storage.getItem(PENDING_ORDER_KEY);
          if (raw) {
            resuming = true;
            const parsed: unknown = JSON.parse(raw);
            if (
              typeof parsed !== 'object' ||
              parsed === null ||
              !('key' in parsed) ||
              typeof parsed.key !== 'string' ||
              !keyPattern.test(parsed.key) ||
              !('fingerprint' in parsed) ||
              typeof parsed.fingerprint !== 'string' ||
              !/^[a-f\d]{64}$/.test(parsed.fingerprint)
            )
              throw new OrderSubmissionError(
                'Старая или повреждённая попытка отправки. Сверьте результат с менеджером перед новым заказом.',
              );
            pending = { key: parsed.key, fingerprint: parsed.fingerprint };
          } else {
            // Catalog changes must never block lookup/replay of an existing attempt.
            try {
              await beforeNewOrder?.(request);
            } catch (error) {
              throw new OrderSubmissionError(
                error instanceof Error
                  ? error.message
                  : 'Не удалось проверить корзину.',
                false,
              );
            }
            pending = { key: crypto.randomUUID(), fingerprint };
            storage.setItem(PENDING_ORDER_KEY, JSON.stringify(pending));
          }
        } catch (error) {
          if (error instanceof OrderSubmissionError) throw error;
          throw new OrderSubmissionError(
            'Не удалось прочитать запись отправки. Корзина сохранена; свяжитесь с менеджером.',
          );
        }
        if (pending.fingerprint !== fingerprint)
          throw new OrderSubmissionError(
            'Есть незавершённый заказ. Верните прежний состав и контактные данные для безопасного повтора либо свяжитесь с менеджером.',
          );
        let result: OrderConfirmation;
        try {
          // 404 does not prove that the original POST cannot still save. Reuse its key.
          result =
            (resuming ? await lookup(pending.key) : null) ??
            (await send(request, pending.key));
          if (
            result.items.length !== request.items.length ||
            request.items.some(
              item =>
                !result.items.some(
                  line =>
                    line.id === item.id && line.quantity === item.quantity,
                ),
            )
          )
            throw new OrderSubmissionError(
              'Ответ не соответствует отправленному заказу. Корзина сохранена.',
            );
        } catch (error) {
          if (
            !resuming &&
            error instanceof OrderSubmissionError &&
            !error.uncertain
          )
            storage.removeItem(PENDING_ORDER_KEY);
          throw error;
        }
        onConfirmed(result);
        storage.removeItem(PENDING_ORDER_KEY);
      });
    } finally {
      busy = false;
    }
  };
}

export function createBrowserOrderSubmitter(
  beforeNewOrder?: SubmissionDependencies['beforeNewOrder'],
) {
  return createOrderSubmitter({
    storage: window.localStorage,
    beforeNewOrder,
    exclusive: async task => {
      if (!navigator.locks)
        throw new Error(
          'Для оформления заказа используйте современный браузер или свяжитесь с менеджером.',
        );
      await navigator.locks.request(
        'store-order-submission',
        { ifAvailable: true },
        async lock => {
          if (!lock)
            throw new Error('Заказ уже отправляется в другой вкладке.');
          await task();
        },
      );
    },
  });
}
