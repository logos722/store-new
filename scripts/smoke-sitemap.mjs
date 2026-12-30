import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

let mode = 'ok';
const requests = [];
const products = Array.from({ length: 5002 }, (_, index) => ({
  id: `id-${index}`,
  slug: `product-${index}`,
  name: `Product ${index}`,
  price: 200001,
  stock: 0,
}));
products[0].slug = '';
products[1].slug = 'кран & фитинг';
products[3].slug = 'literal-%25';
products[5001].slug = products[2].slug;
const backend = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('Content-Type', 'application/json');
  if (url.pathname.startsWith('/api/product/')) {
    const identifier = decodeURIComponent(url.pathname.split('/').pop());
    const product = products.find(
      item => (item.slug || item.id) === identifier,
    );
    return res
      .writeHead(product ? 200 : 404)
      .end(JSON.stringify(product || {}));
  }
  if (url.pathname === '/api/catalog-tree') {
    return res.end(
      JSON.stringify({
        contractVersion: 1,
        catalogVersion: 'fixture-v1',
        categories: [
          {
            id: 'root',
            slug: 'PVC',
            name: 'ПВХ',
            parentId: null,
            aliases: [],
            sortOrder: 0,
            productCount: products.length,
          },
        ],
      }),
    );
  }
  requests.push(url);
  if (mode === 'error') return res.writeHead(503).end('{}');
  if (mode === 'missing') return res.writeHead(404).end('{}');
  if (mode === 'html') return res.end('<html>bad gateway</html>');
  const page = Number(url.searchParams.get('page'));
  const limit = Number(url.searchParams.get('limit'));
  if (mode === 'late-error' && page > 1) {
    return res.writeHead(503).end('{}');
  }
  res.end(
    JSON.stringify({
      page,
      total: products.length,
      totalPages:
        mode === 'invalid' ? '11' : Math.ceil(products.length / limit),
      products:
        mode === 'empty'
          ? []
          : products.slice((page - 1) * limit, page * limit),
    }),
  );
});
await new Promise(resolve => backend.listen(0, '127.0.0.1', resolve));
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
      if (
        (await fetch(`${origin}/health`, { signal: AbortSignal.timeout(1000) }))
          .ok
      ) {
        ready = true;
        break;
      }
    } catch {
      /* Wait for Next to bind its port. */
    }
    await delay(250);
  }
  assert.ok(ready, output);
  const response = await fetch(`${origin}/sitemap.xml`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /xml/);
  const xml = await response.text();
  assert.match(
    xml,
    /<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/,
  );
  const urls = Array.from(
    xml.matchAll(/<loc>(.*?)<\/loc>/g),
    match => new URL(match[1].replaceAll('&amp;', '&')),
  );
  assert.equal(
    urls.length,
    5018,
    '16 static + 1 category + 5001 unique products',
  );
  assert.equal(new Set(urls.map(url => url.href)).size, urls.length);
  assert.ok(urls.some(url => url.pathname === '/product/id-0'));
  assert.ok(
    urls.some(
      url =>
        url.pathname === `/product/${encodeURIComponent(products[1].slug)}`,
    ),
  );
  assert.ok(urls.some(url => url.pathname === '/product/product-5000'));
  assert.ok(!xml.includes('<lastmod>'), 'No invented modification dates');
  assert.equal(
    requests.length,
    11,
    'Fetch every page, including products beyond 5000',
  );
  for (const url of requests) {
    assert.deepEqual([...url.searchParams.keys()].sort(), ['limit', 'page']);
  }
  const publicOrigin = urls[0].origin;
  for (const identifier of [
    'id-0',
    products[1].slug,
    products[3].slug,
    'product-5000',
  ]) {
    const path = `/product/${encodeURIComponent(identifier)}`;
    const response = await fetch(`${origin}${path}`, { redirect: 'manual' });
    assert.equal(response.status, 200, `${path}\n${output}`);
    const html = await response.text();
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    assert.equal(canonical, `${publicOrigin}${path}`, path);
  }
  for (const url of urls) {
    assert.equal(url.origin, publicOrigin);
    assert.equal(url.search, '');
    assert.ok(!['/help', '/favorites', '/cart'].includes(url.pathname));
    if (url.pathname.startsWith('/product/')) continue;
    const page = await fetch(`${origin}${url.pathname}`, {
      redirect: 'manual',
    });
    assert.equal(page.status, 200, url.pathname);
  }
  const robots = await (await fetch(`${origin}/robots.txt`)).text();
  assert.ok(robots.includes(`Sitemap: ${publicOrigin}/sitemap.xml`));
  assert.ok(robots.includes('Disallow: /favorites'));
  assert.ok(!robots.includes('Disallow: /*.xml$'));
  assert.ok(!robots.includes('Disallow: /_next'));
  console.log(
    'PASS XML: all public routes, >5000 products, no price/stock filters, encoding, deduplication, ID fallback and robots',
  );
  for (mode of ['error', 'late-error', 'missing', 'html', 'invalid', 'empty']) {
    const failure = await fetch(`${origin}/sitemap.xml`);
    assert.equal(failure.status, 500, mode);
    assert.ok(!(await failure.text()).includes('<urlset'), mode);
  }
  mode = 'ok';
  assert.equal((await fetch(`${origin}/sitemap.xml`)).status, 200);
  console.log(
    'PASS backend failures do not publish partial XML; subsequent requests recover',
  );
} finally {
  if (next.exitCode === null) {
    const exited = once(next, 'exit');
    next.kill();
    await exited;
  }
  backend.closeAllConnections();
  await new Promise(resolve => backend.close(resolve));
}
