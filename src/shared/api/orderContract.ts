import type { OrderFormData } from '@/types/order';

export interface OrderRequest {
  items: {
    id: string;
    quantity: number;
  }[];
  customerInfo: OrderFormData;
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const money = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0 &&
  Number.isSafeInteger(Math.round(value * 100)) &&
  Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max;

/** Server resolves product snapshots and money; only ids/quantities cross this boundary. */
export function parseOrderRequest(value: unknown): OrderRequest {
  if (
    !record(value) ||
    !Array.isArray(value.items) ||
    !value.items.length ||
    value.items.length > 200
  ) {
    throw new Error('Некорректный состав заказа.');
  }
  const items = value.items.map(item => {
    if (
      !record(item) ||
      !text(item.id, 200) ||
      typeof item.quantity !== 'number' ||
      !Number.isFinite(item.quantity) ||
      item.quantity < 0.001 ||
      item.quantity > 1_000_000 ||
      Math.abs(item.quantity * 1000 - Math.round(item.quantity * 1000)) > 1e-6
    ) {
      throw new Error('Некорректная цена или количество товара.');
    }
    return {
      id: item.id.trim(),
      quantity: Math.round(item.quantity * 1000) / 1000,
    };
  });
  items.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (new Set(items.map(item => item.id)).size !== items.length)
    throw new Error('Повторяющийся товар в заказе.');
  const info = value.customerInfo;
  if (
    !record(info) ||
    !text(info.email, 254) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(info.email) ||
    !text(info.name, 200) ||
    info.name.trim().length < 2 ||
    !text(info.phone, 30) ||
    !/^\d{10,15}$/.test(info.phone) ||
    !text(info.city, 200) ||
    info.city.trim().length < 2 ||
    info.privacyConsent !== true ||
    (info.comment !== undefined &&
      (typeof info.comment !== 'string' || info.comment.length > 500))
  ) {
    throw new Error(
      'Проверьте контактные данные и согласие на обработку данных.',
    );
  }
  return {
    items,
    customerInfo: {
      email: info.email.trim(),
      name: info.name.trim(),
      phone: info.phone,
      city: info.city.trim(),
      privacyConsent: true,
      comment: typeof info.comment === 'string' ? info.comment.trim() : '',
    },
  };
}

export interface OrderConfirmation {
  orderId: string;
  notificationWarning: boolean;
  total: number;
  currency: 'RUB';
  items: {
    id: string;
    name: string;
    price: number;
    quantity: number;
    lineTotal: number;
    image: string;
    unit: string;
    stock: number | null;
    availability: 'available' | 'on_request' | 'unknown';
  }[];
  notification: { status: 'pending' | 'sending' | 'retry' | 'sent' | 'failed' };
}

/** POST is 201, lookup is 200; both must carry a complete server snapshot. */
export function parseOrderConfirmation(
  value: unknown,
  status: number,
): OrderConfirmation {
  if (
    ![200, 201].includes(status) ||
    !record(value) ||
    typeof value.orderId !== 'string' ||
    !/^[a-f\d]{24}$/i.test(value.orderId) ||
    value.success === false ||
    value.error ||
    value.success !== true ||
    value.currency !== 'RUB' ||
    !money(value.total) ||
    typeof value.total !== 'number' ||
    !Number.isFinite(value.total) ||
    value.total < 0 ||
    !Array.isArray(value.items) ||
    !value.items.length ||
    value.items.length > 200 ||
    !record(value.notification) ||
    typeof value.notification.status !== 'string' ||
    !['pending', 'sending', 'retry', 'sent', 'failed'].includes(
      String(value.notification.status),
    )
  ) {
    throw new Error('Сервер не подтвердил создание заказа.');
  }
  const items = value.items.map(item => {
    if (
      !record(item) ||
      !text(item.id, 200) ||
      !text(item.name, 1000) ||
      typeof item.price !== 'number' ||
      !Number.isFinite(item.price) ||
      item.price < 0 ||
      typeof item.quantity !== 'number' ||
      !Number.isFinite(item.quantity) ||
      item.quantity < 0.001 ||
      typeof item.lineTotal !== 'number' ||
      !Number.isFinite(item.lineTotal) ||
      item.lineTotal < 0 ||
      !money(item.price) ||
      !money(item.lineTotal) ||
      item.quantity > 1_000_000 ||
      Math.abs(item.quantity * 1000 - Math.round(item.quantity * 1000)) >
        1e-6 ||
      typeof item.availability !== 'string' ||
      typeof item.image !== 'string' ||
      typeof item.unit !== 'string' ||
      !(
        item.stock === null ||
        (typeof item.stock === 'number' && Number.isFinite(item.stock))
      ) ||
      !['available', 'on_request', 'unknown'].includes(
        String(item.availability),
      )
    )
      throw new Error('Некорректный состав подтверждённого заказа.');
    const expectedMinor = Number(
      (BigInt(Math.round(item.price * 100)) *
        BigInt(Math.round(item.quantity * 1000)) +
        BigInt(500)) /
        BigInt(1000),
    );
    if (expectedMinor !== Math.round(item.lineTotal * 100))
      throw new Error('Некорректная сумма строки заказа.');
    return {
      id: item.id,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
      image: item.image,
      unit: item.unit,
      stock: typeof item.stock === 'number' ? item.stock : null,
      availability:
        item.availability as OrderConfirmation['items'][number]['availability'],
    };
  });
  const cents = (n: number) => Math.round(n * 100);
  if (
    items.reduce((sum, item) => sum + cents(item.lineTotal), 0) !==
      cents(value.total) ||
    new Set(items.map(item => item.id)).size !== items.length
  )
    throw new Error('Некорректная сумма подтверждённого заказа.');
  return {
    orderId: value.orderId,
    notificationWarning: ['retry', 'failed'].includes(
      value.notification.status,
    ),
    total: value.total,
    currency: 'RUB',
    items,
    notification: {
      status: value.notification
        .status as OrderConfirmation['notification']['status'],
    },
  };
}
