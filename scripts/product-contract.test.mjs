import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
function load(path, dependencies = {}) {
  const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
    fileName: path,
  });
  const exports = {};
  new Function('exports', 'require', outputText)(
    exports,
    name =>
      dependencies[name] ??
      (name === 'react' ? { ...React, default: React } : require(name)),
  );
  return exports;
}
const parsers = load('src/shared/api/parseProduct.ts');
const imageLoader = load('src/utils/imageLoader.ts').default;

test('immutable media URLs reach the strict backend route without resize parameters', () => {
  for (const src of [
    'https://gelionaqua.ru/api/media/00000000-0000-4000-8000-000000000001',
    'http://127.0.0.1:5000/api/media/00000000-0000-4000-8000-000000000001',
    '/api/media/00000000-0000-4000-8000-000000000001',
  ]) {
    assert.equal(imageLoader({ src, width: 640, quality: 75 }), src);
    assert.equal(imageLoader({ src, width: 96, quality: 90 }), src);
  }
  assert.equal(
    imageLoader({
      src: 'https://gelionaqua.ru/images/legacy.png',
      width: 640,
      quality: 75,
    }),
    'https://gelionaqua.ru/images/legacy.png?w=640&q=75',
  );
});
const { parseProduct, parseProducts, parseProductPage, parseProductSearch } =
  parsers;
const availability = load('src/shared/utils/productAvailability.ts');
const serializer = load('src/shared/utils/serializeJsonLd.ts');
const seo = load('src/shared/utils/seo.ts', {
  './serializeJsonLd': serializer,
  './productAvailability': availability,
});
const schemas = load('src/shared/utils/structuredDataUtils.ts', {
  './seo': seo,
  './productAvailability': availability,
});
const legacy = { id: 'legacy-id', name: 'Труба', price: 12.5, stock: 7 };
const missing = {
  ...legacy,
  price: null,
  stock: null,
  canPurchase: false,
  availability: 'unavailable',
  reason: 'ERP_MISSING',
};
const onRequest = {
  ...legacy,
  stock: 0,
  canPurchase: true,
  reason: null,
  availability: 'on_request',
};
const published = {
  ...legacy,
  slug: 'Труба % &',
  article: 'ART-17',
  categoryId: 'leaf',
  categoryPath: ['root', 'leaf'],
  canPurchase: true,
  availability: 'available',
  reason: null,
  image: '/old.webp',
  gallery: [
    { id: 'one', url: '/one.webp', alt: 'Главное фото' },
    { id: 'two', url: '/two.webp', alt: '' },
  ],
  attributes: [
    { definitionId: 'diameter', type: 'number', value: 25, unit: 'мм' },
    { definitionId: 'material', type: 'enum', value: 'pvc' },
    { definitionId: 'reinforced', type: 'bool', value: false },
    { definitionId: 'series', type: 'text', value: 'A' },
  ],
  characteristics: {
    Диаметр: '25 мм',
    Материал: 'ПВХ',
    Армированная: 'Нет',
    Серия: 'A',
  },
};

test('legacy DTO: ID fallback, optional fields, zero price and zero stock remain supported', () => {
  const product = parseProduct(legacy);
  assert.equal(product.price, 12.5);
  assert.equal(product.quantity, 0);
  assert.equal(product.canPurchase, true);
  assert.equal(product.slug, undefined);
  assert.equal(product.image, '/Placeholred_One.webp');
  for (const empty of [null, undefined]) {
    assert.deepEqual(
      parseProduct({
        ...legacy,
        gallery: empty,
        categoryPath: empty,
        attributes: empty,
      }).gallery,
      [],
    );
  }
  assert.equal(parseProduct({ ...legacy, price: 0 }).price, 0);
  assert.equal(
    parseProduct({ ...legacy, stock: 0 }).availability,
    'on_request',
  );
});

test('persistent states and published content survive detail, page and search boundaries', () => {
  const inputs = [legacy, missing, onRequest, published];
  const products = inputs.map(parseProduct);
  assert.deepEqual(parseProducts(inputs), products);
  assert.deepEqual(
    parseProductPage({
      category: 'PVC',
      products: inputs,
      page: 1,
      totalPages: 1,
      total: 4,
    }).products,
    products,
  );
  assert.deepEqual(
    parseProductSearch({ query: 'труба', results: inputs }),
    products,
  );
  assert.equal(products[1].price, null);
  assert.equal(products[1].reason, 'ERP_MISSING');
  assert.equal(products[1].canPurchase, false);
  assert.equal(products[2].canPurchase, true);
  assert.equal(products[3].image, '/one.webp');
  assert.deepEqual(products[3].gallery, published.gallery);
  assert.deepEqual(products[3].attributes, published.attributes);
  assert.deepEqual(products[3].characteristics, published.characteristics);
  assert.deepEqual(products[3].categoryPath, published.categoryPath);
  assert.equal(products[3].article, 'ART-17');
});

test('malformed DTOs and contradictory purchase claims never become a valid listing', () => {
  for (const changes of [
    { price: '12' },
    { price: undefined },
    { price: NaN },
    { stock: -1 },
    { canPurchase: 'false' },
    { availability: 'maybe' },
    { price: null, canPurchase: true },
    { canPurchase: true, reason: 'ERP_MISSING' },
    { availability: 'available', stock: 0 },
    { attributes: [{ definitionId: 'a', type: 'number', value: '25' }] },
    { gallery: [{ id: 'a', url: null }] },
    { characteristics: { Вес: {} } },
    { categoryPath: ['root', 1] },
  ]) {
    const dto = { ...legacy, ...changes };
    assert.throws(() => parseProduct(dto));
    assert.throws(() => parseProductSearch({ results: [dto] }));
    assert.throws(() =>
      parseProductPage({ products: [dto], page: 1, totalPages: 1, total: 1 }),
    );
  }
  assert.throws(() => parseProductSearch({}));
  assert.throws(() =>
    parseProductPage({ products: [], page: -1, totalPages: 1, total: 0 }),
  );
  for (const changes of [
    { status: 'draft' },
    { publicationStatus: 'draft' },
    { published: false },
  ]) {
    assert.throws(() => parseProduct({ ...legacy, ...changes }));
  }
});

test('unavailable overrides stale numeric price; valid null price remains unavailable', () => {
  for (const changes of [
    { canPurchase: false },
    { reason: 'ERP_MISSING' },
    { availability: 'unavailable' },
    { price: null },
  ]) {
    const product = parseProduct({ ...legacy, ...changes });
    assert.equal(product.price, null);
    assert.equal(availability.canPurchaseProduct(product), false);
    assert.equal(
      availability.productAvailabilityText(product),
      'Товар недоступен',
    );
  }
});

test('all SEO entry points omit missing offers and price metadata; zero stock is BackOrder', () => {
  const generators = [
    schemas,
    load('src/shared/utils/structuredData.ts', {
      './structuredDataUtils': schemas,
    }).ServerStructuredDataGenerator,
    load('src/shared/components/seo/StructuredData.tsx', {
      '../../utils/serializeJsonLd': serializer,
      '../../utils/structuredDataUtils': schemas,
    }).StructuredDataGenerator,
  ];
  for (const generator of generators) {
    assert.equal(
      generator.generateProductSchema(parseProduct(missing)).offers,
      undefined,
    );
    assert.equal(
      generator.generateProductSchema(parseProduct(onRequest)).offers
        .availability,
      'https://schema.org/BackOrder',
    );
    const collection = generator.generateCatalogPageSchema(
      'PVC',
      [parseProduct(missing)],
      '/catalog/PVC',
    );
    assert.equal(collection.mainEntity.itemListElement[0].offers, undefined);
  }
  const metadata = seo.generateProductMetadata(parseProduct(missing));
  assert.equal(metadata.other['product:price:amount'], undefined);
  assert.match(metadata.description, /Товар недоступен/);
  assert.doesNotMatch(metadata.description, /Цена:|null|0 ₽/);
  const product = schemas.generateProductSchema(parseProduct(published));
  assert.equal(product.image.length, 2);
  assert.ok(product.url.endsWith(encodeURIComponent(published.slug)));
  assert.equal(product.sku, 'ART-17');
  assert.equal(
    schemas.generateProductSchema(parseProduct({ ...legacy, price: 0 })).offers
      .price,
    '0',
  );
});

const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
const cart = load('src/stores/useCartStore.ts', {
  '@/shared/utils/productAvailability': availability,
});
const favorites = load('src/stores/useFavoritesStore.ts');

test('cart accepts zero-stock requests and rejects missing; favorites preserve content and legacy snapshots', async () => {
  const store = cart.useCartStore.getState();
  store.clearCart();
  store.addItem(parseProduct(missing));
  assert.equal(cart.useCartStore.getState().items.length, 0);
  store.addItem(parseProduct(onRequest), 3);
  assert.equal(cart.useCartStore.getState().items[0].quantity, 3);
  assert.equal(store.totalPrice(), 37.5);
  const favoriteStore = favorites.useFavoritesStore.getState();
  favoriteStore.addFavorite(parseProduct(published));
  assert.deepEqual(
    favoriteStore.getFavoriteProduct(legacy.id).gallery,
    published.gallery,
  );
  storage.set(
    'favorites-storage',
    JSON.stringify({
      state: { products: [legacy], ids: [legacy.id] },
      version: 0,
    }),
  );
  await favorites.useFavoritesStore.persist.rehydrate();
  assert.equal(
    availability.canPurchaseProduct(
      favoriteStore.getFavoriteProduct(legacy.id),
    ),
    true,
  );
});

const dependencies = {
  '@/shared/utils/productAvailability': availability,
  '@/stores/useCartStore': cart,
  '@/store/useFavoritesStore': favorites,
  '@/hooks/useAnalyticsTracking': {
    useCartTracking: () => ({}),
    useProductTracking: () => ({ trackProductView() {} }),
  },
  'next/image': {
    default: props =>
      React.createElement('img', { src: props.src, alt: props.alt }),
  },
  '@/shared/components/ui/Tooltip/Tooltip': {
    default: ({ children }) => children,
  },
  '@/shared/hooks/useTruncationDetection': {
    useTruncationDetection: () => false,
  },
  '../linkTrack/LinkTrack': {
    LinkTrack: ({ children, href }) =>
      React.createElement('a', { href }, children),
  },
};
const quantity = load(
  'src/shared/components/quantityToggleButton/QuantityToggleButton.tsx',
  { ...dependencies, './QuantityToggleButton.module.scss': { default: {} } },
).default;
for (const name of ['Grid', 'List']) {
  const Card = load(
    `src/shared/components/productCard/${name}ProductCard.tsx`,
    {
      ...dependencies,
      [`./${name}ProductCard.module.scss`]: { default: {} },
      '../quantityToggleButton/QuantityToggleButton': { default: quantity },
    },
  ).default;
  test(`${name} card SSR: missing has no price/purchase; zero stock has a request; URLs are encoded`, () => {
    const unavailableHtml = renderToStaticMarkup(
      React.createElement(Card, { product: parseProduct(missing) }),
    );
    assert.match(unavailableHtml, /Товар недоступен/);
    assert.doesNotMatch(
      unavailableHtml,
      /12\.50|0\.00|Добавить в корзину|Оставить заявку/,
    );
    const requestHtml = renderToStaticMarkup(
      React.createElement(Card, { product: parseProduct(onRequest) }),
    );
    assert.match(requestHtml, /12\.50/);
    assert.match(requestHtml, /Оставить заявку/);
    assert.doesNotMatch(requestHtml, /В наличии \(0/);
    const html = renderToStaticMarkup(
      React.createElement(Card, { product: parseProduct(published) }),
    );
    assert.ok(html.includes(`/product/${encodeURIComponent(published.slug)}`));
  });
}
