import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

let mode = 'initial';
const requests = [];
const category = (id, parentId, name, slug = id, aliases = []) => ({
  id,
  parentId,
  name,
  slug,
  aliases,
  sortOrder: 0,
  productCount:
    id === 'leaf' || id === (mode === 'moved' ? 'other' : 'root') ? 1 : 0,
});
function categories() {
  if (mode === 'empty') return [];
  return [
    category(
      'root',
      null,
      mode === 'moved' ? 'Полимеры' : 'ПВХ',
      mode === 'moved' ? 'polymer' : 'PVC',
      mode === 'moved' ? ['PVC'] : [],
    ),
    category('other', null, 'Инструменты'),
    category(
      'leaf',
      mode === 'promoted' ? null : mode === 'moved' ? 'other' : 'root',
      mode === 'moved' ? 'Новые трубы' : 'Трубы',
      mode === 'moved' ? 'new-pipes' : 'pipes',
      mode === 'moved' ? ['pipes'] : [],
    ),
    ...(mode !== 'initial'
      ? [
          category('new', 'leaf', 'Созданная подкатегория'),
          category('new-root', null, 'Новый раздел'),
        ]
      : []),
  ];
}
const product = {
  id: 'item',
  slug: 'fixture-item',
  name: 'Товар потомка',
  price: 42,
  stock: 7,
  categoryId: 'leaf',
  categoryPath: ['root', 'leaf'],
};
const backend = createServer((req, res) => {
  const url = new URL(req.url, 'http://fixture');
  res.setHeader('Content-Type', 'application/json');
  // Loopback fixture controls; never mounted in the application.
  if (url.pathname === '/fixture-mode') {
    mode = url.searchParams.get('mode');
    return res.end('{}');
  }
  if (url.pathname === '/api/catalog-tree') {
    if (mode === 'error') return res.writeHead(503).end('{}');
    if (mode === 'malformed') return res.end('<html>');
    return res.end(
      JSON.stringify({
        contractVersion: 1,
        catalogVersion: mode,
        categories: categories(),
      }),
    );
  }
  if (url.pathname.startsWith('/api/catalog/')) {
    requests.push(url);
    const id = decodeURIComponent(url.pathname.split('/').pop());
    const selected = categories().find(node => node.id === id);
    if (!selected) return res.writeHead(404).end('{}');
    const hasProduct =
      id === 'leaf' || id === (mode === 'moved' ? 'other' : 'root');
    const products = hasProduct ? [product] : [];
    return res.end(
      JSON.stringify({
        category: id,
        page: 1,
        totalPages: hasProduct ? 1 : 0,
        total: products.length,
        products,
      }),
    );
  }
  if (url.pathname === '/api/search')
    return res.end(JSON.stringify({ results: [product] }));
  if (url.pathname.startsWith('/api/product/'))
    return res.end(JSON.stringify(product));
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
async function html(path, status = 200) {
  const response = await fetch(`${origin}${path}`, { redirect: 'manual' });
  assert.equal(response.status, status, `${path}\n${output}`);
  return response.text();
}
async function catalogCards(expectedCount) {
  // Inspect rendered cards, excluding the full tree in the hydration payload/menu.
  const cards =
    (await html('/catalog')).match(
      /<a\b[^>]*class="[^"]*categoryCard[^"]*"[^>]*>[\s\S]*?<\/a>/g,
    ) || [];
  assert.equal(cards.length, expectedCount);
  return cards.join('\n');
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (next.exitCode !== null) throw new Error(output);
    try {
      ready = (await fetch(`${origin}/health`)).ok;
    } catch {
      /* Wait for Next. */
    }
    if (ready) break;
    await delay(250);
  }
  assert.ok(ready, output);
  const initialCards = await catalogCards(2);
  assert.match(initialCards, /href="\/catalog\/PVC"/);
  assert.match(initialCards, /<h2>ПВХ<\/h2>/);
  assert.match(initialCards, /Товаров: <!-- -->1/);
  assert.doesNotMatch(initialCards, /Трубы|\/catalog\/pipes/);
  assert.match(await html('/catalog/PVC'), /Товар потомка/);
  assert.equal(requests.at(-1).pathname, '/api/catalog/root');
  assert.match(await html('/catalog/pipes'), /Товар потомка/);
  assert.equal(requests.at(-1).pathname, '/api/catalog/leaf');
  await html('/catalog/unknown', 404);
  assert.match(await html('/product/fixture-item'), /\/catalog\/pipes/);
  mode = 'created';
  const createdCards = await catalogCards(3);
  assert.match(createdCards, /Новый раздел/);
  assert.doesNotMatch(createdCards, /Созданная подкатегория|Трубы/);
  assert.match(await html('/sitemap.xml'), /\/catalog\/new</);
  assert.match(await html('/catalog/new'), /Созданная подкатегория/);
  mode = 'promoted';
  assert.match(await catalogCards(4), /href="\/catalog\/pipes"/);
  mode = 'moved';
  const movedCards = await catalogCards(3);
  assert.match(movedCards, /<h2>Полимеры<\/h2>/);
  assert.match(movedCards, /href="\/catalog\/polymer"/);
  assert.match(movedCards, /<h2>Полимеры<\/h2>[\s\S]*?Товаров: <!-- -->0/);
  assert.doesNotMatch(movedCards, /Новые трубы|Созданная подкатегория/);
  const alias = await fetch(`${origin}/catalog/PVC?category=leaf`, {
    redirect: 'manual',
  });
  assert.equal(alias.status, 308);
  assert.equal(alias.headers.get('location'), '/catalog/polymer?category=leaf');
  const leafAlias = await fetch(`${origin}/catalog/pipes`, {
    redirect: 'manual',
  });
  assert.equal(leafAlias.headers.get('location'), '/catalog/new-pipes');
  const leaf = await html('/catalog/new-pipes');
  assert.match(leaf, /Инструменты/);
  assert.match(leaf, /Новые трубы/);
  const movedProduct = await html('/product/fixture-item');
  assert.match(movedProduct, /\/catalog\/other/);
  assert.doesNotMatch(
    movedProduct.match(
      /<nav[^>]*aria-label="Навигация по сайту"[^>]*>([\s\S]*?)<\/nav>/,
    )?.[1] || '',
    /\/catalog\/polymer/,
  );
  assert.match(await html('/catalog/other'), /Товар потомка/);
  const xml = await html('/sitemap.xml');
  assert.match(xml, /\/catalog\/new-pipes</);
  assert.doesNotMatch(xml, /\/catalog\/PVC</);
  mode = 'empty';
  assert.match(await html('/catalog'), /Категорий пока нет/);
  assert.doesNotMatch(await html('/sitemap.xml'), /\/catalog\/PVC/);
  await html('/catalog/PVC', 404);
  for (mode of ['error', 'malformed']) {
    await html('/api/catalog-tree', 503);
    await html('/sitemap.xml', 500);
    await html('/catalog/PVC', 500);
  }
  mode = 'created';
  assert.match(await catalogCards(3), /Новый раздел/);
  console.log(
    'PASS catalog: root-only cards, creation/promotion/rename/move without rebuild, ID requests, direct descendants, canonical aliases, move ancestry, product breadcrumbs, empty tree/categories, API/JSON failures and recovery',
  );
  if (process.argv.includes('--browser')) {
    console.log(`BROWSER_FIXTURE_URL=${origin}`);
    console.log(
      `FIXTURE_CONTROL_URL=${fixtureOrigin}/fixture-mode?mode=created`,
    );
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
