import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const orderId = '507f1f77bcf86cd799439011';
const key = 'f73c511e-8ee8-44c5-874d-b4781cb577b4';
const savedOrder = {
  success: true,
  orderId,
  total: 37.5,
  currency: 'RUB',
  items: [
    {
      id: 'fixture',
      name: 'Товар',
      price: 12.5,
      quantity: 3,
      lineTotal: 37.5,
      image: '',
      unit: 'шт',
      stock: 99,
      availability: 'available',
    },
  ],
  notification: { status: 'pending' },
};
let scenario = { status: 201, body: JSON.stringify(savedOrder) };
let received;
let calls = 0;
const backend = createServer(async (req, res) => {
  calls++;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  received = chunks.length
    ? JSON.parse(Buffer.concat(chunks).toString())
    : null;
  assert.equal(req.headers['idempotency-key'], key);
  assert.ok(['/api/orders', '/api/orders/result'].includes(req.url));
  if (scenario.timeout) return; // Real proxy timeout, no external traffic.
  res
    .writeHead(scenario.status, { 'Content-Type': 'application/json' })
    .end(scenario.body);
});
await new Promise(resolve => backend.listen(0, '127.0.0.1', resolve));
const probe = createServer();
await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const baseUrl = `http://127.0.0.1:${port}`;
const next = spawn(
  process.execPath,
  [
    'node_modules/next/dist/bin/next',
    'start',
    '-H',
    '127.0.0.1',
    '-p',
    String(port),
  ],
  {
    env: {
      ...process.env,
      API_BASE_URL: `http://127.0.0.1:${backend.address().port}`,
      NEXT_TELEMETRY_DISABLED: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  },
);
let output = '';
next.stdout.on('data', data => {
  output += data;
});
next.stderr.on('data', data => {
  output += data;
});
const payload = {
  items: [
    { id: 'fixture', name: 'Товар', price: 12.5, quantity: 3, stock: 99 },
  ],
  total: 3,
  totalPrice: 3,
  customerInfo: {
    email: 'test@example.com',
    name: 'Тест',
    phone: '79001234567',
    city: 'Москва',
    privacyConsent: true,
  },
};
const post = body =>
  fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body,
    signal: AbortSignal.timeout(35_000),
  });
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (next.exitCode !== null) throw new Error(output);
    try {
      if (
        (
          await fetch(`${baseUrl}/health`, {
            signal: AbortSignal.timeout(1000),
          })
        ).ok
      ) {
        ready = true;
        break;
      }
    } catch {
      /* Wait for port. */
    }
    await delay(250);
  }
  assert.ok(ready, output);
  for (const path of ['/contact', '/feedback']) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.doesNotMatch(
      html,
      /<form\b|<textarea\b|name="(?:имя|email|телефон|сообщение)"/i,
    );
    assert.match(html, /href="mailto:j-k70@mail.ru"/);
    assert.match(html, /href="tel:\+79054957878"/);
    assert.match(html, /Отправка сообщений на сайте пока недоступна/);
    console.log(
      `PASS ${path}: honest contact options, no form or query-string submission`,
    );
  }
  for (const body of [
    '{',
    '{}',
    JSON.stringify({
      ...payload,
      customerInfo: { ...payload.customerInfo, privacyConsent: false },
    }),
  ]) {
    assert.equal((await post(body)).status, 400);
  }
  assert.equal(calls, 0, 'invalid input must not reach Express');
  for (const fixture of [
    { status: 201, body: JSON.stringify(savedOrder), expected: 201 },
    {
      status: 201,
      body: JSON.stringify({
        ...savedOrder,
        notification: { status: 'retry' },
      }),
      expected: 201,
      warning: true,
    },
    { status: 201, body: '{}', expected: 502 },
    { status: 201, body: '<html>Error</html>', expected: 502 },
    { status: 200, body: JSON.stringify(savedOrder), expected: 502 },
    { status: 202, body: JSON.stringify(savedOrder), expected: 502 },
    { status: 400, body: '{}', expected: 400 },
    { status: 429, body: 'Too many requests', expected: 429 },
    { status: 503, body: '{}', expected: 503 },
    { timeout: true, expected: 504 },
  ]) {
    scenario = fixture;
    const before = calls;
    const response = await post(JSON.stringify(payload));
    assert.equal(response.status, fixture.expected);
    const result = await response.json();
    assert.equal(calls, before + 1, 'proxy must not retry POST');
    assert.equal(received.total, undefined);
    assert.deepEqual(received.items, [{ id: 'fixture', quantity: 3 }]);
    assert.equal(received.items[0].stock, undefined);
    assert.equal(received.totalPrice, undefined);
    if (fixture.expected === 201) {
      assert.equal(result.orderId, orderId);
      assert.equal(
        result.notification.status === 'retry',
        Boolean(fixture.warning),
      );
      assert.equal(result.total, 37.5);
    } else assert.equal(result.orderId, undefined);
    console.log(
      `PASS orders: ${fixture.timeout ? 'timeout' : `${fixture.status} ${fixture.body}`} -> ${response.status}`,
    );
  }
  scenario = { status: 200, body: JSON.stringify(savedOrder) };
  const lookup = await fetch(`${baseUrl}/api/orders/result`, {
    headers: { 'Idempotency-Key': key },
  });
  assert.equal(lookup.status, 200);
  assert.equal((await lookup.json()).orderId, orderId);
  assert.equal(lookup.headers.get('cache-control'), 'no-store');
} finally {
  const exited = once(next, 'exit');
  if (next.exitCode === null) {
    next.kill();
    await exited;
  }
  backend.closeAllConnections();
  await new Promise(resolve => backend.close(resolve));
}
