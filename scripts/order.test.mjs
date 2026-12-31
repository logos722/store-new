import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

// Execute the real TypeScript boundary/coordinator without adding a second test runtime.
const modules = new Map();
function loadTs(file) {
  if (modules.has(file)) return modules.get(file);
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  modules.set(file, exports);
  new Function('require', 'exports', outputText)(
    name => loadTs(resolve(dirname(file), `${name}.ts`)),
    exports,
  );
  return exports;
}
const { parseOrderRequest, parseOrderConfirmation } = loadTs(
  resolve('src/shared/api/orderContract.ts'),
);
const {
  requestOrder,
  createOrderSubmitter,
  OrderSubmissionError,
  PENDING_ORDER_KEY,
} = loadTs(resolve('src/shared/api/submitOrder.ts'));

const key = 'f73c511e-8ee8-44c5-874d-b4781cb577b4';
const orderId = '507f1f77bcf86cd799439011';
const payload = {
  items: [{ id: 'one', name: 'Old name', price: 1, quantity: 1.5 }],
  total: 1,
  customerInfo: {
    email: 'test@example.com',
    name: 'Иван',
    phone: '79001234567',
    city: 'Москва',
    privacyConsent: true,
  },
};
const server = {
  success: true,
  orderId,
  total: 18.53,
  currency: 'RUB',
  items: [
    {
      id: 'one',
      name: 'Server name',
      price: 12.35,
      quantity: 1.5,
      lineTotal: 18.53,
      image: '',
      unit: 'м',
      stock: 0,
      availability: 'on_request',
    },
  ],
  notification: { status: 'pending' },
};
const confirmation = parseOrderConfirmation(server, 201);
function setup(send = async () => confirmation, lookup = async () => null) {
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
  const options = { storage, exclusive: task => task(), send, lookup };
  return { data, options, submit: createOrderSubmitter(options) };
}

test('catalog preflight failure creates no pending marker and never sends', async () => {
  const { data, options } = setup(async () => {
    assert.fail('must not POST');
  });
  const submit = createOrderSubmitter({
    ...options,
    beforeNewOrder: async () => {
      throw new Error('Catalog unavailable');
    },
  });
  await assert.rejects(
    submit(payload, () => assert.fail('must not confirm')),
    /Catalog unavailable/,
  );
  assert.equal(data.size, 0);
});

test('catalog preflight is skipped on lost response lookup and same-key replay', async () => {
  for (const lookup of [async () => confirmation, async () => null]) {
    const { data, options } = setup(async (_payload, attemptKey) => {
      assert.equal(attemptKey, key);
      return confirmation;
    }, lookup);
    const fingerprint = Buffer.from(
      await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(JSON.stringify(parseOrderRequest(payload))),
      ),
    ).toString('hex');
    data.set(PENDING_ORDER_KEY, JSON.stringify({ key, fingerprint }));
    let confirmed = false;
    const submit = createOrderSubmitter({
      ...options,
      beforeNewOrder: async () => {
        assert.fail('catalog must not block replay');
      },
    });
    await submit(payload, () => {
      confirmed = true;
    });
    assert.equal(confirmed, true);
    assert.equal(data.size, 0);
  }
});
test('request sends ids/quantities only; server snapshot and line totals validate', () => {
  assert.deepEqual(parseOrderRequest(payload).items, [
    { id: 'one', quantity: 1.5 },
  ]);
  assert.equal(parseOrderRequest(payload).total, undefined);
  assert.equal(confirmation.total, 18.53);
  for (const quantity of [-1, 0, NaN, Infinity, 0.0001, 1e-10, 1000001])
    assert.throws(() =>
      parseOrderRequest({ ...payload, items: [{ id: 'one', quantity }] }),
    );
  for (const body of [
    {},
    null,
    { orderId },
    { ...server, total: 10 },
    { ...server, success: false },
    { ...server, items: [] },
  ])
    assert.throws(() => parseOrderConfirmation(body, 201));
  for (const status of [202, 204, 400, 500])
    assert.throws(() => parseOrderConfirmation(server, status));
});
test('POST forwards durable UUID, ignores client price, and accepts changed server price', async () => {
  const result = await requestOrder(payload, key, async (_url, init) => {
    assert.equal(init.headers['Idempotency-Key'], key);
    assert.deepEqual(JSON.parse(init.body).items, [
      { id: 'one', quantity: 1.5 },
    ]);
    return new Response(JSON.stringify(server), { status: 201 });
  });
  assert.equal(result.items[0].price, 12.35);
});
for (const fixture of [
  { status: 201, body: '{}' },
  { status: 201, body: '<html>' },
  { status: 400, body: '{}' },
  { status: 422, body: '{}' },
  { status: 503, body: '{}' },
]) {
  test(`${fixture.status} ${fixture.body} preserves cart and emits no purchase`, async () => {
    const { submit } = setup((body, key) =>
      requestOrder(
        body,
        key,
        async () => new Response(fixture.body, { status: fixture.status }),
      ),
    );
    let completed = 0;
    await assert.rejects(
      submit(payload, () => {
        completed++;
      }),
    );
    assert.equal(completed, 0);
  });
}
test('timeout/reload reuses original key after lookup404; no contacts persisted', async () => {
  const keys = [];
  let fail = true;
  const { submit, options, data } = setup(async (_body, key) => {
    keys.push(key);
    if (fail) throw new OrderSubmissionError('timeout');
    return confirmation;
  });
  await assert.rejects(submit(payload, () => {}));
  assert.doesNotMatch(
    data.get(PENDING_ORDER_KEY),
    /Иван|example|7900|Old name/,
  );
  fail = false;
  let completed = 0;
  await createOrderSubmitter(options)(payload, () => {
    completed++;
  });
  assert.equal(completed, 1);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
  assert.equal(data.size, 0);
});
test('lookup recovers saved order without POST; changed payload and legacy marker cannot create new key', async () => {
  let sends = 0;
  const { submit, options, data } = setup(
    async () => {
      sends++;
      throw new OrderSubmissionError('lost');
    },
    async () => confirmation,
  );
  await assert.rejects(submit(payload, () => {}));
  await assert.rejects(
    createOrderSubmitter(options)(
      { ...payload, items: [{ id: 'one', quantity: 2 }] },
      () => {},
    ),
  );
  assert.equal(sends, 1);
  let confirmed = 0;
  await createOrderSubmitter(options)(payload, () => {
    confirmed++;
  });
  assert.equal(confirmed, 1);
  assert.equal(sends, 1);
  data.set(PENDING_ORDER_KEY, JSON.stringify({ startedAt: 'legacy' }));
  await assert.rejects(createOrderSubmitter(options)(payload, () => {}));
  assert.equal(sends, 1);
});
test('double click submits once; failed local completion retains recoverable key', async () => {
  let finish;
  let calls = 0;
  const { submit, data } = setup(async () => {
    calls++;
    return new Promise(resolve => {
      finish = resolve;
    });
  });
  const first = submit(payload, () => {
    throw new Error('completion failed');
  });
  await assert.rejects(
    submit(payload, () => {}),
    /уже отправляется/,
  );
  while (!finish) await new Promise(resolve => setImmediate(resolve));
  finish(confirmation);
  await assert.rejects(first);
  assert.equal(calls, 1);
  assert.ok(data.has(PENDING_ORDER_KEY));
});
test('storage/lock failure prevents POST; first definitive rejection releases marker', async () => {
  let calls = 0;
  const { options } = setup(async () => {
    calls++;
    throw new OrderSubmissionError('rejected', false);
  });
  await assert.rejects(
    createOrderSubmitter({
      ...options,
      storage: {
        getItem() {
          throw new Error();
        },
      },
    })(payload, () => {}),
  );
  await assert.rejects(
    createOrderSubmitter({
      ...options,
      exclusive: async () => {
        throw new Error();
      },
    })(payload, () => {}),
  );
  assert.equal(calls, 0);
  const rejected = setup(options.send);
  await assert.rejects(rejected.submit(payload, () => {}));
  assert.equal(rejected.data.size, 0);
});

test('failed notification still confirms the saved order for POST and lookup', async () => {
  const failed = { ...server, notification: { status: 'failed' } };
  for (const status of [200, 201]) {
    const result = parseOrderConfirmation(failed, status);
    assert.equal(result.orderId, orderId);
    assert.equal(result.notificationWarning, true);
  }
  const result = await requestOrder(
    payload,
    key,
    async () => new Response(JSON.stringify(failed), { status: 201 }),
  );
  assert.equal(result.notification.status, 'failed');
});
