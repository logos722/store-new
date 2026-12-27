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
};
const backend = createServer((req, res) => {
  const id = decodeURIComponent(
    new URL(req.url, 'http://localhost').pathname.split('/').pop(),
  );
  res.setHeader('Content-Type', 'application/json');
  if (!Object.hasOwn(fixtures, id)) {
    res.writeHead(404).end('{}');
    return;
  }
  res.end(
    JSON.stringify({
      id,
      slug: id,
      name: `Fixture ${id}`,
      price: 12.5,
      stock: 7,
      description: 'Smoke product',
      category: 'Трубы & фитинги',
      image: null,
      ...fixtures[id],
    }),
  );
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
    if (id === 'invalid') {
      assert.equal(
        response.status,
        404,
        'Invalid price DTO must not render a product',
      );
      assert.ok(!html.includes('<h1>Fixture invalid</h1>'));
      console.log('PASS invalid DTO rejected');
      continue;
    }
    assert.equal(response.status, 200, id);
    assert.ok(
      html.includes(`<h1>Fixture ${id}</h1>`),
      `${id}: product missing`,
    );
    assert.ok(html.includes('12.50'), `${id}: price missing`);
    const nav = html.match(
      /<nav[^>]*aria-label="Навигация по сайту"[^>]*>([\s\S]*?)<\/nav>/,
    )?.[1];
    assert.ok(nav, `${id}: breadcrumbs missing`);
    const links = [...nav.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
    const expected = ['/', '/catalog'];
    if (id === 'known' || id === 'uncategorized') expected.push('/catalog/PVC');
    if (id === 'known')
      expected.push(
        `/catalog/PVC?category=${encodeURIComponent('Трубы & фитинги')}`,
      );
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
    if (id === 'known') {
      assert.equal(productSchema.description, fixtures.known.description);
      assert.ok(!html.includes('<script>alert("json-ld-fixture")</script>'));
    }
    assert.ok(html.includes(`<title>Fixture ${id}`), `${id}: metadata missing`);
    console.log(`PASS ${id}: product, metadata, JSON-LD and breadcrumbs`);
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
