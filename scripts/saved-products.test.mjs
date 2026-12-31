import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { test, beforeEach } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const modules = new Map();
function load(file) {
  file = resolve(file);
  if (modules.has(file)) return modules.get(file);
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  modules.set(file, exports);
  new Function('require', 'exports', outputText)(name => {
    if (name.startsWith('@/')) return load(`src/${name.slice(2)}.ts`);
    if (name.startsWith('.')) return load(resolve(dirname(file), `${name}.ts`));
    return require(name);
  }, exports);
  return exports;
}
const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
const { useCartStore: cart } = load('src/stores/useCartStore.ts');
const { useFavoritesStore: favorites } = load(
  'src/stores/useFavoritesStore.ts',
);
const { refreshSavedProducts, prepareNewCartOrder } = load(
  'src/shared/api/refreshSavedProducts.ts',
);
const product = {
  id: 'one',
  name: 'Old name',
  price: 10,
  stock: 1,
  quantity: 3,
  image: '/Placeholred_One.webp',
  category: '',
  description: '',
};
const response = (overrides = {}) =>
  Response.json({ ...product, ...overrides });

beforeEach(() => {
  cart.setState({ items: [{ ...product }] });
  favorites.setState({ products: [{ ...product }], ids: ['one'] });
  globalThis.fetch = async () => response();
});

test('legacy persisted cart/favorites refresh by encoded ID and preserve requested quantity', async () => {
  storage.set(
    'cart-storage',
    JSON.stringify({ state: { items: [product] }, version: 0 }),
  );
  storage.set(
    'favorites-storage',
    JSON.stringify({
      state: { products: [product], ids: ['one'] },
      version: 0,
    }),
  );
  await cart.persist.rehydrate();
  await favorites.persist.rehydrate();
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/product/one');
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal);
    return response({
      price: 20,
      stock: 0,
      name: 'New name',
      canPurchase: true,
    });
  };
  await refreshSavedProducts('cart');
  const item = cart.getState().items[0];
  assert.equal(item.quantity, 3);
  assert.equal(item.stock, 0);
  assert.equal(item.name, 'New name');
  assert.equal(item.previousPrice, 10);
  assert.equal(cart.getState().totalPrice(), 60);
  assert.equal(favorites.getState().products[0].price, 20);
  assert.deepEqual(favorites.getState().ids, ['one']);
  await refreshSavedProducts('favorites');
  assert.equal(cart.getState().items[0].previousPrice, 10);
});

for (const missing of [false, true]) {
  test(`${missing ? '404' : 'ERP missing'} retains unavailable removable rows and excludes their totals`, async () => {
    globalThis.fetch = async () =>
      missing
        ? new Response('', { status: 404 })
        : response({
            price: null,
            stock: null,
            canPurchase: false,
            reason: 'ERP_MISSING',
            availability: 'unavailable',
          });
    await refreshSavedProducts('favorites');
    const item = cart.getState().items[0];
    assert.equal(item.canPurchase, false);
    assert.equal(item.price, null);
    assert.equal(item.quantity, 3);
    assert.equal(cart.getState().totalPrice(), 0);
    assert.equal(favorites.getState().products[0].canPurchase, false);
    cart.getState().updateQuantity('one', 5);
    cart.getState().addItem(product);
    assert.equal(cart.getState().items[0].quantity, 3);
    cart.getState().removeItem('one');
    favorites.getState().removeFavorite('one');
    assert.deepEqual(cart.getState().items, []);
    assert.deepEqual(favorites.getState().ids, []);
  });
}

for (const [name, fetcher] of [
  ['503', async () => new Response('', { status: 503 })],
  [
    'timeout',
    async () => {
      throw new DOMException('timeout', 'TimeoutError');
    },
  ],
  ['invalid JSON', async () => new Response('<html>')],
  ['invalid product', async () => Response.json({})],
  ['different ID', async () => response({ id: 'other' })],
]) {
  test(`${name} preserves saved data and prevents a new order`, async () => {
    globalThis.fetch = fetcher;
    await assert.rejects(
      prepareNewCartOrder({ items: [{ id: 'one', quantity: 3 }] }),
      /Не удалось обновить/,
    );
    assert.deepEqual(cart.getState().items, [product]);
    assert.deepEqual(favorites.getState().products, [product]);
  });
}

test('refresh cannot restore deleted rows or overwrite quantities changed during loading', async () => {
  let release;
  globalThis.fetch = () =>
    new Promise(resolve => {
      release = resolve;
    });
  const refresh = refreshSavedProducts('cart');
  cart.getState().updateQuantity('one', 9.125);
  favorites.getState().removeFavorite('one');
  release(response({ price: 25 }));
  await refresh;
  assert.equal(cart.getState().items[0].quantity, 9.125);
  assert.deepEqual(favorites.getState().products, []);
});

test('partial failure updates successful rows but blocks checkout', async () => {
  cart.setState({ items: [product, { ...product, id: 'two' }] });
  globalThis.fetch = async url =>
    url.endsWith('/one')
      ? response({ price: 20 })
      : new Response('', { status: 503 });
  await assert.rejects(refreshSavedProducts('cart'));
  assert.equal(cart.getState().items[0].price, 20);
  assert.equal(cart.getState().items[1].price, 10);
});

test('new order requires reviewing changed prices, rejects missing, accepts zero stock and excess', async () => {
  const request = { items: [{ id: 'one', quantity: 3 }] };
  globalThis.fetch = async () => response({ price: 20, stock: 0 });
  await assert.rejects(prepareNewCartOrder(request), /Цена изменилась/);
  await prepareNewCartOrder(request);
  globalThis.fetch = async () => new Response('', { status: 404 });
  await assert.rejects(prepareNewCartOrder(request), /недоступные товары/);
});

test('request quantities allow fractions and excess stock, reject nonfinite/oversized/overprecision', () => {
  const state = cart.getState();
  for (const qty of [NaN, Infinity, 1_000_001, 0.0001, 1.1234]) {
    state.updateQuantity('one', qty);
    state.addItem(product, qty);
    assert.equal(cart.getState().items[0].quantity, 3);
  }
  state.updateQuantity('one', 12.125);
  assert.equal(cart.getState().items[0].quantity, 12.125);
  state.addItem(product, 2);
  assert.equal(cart.getState().items[0].quantity, 14.125);
  state.updateQuantity('one', 0);
  assert.deepEqual(cart.getState().items, []);
});

test('fractional increments match the canonical order quantity after floating point arithmetic', async () => {
  cart.getState().updateQuantity('one', 0.118);
  cart.getState().addItem(product);
  assert.equal(cart.getState().items[0].quantity, 1.118);
  await prepareNewCartOrder({ items: [{ id: 'one', quantity: 1.118 }] });
});
