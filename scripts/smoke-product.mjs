import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

// Run after npm run build. All API traffic stays on this local fixture.
const fixtures = {
  known: {
    groupId: '936a16d1-79a7-11e6-ab15-d017c2d57ada',
    description: '</script><script>alert("json-ld-fixture")</script>',
  },
  missing: {},
  unknown: { groupId: 'unknown' },
  null: { groupId: null },
  malformed: { groupId: { slug: 'PVC' } },
  prototype: { groupId: '__proto__' },
  constructor: { groupId: 'constructor' },
  uncategorized: {
    groupId: '936a16d1-79a7-11e6-ab15-d017c2d57ada',
    category: null,
  },
  invalid: { price: '12.50' },
  'erp-missing': {
    price: null,
    stock: null,
    canPurchase: false,
    reason: 'ERP_MISSING',
    availability: 'unavailable',
  },
  'invalid-erp': {
    price: null,
    stock: null,
    canPurchase: false,
    reason: 'INVALID_ERP_DATA',
    availability: 'unavailable',
  },
  'on-request': {
    price: 42,
    stock: 0,
    canPurchase: true,
    reason: null,
    availability: 'on_request',
  },
  published: {
    canPurchase: true,
    reason: null,
    availability: 'available',
    article: 'ART-17',
    categoryId: 'leaf',
    categoryPath: ['root', 'leaf'],
    gallery: [
      { id: 'one', url: '/Placeholred_One.webp', alt: 'Главное фото' },
      { id: 'two', url: '/web-app-manifest-512x512.png', alt: 'Второе фото' },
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
  },
  'draft-leak': { status: 'draft' },
  'legacy-zero': { stock: 0 },
  'legacy-id-only': { slug: null },
  empty: {
    gallery: null,
    attributes: null,
    characteristics: null,
    categoryPath: null,
  },
};
const backend = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const id = decodeURIComponent(url.pathname.split('/').pop());
  const product = id => ({
    id,
    slug: id,
    name: `Fixture ${id}`,
    price: 12.5,
    stock: 7,
    description: 'Smoke product',
    category: 'Трубы & фитинги',
    image: null,
    ...fixtures[id],
  });
  if (url.pathname === '/api/catalog-tree') {
    res.setHeader('Content-Type', 'application/json');
    return res.end(
      JSON.stringify({
        contractVersion: 1,
        catalogVersion: 'fixture-v1',
        categories: [
          {
            id: '936a16d1-79a7-11e6-ab15-d017c2d57ada',
            slug: 'PVC',
            name: 'ПВХ',
            parentId: null,
            aliases: [],
            sortOrder: 0,
            productCount: 3,
          },
          {
            id: 'leaf',
            slug: 'pipes',
            name: 'Трубы & фитинги',
            parentId: '936a16d1-79a7-11e6-ab15-d017c2d57ada',
            aliases: [],
            sortOrder: 1,
            productCount: 1,
          },
        ],
      }),
    );
  }
  if (
    url.pathname === '/api/search' ||
    url.pathname.startsWith('/api/catalog/')
  ) {
    const products = ['published', 'erp-missing', 'on-request'].map(product);
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify(
        url.pathname === '/api/search'
          ? { query: url.searchParams.get('query'), results: products }
          : {
              category: id,
              products,
              page: 1,
              totalPages: 1,
              total: products.length,
            },
      ),
    );
    return;
  }
  if (url.pathname === '/api/categories') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ categories: ['Трубы & фитинги'] }));
    return;
  }
  res.setHeader('Content-Type', 'application/json');
  if (id === 'published-id') {
    res.end(JSON.stringify(product('published')));
    return;
  }
  if (!Object.hasOwn(fixtures, id)) {
    res.writeHead(404).end('{}');
    return;
  }
  res.end(JSON.stringify(product(id)));
});
await new Promise(resolve => backend.listen(0, '127.0.0.1', resolve));

// Let the OS choose a free port, then hand it to Next.
const portProbe = createServer();
await new Promise(resolve => portProbe.listen(0, '127.0.0.1', resolve));
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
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
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (next.exitCode !== null) throw new Error(output);
    try {
      const response = await fetch(`${baseUrl}/health`, {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {
      /* Wait for the process to bind its port. */
    }
    await delay(250);
  }
  assert.ok(ready, `Next did not start: ${output}`);
  for (const id of Object.keys(fixtures)) {
    const response = await fetch(`${baseUrl}/product/${id}`, {
      signal: AbortSignal.timeout(15000),
    });
    const html = await response.text();
    if (id === 'invalid' || id === 'draft-leak') {
      assert.equal(
        response.status,
        500,
        'Invalid price DTO must not render a product',
      );
      assert.ok(!html.includes(`<h1>Fixture ${id}</h1>`));
      console.log('PASS invalid DTO rejected');
      continue;
    }
    assert.equal(response.status, 200, id);
    assert.ok(
      html.includes(`<h1>Fixture ${id}</h1>`),
      `${id}: product missing`,
    );
    const unavailable = ['erp-missing', 'invalid-erp'].includes(id);
    if (unavailable) {
      assert.ok(html.includes('Товар недоступен'));
      assert.ok(!html.includes('product:price:amount'));
      assert.ok(!html.includes('Цена: null'));
      assert.ok(!html.includes('Добавить в корзину'));
      assert.ok(!html.includes('Оставить заявку'));
      assert.ok(!html.includes('0.00'));
    } else {
      assert.ok(
        html.includes(id === 'on-request' ? '42.00' : '12.50'),
        `${id}: price missing`,
      );
    }
    if (id === 'published') {
      for (const text of ['ART-17', '25 мм', 'ПВХ', 'Главное фото', 'Фото 2'])
        assert.ok(html.includes(text), text);
    }
    if (id === 'on-request' || id === 'legacy-zero') {
      assert.ok(html.includes('Оставить заявку'));
      assert.ok(!html.includes('В наличии (0 шт.)'));
    }
    const nav = html.match(
      /<nav[^>]*aria-label="Навигация по сайту"[^>]*>([\s\S]*?)<\/nav>/,
    )?.[1];
    assert.ok(nav, `${id}: breadcrumbs missing`);
    const links = [...nav.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
    const expected = ['/', '/catalog'];
    if (id === 'known' || id === 'uncategorized') expected.push('/catalog/PVC');
    if (id === 'published') expected.push('/catalog/PVC', '/catalog/pipes');
    assert.deepEqual(links, expected, `${id}: breadcrumb destinations`);
    assert.ok(
      nav.includes(`Fixture ${id}`),
      `${id}: current breadcrumb missing`,
    );
    const productSchema = [
      ...html.matchAll(
        /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
      ),
    ]
      .map(match => JSON.parse(match[1]))
      .find(schema => schema['@type'] === 'Product');
    assert.equal(productSchema?.name, `Fixture ${id}`);
    if (unavailable) assert.equal(productSchema.offers, undefined);
    else
      assert.equal(
        productSchema.offers.availability,
        ['on-request', 'legacy-zero'].includes(id)
          ? 'https://schema.org/BackOrder'
          : 'https://schema.org/InStock',
      );
    if (id === 'published') assert.equal(productSchema.image.length, 2);
    if (id === 'known') {
      assert.equal(productSchema.description, fixtures.known.description);
      assert.ok(!html.includes('<script>alert("json-ld-fixture")</script>'));
    }
    assert.ok(html.includes(`<title>Fixture ${id}`), `${id}: metadata missing`);
    console.log(`PASS ${id}: product, metadata, JSON-LD and breadcrumbs`);
  }
  const draft = await fetch(`${baseUrl}/product/draft`);
  assert.equal(
    draft.status,
    404,
    'Unpublished product is absent from public backend',
  );
  const alias = await fetch(`${baseUrl}/product/published-id`, {
    redirect: 'manual',
  });
  assert.equal(alias.status, 308);
  assert.equal(alias.headers.get('location'), '/product/published');
  const category = await fetch(`${baseUrl}/catalog/PVC`);
  assert.equal(category.status, 200);
  const categoryHtml = await category.text();
  const collection = [
    ...categoryHtml.matchAll(
      /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
    ),
  ]
    .map(match => JSON.parse(match[1]))
    .find(schema => schema['@type'] === 'CollectionPage');
  const listed = collection.mainEntity.itemListElement;
  assert.equal(listed.length, 3);
  assert.equal(
    listed.find(product => product.name === 'Fixture erp-missing').offers,
    undefined,
  );
  assert.equal(
    listed.find(product => product.name === 'Fixture on-request').offers
      .availability,
    'https://schema.org/BackOrder',
  );
  console.log(
    'PASS legacy ID redirect, draft 404 and category SSR with nullable prices',
  );
  if (process.argv.includes('--browser')) {
    console.log(`BROWSER_FIXTURE_URL=${baseUrl}`);
    console.log('Send a newline to stop fixture servers.');
    await new Promise(resolve => process.stdin.once('data', resolve));
    process.stdin.pause();
  }
} finally {
  const exited = once(next, 'exit');
  if (next.exitCode === null) {
    next.kill();
    await exited;
  }
  backend.closeAllConnections();
  await new Promise(resolve => backend.close(resolve));
}
