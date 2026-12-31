import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

// Only loopback fixtures, no real staff mutations, Mongo, ERP or orders.
let version = 1;
let failed = false;
let pending = true;
const requests = [];
const envelope = () => ({
  contractVersion: 1,
  catalogVersion: `opaque-version-${version}`,
});
const category = () => ({
  id: 'root',
  slug: 'pipes',
  name: `Категория версии ${version}`,
  aliases: [],
  parentId: null,
  sortOrder: 0,
  productCount: 41,
});
const product = (index = 1) => ({
  id: `item-${index}`,
  slug: `fixture-item-${index}`,
  name: `Товар версии ${version} №${index}`,
  description: `Описание версии ${version}`,
  price: version * 100 + index,
  stock: version === 1 ? 2 : 0,
  categoryId: 'root',
  categoryPath: ['root'],
  gallery: [
    {
      id: `asset-${version}`,
      url: `${fixtureOrigin}/api/media/asset-${version}`,
      alt: `Фото ${version}`,
    },
  ],
});
const backend = createServer((req, res) => {
  const url = new URL(req.url, 'http://fixture');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  if (url.pathname === '/fixture-control') {
    if (url.searchParams.has('version'))
      version = Number(url.searchParams.get('version'));
    if (url.searchParams.has('failed'))
      failed = url.searchParams.get('failed') === '1';
    if (url.searchParams.has('pending'))
      pending = url.searchParams.get('pending') === '1';
    return res.end(JSON.stringify({ version, failed, pending }));
  }
  if (url.pathname === '/fixture-requests')
    return res.end(JSON.stringify(requests));
  if (url.pathname.startsWith('/api/media/')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Type', 'image/svg+xml');
    return res.end(
      `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="${version === 1 ? 'silver' : 'lightblue'}"/></svg>`,
    );
  }
  requests.push({
    path: `${url.pathname}${url.search}`,
    version,
    method: req.method,
  });
  if (url.pathname.startsWith('/api/admin/')) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (url.pathname === '/api/admin/catalog-freshness') {
      if (
        !/(?:^|;\s*)fixture-session=staff(?:;|$)/.test(req.headers.cookie || '')
      )
        return res.writeHead(401).end('{}');
      if (failed) return res.writeHead(503).end('{}');
      return res.end(
        JSON.stringify({
          contractVersion: 1,
          policy: 'no-store',
          scope: 'backend',
          invalidation: pending ? 'pending' : 'complete',
          pending: {
            erp: 0,
            references: 0,
            publications: pending ? 1 : 0,
            imports: 0,
          },
        }),
      );
    }
    return res.writeHead(401).end('{}');
  }
  if (failed) return res.writeHead(503).end('{"code":"CATALOG_UNAVAILABLE"}');
  if (url.pathname === '/api/catalog-tree')
    return res.end(JSON.stringify({ ...envelope(), categories: [category()] }));
  if (url.pathname === '/api/categories')
    return res.end(
      JSON.stringify({ ...envelope(), categories: [category().name] }),
    );
  if (url.pathname.startsWith('/api/catalog-filters/'))
    return res.end(
      JSON.stringify({
        ...envelope(),
        categories: [category()],
        definitions: [],
      }),
    );
  if (url.pathname.startsWith('/api/catalog/')) {
    const page = Number(url.searchParams.get('page') || 1);
    const limit = Number(url.searchParams.get('limit') || 20);
    const products = Array.from(
      { length: Math.max(0, Math.min(limit, 41 - (page - 1) * limit)) },
      (_, index) => product((page - 1) * limit + index + 1),
    );
    return res.end(
      JSON.stringify({
        ...envelope(),
        category: 'root',
        products,
        page,
        totalPages: Math.ceil(41 / limit),
        total: 41,
      }),
    );
  }
  if (url.pathname === '/api/search')
    return res.end(JSON.stringify({ ...envelope(), results: [product()] }));
  if (url.pathname === '/api/product') {
    res.setHeader('X-Catalog-Version', envelope().catalogVersion);
    res.setHeader('X-Catalog-Contract-Version', '1');
    res.setHeader('X-Total', '41');
    return res.end(JSON.stringify([product()]));
  }
  if (url.pathname.startsWith('/api/product/')) {
    if (url.pathname.endsWith('/missing'))
      return res.writeHead(404).end('{"code":"PRODUCT_NOT_FOUND"}');
    return res.end(
      JSON.stringify({
        ...product(Number(url.pathname.match(/(\d+)$/)?.[1] || 1)),
        ...envelope(),
      }),
    );
  }
  res.writeHead(404).end('{}');
});
await new Promise(resolve => backend.listen(0, '127.0.0.1', resolve));
const fixtureOrigin = `http://127.0.0.1:${backend.address().port}`;
const probe = createServer();
await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const origin = `http://127.0.0.1:${port}`;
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
      API_BASE_URL: fixtureOrigin,
      NEXT_TELEMETRY_DISABLED: '1',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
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
async function get(path, status = 200, options) {
  const response = await fetch(`${origin}${path}`, options);
  assert.equal(response.status, status, `${path}\n${output}`);
  assert.match(response.headers.get('cache-control') || '', /no-store/);
  return response;
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (next.exitCode !== null) throw new Error(output);
    try {
      ready = (await fetch(`${origin}/health`)).ok;
    } catch {
      /* Startup. */
    }
    if (ready) break;
    await delay(250);
  }
  assert.ok(ready, output);
  for (version of [1, 2]) {
    for (const path of ['/', '/catalog/pipes', '/product/fixture-item-1']) {
      const html = await (await get(path)).text();
      const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1];
      assert.ok(main, `Missing visible main for ${path}`);
      // Category Suspense markup can be streamed outside main and then inserted.
      // Exclude Flight/JSON-LD scripts so serialized props cannot satisfy this check.
      const markup = path.startsWith('/catalog/')
        ? html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
        : main;
      assert.match(markup, new RegExp(`Товар версии ${version}`));
      if (version === 2) assert.doesNotMatch(markup, /Товар версии 1/);
      if (path.startsWith('/product/')) {
        assert.match(html, new RegExp(`<title>Товар версии ${version}`));
        assert.match(html, new RegExp(`asset-${version}`));
      }
    }
    const xml = await (await get('/sitemap.xml')).text();
    assert.match(xml, /\/product\/fixture-item-41</);
    for (const path of [
      '/api/catalog-tree',
      '/api/categories',
      '/api/catalog/root?page=2',
      '/api/product/item-1',
      '/api/search?query=товар',
      '/api/catalog-filters/root',
    ]) {
      const body = await (await get(path)).json();
      assert.equal(body.catalogVersion, envelope().catalogVersion, path);
    }
    const raw = await get('/api/product?page=1');
    assert.equal(
      raw.headers.get('x-catalog-version'),
      envelope().catalogVersion,
    );
    assert.equal(raw.headers.get('x-catalog-contract-version'), '1');
    assert.equal(raw.headers.get('x-total'), '41');
  }
  await get('/api/product/missing', 404);
  await get('/api/admin/catalog-freshness', 401);
  const diagnostics = await get('/api/admin/catalog-freshness', 200, {
    headers: { Cookie: 'fixture-session=staff' },
  });
  assert.match(diagnostics.headers.get('cache-control'), /private/);
  assert.equal((await diagnostics.json()).invalidation, 'pending');
  pending = false;
  assert.equal(
    (
      await (
        await get('/api/admin/catalog-freshness', 200, {
          headers: { Cookie: 'fixture-session=staff' },
        })
      ).json()
    ).invalidation,
    'complete',
  );
  failed = true;
  for (const path of [
    '/api/categories',
    '/api/search?query=test',
    '/api/product/item-1',
    '/api/catalog/root',
    '/api/catalog-tree',
    '/api/catalog-filters/root',
  ])
    await get(path, 503);
  // Server rendering must fail instead of treating a catalog outage as a missing product.
  await get('/product/fixture-item-1', 500);
  await get('/sitemap.xml', 500);
  failed = false;
  version = 1;
  pending = true;
  console.log(
    'PASS freshness: no-store HTML/API/errors, immediate next SSR/metadata/sitemap, opaque versions and raw headers, immutable image switch, private pending/complete diagnostics',
  );
  if (process.argv.includes('--browser')) {
    console.log(`BROWSER_FIXTURE_URL=${origin}`);
    console.log(`FIXTURE_CONTROL_URL=${fixtureOrigin}/fixture-control`);
    await new Promise(resolve => process.stdin.once('data', resolve));
    process.stdin.pause();
  }
} finally {
  if (next.exitCode === null) {
    const exited = once(next, 'exit');
    next.kill();
    await exited;
  }
  backend.closeAllConnections();
  await new Promise(resolve => backend.close(resolve));
}
