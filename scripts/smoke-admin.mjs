import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createReferencesFixture } from './admin-references-fixture.mjs';
import { createImportsFixture } from './admin-imports-fixture.mjs';

import { createProductsFixture } from './admin-products-fixture.mjs';

// AC-10-shaped fixture; no real accounts, MongoDB, orders or external traffic.
const csrfToken = 'c'.repeat(43);
const cookie = `gelion-staff=${'s'.repeat(43)}`;
const referencesFixture = createReferencesFixture();
const importsFixture = createImportsFixture();

const productsFixture = createProductsFixture();
let loggedIn = false;
let expiresAt;
let meFailure = null;
let received;
let calls = 0;
const session = () => ({
  contractVersion: 1,
  user: { id: 'fixture-staff', name: 'Тестовый сотрудник', role: 'staff' },
  csrfToken,
  expiresAt,
});
const backend = createServer(async (req, res) => {
  if (!req.url.startsWith('/api/admin/')) {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/catalog-tree') {
      res.end(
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
              productCount: 1,
            },
          ],
        }),
      );
    } else if (req.url.startsWith('/api/catalog/')) {
      res.end(
        JSON.stringify({
          products: [
            {
              id: 'fixture',
              slug: 'fixture',
              name: 'Товар',
              price: 12,
              stock: 7,
            },
          ],
          page: 1,
          totalPages: 1,
        }),
      );
    } else res.end('[]');
    return;
  }
  calls++;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();
  received = { url: req.url, headers: req.headers, body };
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'application/json');
  const fail = (status, code) =>
    res
      .writeHead(status)
      .end(JSON.stringify({ error: { code, message: 'Fixture rejection' } }));
  if (
    importsFixture.handle(
      req,
      res,
      body,
      loggedIn &&
        (req.headers.cookie || '').includes(cookie) &&
        Date.parse(expiresAt) > Date.now()
        ? baseUrl
        : null,
    )
  )
    return;
  if (
    productsFixture(
      req,
      res,
      body,
      loggedIn &&
        (req.headers.cookie || '').includes(cookie) &&
        Date.parse(expiresAt) > Date.now()
        ? baseUrl
        : null,
    )
  )
    return;
  if (
    referencesFixture(
      req,
      res,
      body,
      loggedIn &&
        (req.headers.cookie || '').includes(cookie) &&
        Date.parse(expiresAt) > Date.now()
        ? baseUrl
        : null,
    )
  )
    return;
  if (req.url.includes('?')) return fail(400, 'INVALID_QUERY');
  if (req.method === 'POST' && req.url === '/api/admin/session') {
    if (req.headers.origin !== baseUrl) return fail(403, 'CSRF_INVALID');
    if (body === '{') return fail(400, 'INVALID_BODY');
    const credentials = JSON.parse(body);
    if (credentials.email === 'rate@example.com') {
      res.setHeader('Retry-After', '60');
      return fail(429, 'RATE_LIMITED');
    }
    if (credentials.password !== 'fixture-only')
      return fail(401, 'AUTH_REQUIRED');
    loggedIn = true;
    expiresAt = new Date(
      Date.now() +
        (credentials.email === 'expiry@example.com' ? 8_000 : 3_600_000),
    ).toISOString();
    res.setHeader(
      'Set-Cookie',
      `${cookie}; Path=/api/admin; HttpOnly; SameSite=Lax`,
    );
    return res.end(JSON.stringify(session()));
  }
  if (meFailure && req.url === '/api/admin/me') {
    if (meFailure === 'html')
      return res
        .writeHead(503, { 'Content-Type': 'text/html' })
        .end('<html>maintenance</html>');
    if (meFailure === 'json') return res.end('{');
    if (meFailure === 'redirect')
      return res.writeHead(302, { Location: 'https://example.invalid/' }).end();
    return fail(meFailure, meFailure === 403 ? 'FORBIDDEN' : 'SESSION_EXPIRED');
  }
  if (
    !loggedIn ||
    !(req.headers.cookie || '')
      .split(';')
      .map(value => value.trim())
      .includes(cookie) ||
    Date.parse(expiresAt) <= Date.now()
  )
    return fail(401, 'AUTH_REQUIRED');
  if (req.method === 'GET' && req.url === '/api/admin/me')
    return res.end(JSON.stringify(session()));
  if (req.method === 'DELETE' && req.url === '/api/admin/session') {
    if (
      req.headers.origin !== baseUrl ||
      req.headers['x-csrf-token'] !== csrfToken
    )
      return fail(403, 'CSRF_INVALID');
    loggedIn = false;
    res.setHeader(
      'Set-Cookie',
      'gelion-staff=; Path=/api/admin; HttpOnly; SameSite=Lax; Max-Age=0',
    );
    return res.writeHead(204).end();
  }
  return fail(404, 'NOT_FOUND');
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
const api = (path, options = {}) =>
  fetch(`${baseUrl}/api/admin/${path}`, {
    ...options,
    signal: AbortSignal.timeout(20_000),
  });
const privateResponse = response => {
  assert.match(response.headers.get('Cache-Control'), /private/);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
};
const login = (
  password = 'fixture-only',
  origin = baseUrl,
  email = 'fixture@example.com',
) =>
  api('session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: origin,
      'Sec-Fetch-Site': 'same-origin',
    },
    body: JSON.stringify({ email, password }),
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
      /* Wait for Next. */
    }
    await delay(250);
  }
  assert.ok(ready, output);

  for (const path of [
    '/admin',
    '/admin/login',
    '/admin/catalog',
    '/admin/products',
    '/admin/products/fixture-0',
    '/admin/products/fixture/preview',
    '/preview/fixture',
  ]) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.ok(
      path.includes('preview')
        ? [200, 404].includes(response.status)
        : response.status === 200,
      `${path}: HTTP ${response.status}`,
    );
    privateResponse(response);
    const html = await response.text();
    if (path.startsWith('/admin')) {
      assert.match(html, /name="robots" content="noindex, nofollow"/);
      assert.doesNotMatch(
        html,
        /<footer\b|MobileBottomNavigation|Cookie notice|WebVitalsReporter|AnalyticsProvider/,
      );
      assert.doesNotMatch(html, /Тестовый сотрудник|csrfToken|gelion-staff/);
      // Only checking UI is visible in the initial document. No server session data.
      assert.match(html, /Проверяем сессию/);
    }
  }
  assert.equal(
    calls,
    0,
    'rendering admin must not fetch private data on the server',
  );
  const publicPage = await fetch(`${baseUrl}/about`);
  const publicHtml = await publicPage.text();
  assert.equal(publicPage.status, 200);
  assert.match(publicHtml, /<footer\b/);
  assert.match(publicHtml, /<header\b/);
  const missing = await fetch(`${baseUrl}/fixture-missing`);
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /<footer\b/);
  const sitemap = await (await fetch(`${baseUrl}/sitemap.xml`)).text();
  assert.match(sitemap, /<urlset/);
  assert.doesNotMatch(sitemap, /\/admin|\/preview/);
  const robots = await (await fetch(`${baseUrl}/robots.txt`)).text();
  assert.match(robots, /Disallow: \/admin/);
  assert.match(robots, /Disallow: \/preview/);
  console.log(
    'PASS route groups: storefront shell/URLs, isolated admin HTML, noindex/no-store, sitemap and robots',
  );

  let response = await api('me');
  assert.equal(response.status, 401);
  privateResponse(response);
  response = await api('me', {
    headers: { Authorization: 'Bearer fixture-buyer' },
  });
  assert.equal(response.status, 401);
  assert.equal(received.headers.authorization, undefined);
  assert.equal((await login('wrong')).status, 401);
  assert.equal(
    (await login('fixture-only', 'https://foreign.invalid')).status,
    403,
  );
  response = await login('fixture-only', baseUrl, 'rate@example.com');
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '60');
  response = await login();
  privateResponse(response);
  assert.equal(response.status, 200);
  assert.match(
    response.headers.get('Set-Cookie'),
    /Path=\/api\/admin; HttpOnly; SameSite=Lax/,
  );
  assert.deepEqual(await response.json(), session());
  assert.equal(received.headers.origin, baseUrl);
  assert.equal(received.headers['sec-fetch-site'], 'same-origin');
  response = await api('me', { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), session());
  assert.equal(
    (await api('me?unexpected=1', { headers: { Cookie: cookie } })).status,
    400,
  );
  const referenceHeaders = {
    Cookie: cookie,
    Origin: baseUrl,
    'X-CSRF-Token': csrfToken,
    'Content-Type': 'application/json',
  };
  assert.equal((await api('imports?page=1&limit=20')).status, 401);
  const archive = new FormData();
  archive.append('file', new File(['fixture-only'], 'export.7z'));
  response = await api('imports', {
    method: 'POST',
    headers: { Cookie: cookie, Origin: baseUrl, 'X-CSRF-Token': csrfToken },
    body: archive,
  });
  assert.equal(response.status, 202);
  privateResponse(response);
  const importId = (await response.json()).job.id;
  assert.match(
    received.headers['content-type'],
    /^multipart\/form-data; boundary=/,
  );
  assert.match(received.body, /name="file"; filename="export.7z"/);
  await delay(150);
  response = await api(`imports/${importId}`, { headers: referenceHeaders });
  assert.equal((await response.json()).job.state, 'ready');
  response = await api(`imports/${importId}/report?page=1&limit=50`, {
    headers: referenceHeaders,
  });
  const importReport = await response.json();
  assert.equal(importReport.items.length, 50);
  assert.equal(importReport.summary.warnings, 1);
  assert.equal(
    (
      await (
        await api(`imports/${importId}/report?page=2&limit=50`, {
          headers: referenceHeaders,
        })
      ).json()
    ).items.length,
    1,
  );
  assert.equal(
    (
      await api(`imports/${importId}/review`, {
        method: 'POST',
        headers: {
          Cookie: cookie,
          Origin: baseUrl,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reportVersion: importReport.reportVersion }),
      })
    ).status,
    403,
  );
  response = await api(`imports/${importId}/review`, {
    method: 'POST',
    headers: referenceHeaders,
    body: JSON.stringify({ reportVersion: importReport.reportVersion }),
  });
  const reviewedImport = await response.json();
  importsFixture.control('/imports/stale');
  response = await api(`imports/${importId}/apply`, {
    method: 'POST',
    headers: referenceHeaders,
    body: JSON.stringify({
      reviewId: reviewedImport.reviewId,
      reportVersion: importReport.reportVersion,
    }),
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, 'REPORT_STALE');
  response = await api(`imports/${importId}`, { headers: referenceHeaders });
  const staleJob = (await response.json()).job;
  response = await api(`imports/${importId}/recalculate`, {
    method: 'POST',
    headers: referenceHeaders,
    body: JSON.stringify({ revision: staleJob.revision }),
  });
  assert.equal(response.status, 202);
  await delay(150);
  const freshJob = (
    await (
      await api(`imports/${importId}`, { headers: referenceHeaders })
    ).json()
  ).job;
  assert.notEqual(freshJob.reportVersion, importReport.reportVersion);
  response = await api(`imports/${importId}/review`, {
    method: 'POST',
    headers: referenceHeaders,
    body: JSON.stringify({ reportVersion: freshJob.reportVersion }),
  });
  const freshReview = await response.json();
  importsFixture.control('/imports/drop-apply');
  response = await api(`imports/${importId}/apply`, {
    method: 'POST',
    headers: referenceHeaders,
    body: JSON.stringify({
      reportVersion: freshReview.reportVersion,
      reviewId: freshReview.reviewId,
    }),
  });
  assert.equal(response.status, 502);
  await delay(150);
  assert.equal(
    (
      await (
        await api(`imports/${importId}`, { headers: referenceHeaders })
      ).json()
    ).job.state,
    'applied',
  );
  const history = await (
    await api('imports?page=1&limit=20', { headers: referenceHeaders })
  ).json();
  assert.equal(history.items[0].id, importId);
  assert.equal(history.items[0].createdBy, 'fixture-staff');
  assert.equal(
    (
      await (
        await api('products?publication=draft&page=1&limit=1', {
          headers: referenceHeaders,
        })
      ).json()
    ).total,
    22,
  );
  console.log(
    'PASS imports proxy: multipart, history, report pagination, CSRF, stale/recalculate/review/apply, lost apply response and job reconciliation',
  );
  response = await api('categories');
  assert.equal(response.status, 401);
  response = await api('categories', { headers: referenceHeaders });
  privateResponse(response);
  assert.equal((await response.json()).categories.length, 3);
  response = await api('attribute-definitions?page=2&limit=100', {
    headers: referenceHeaders,
  });
  assert.equal((await response.json()).items.length, 1);
  const newCategory = {
    name: 'Новая',
    slug: 'new-category',
    parentId: 'root',
    sortOrder: 4,
    active: true,
  };
  response = await api('categories', {
    method: 'POST',
    headers: referenceHeaders,
    body: JSON.stringify(newCategory),
  });
  assert.equal(response.status, 201);
  const createdCategory = (await response.json()).category;
  response = await api(`categories/${createdCategory.id}`, {
    method: 'PATCH',
    headers: referenceHeaders,
    body: JSON.stringify({
      revision: 1,
      name: 'Переименована',
      slug: 'new-category',
    }),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).category.name, 'Переименована');
  assert.equal(received.headers['x-csrf-token'], csrfToken);
  assert.equal(JSON.parse(received.body).revision, 1);
  response = await api(`categories/${createdCategory.id}`, {
    method: 'DELETE',
    headers: referenceHeaders,
    body: JSON.stringify({ revision: 2 }),
  });
  assert.equal(response.status, 204);
  assert.equal(JSON.parse(received.body).revision, 2);
  response = await api('categories/occupied', {
    method: 'DELETE',
    headers: referenceHeaders,
    body: JSON.stringify({ revision: 1 }),
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, 'REFERENCE_IN_USE');
  response = await api('attribute-definitions', {
    method: 'POST',
    headers: { Cookie: cookie, Origin: baseUrl },
    body: '{}',
  });
  assert.equal(response.status, 403);
  console.log(
    'PASS reference proxy: gated HTML, paginated definitions, POST/PATCH/DELETE bodies, CSRF, conflict status',
  );

  response = await api('products?page=2&limit=20', {
    headers: { Cookie: cookie },
  });
  privateResponse(response);
  assert.equal((await response.json()).items.length, 2);
  response = await api('products/fixture-0', { headers: { Cookie: cookie } });
  const initialProduct = await response.json();
  const editorial = {
    ...initialProduct.draft,
    name: 'Редакторское имя',
    attributes: [{ definitionId: 'definition-0', type: 'enum', value: 'pvc' }],
  };
  const mutationHeaders = {
    Cookie: cookie,
    Origin: baseUrl,
    'Content-Type': 'application/json',
    'X-CSRF-Token': csrfToken,
  };
  assert.equal(
    (
      await api('products/fixture-0', {
        method: 'PATCH',
        headers: { Cookie: cookie },
        body: JSON.stringify({ revision: 1, draft: editorial }),
      })
    ).status,
    403,
  );
  response = await api('products/fixture-0', {
    method: 'PATCH',
    headers: mutationHeaders,
    body: JSON.stringify({ revision: 1, draft: editorial }),
  });
  const savedProduct = await response.json();
  assert.equal(savedProduct.revision, 2);
  assert.equal(savedProduct.published, null);
  assert.deepEqual(JSON.parse(received.body), {
    revision: 1,
    draft: editorial,
  });
  assert.equal(
    (
      await api('products/fixture-0', {
        method: 'PATCH',
        headers: mutationHeaders,
        body: JSON.stringify({ revision: 1, draft: editorial }),
      })
    ).status,
    409,
  );
  response = await api('products/fixture-0/preview', {
    headers: { Cookie: cookie },
  });
  privateResponse(response);
  assert.equal((await response.json()).product.name, editorial.name);
  assert.equal((await api('products/fixture-0/preview')).status, 401);
  response = await api('products/fixture-0/publish', {
    method: 'POST',
    headers: mutationHeaders,
    body: JSON.stringify({ revision: 2 }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(
    (await response.json()).product.published.content,
    editorial,
  );
  const multipart = new FormData();
  multipart.set('productExternalId', 'fixture-0');
  multipart.set(
    'file',
    new File(['fixture-bytes'], 'photo.png', { type: 'image/png' }),
  );
  response = await api('media', {
    method: 'POST',
    headers: { Cookie: cookie, Origin: baseUrl, 'X-CSRF-Token': csrfToken },
    body: multipart,
  });
  assert.equal(response.status, 201);
  assert.match(
    received.headers['content-type'],
    /multipart\/form-data; boundary=/,
  );
  const asset = (await response.json()).asset;
  response = await api(`media/${asset.id}/preview`, {
    headers: { Cookie: cookie },
  });
  assert.equal(response.status, 200);
  privateResponse(response);
  assert.equal(response.headers.get('Content-Type'), 'image/png');
  assert.ok((await response.arrayBuffer()).byteLength > 0);
  assert.equal((await api(`media/${asset.id}/preview`)).status, 401);
  console.log(
    'PASS product proxy fixture: pagination, draft/publish separation, revision conflict, gated preview and multipart/media forwarding',
  );
  assert.equal(
    (
      await api('session', {
        method: 'DELETE',
        headers: { Cookie: cookie, Origin: baseUrl },
      })
    ).status,
    403,
  );
  response = await api('session', {
    method: 'DELETE',
    headers: { Cookie: cookie, Origin: baseUrl, 'X-CSRF-Token': csrfToken },
  });
  assert.equal(response.status, 204);
  privateResponse(response);
  assert.equal(await response.text(), '');
  assert.match(response.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal(received.headers['x-csrf-token'], csrfToken);
  assert.equal((await api('me', { headers: { Cookie: cookie } })).status, 401);
  for (const scenario of [401, 403, 'html', 'json', 'redirect']) {
    meFailure = scenario;
    response = await api('me', { headers: { Cookie: cookie } });
    privateResponse(response);
    assert.equal(
      response.status,
      scenario === 'html'
        ? 503
        : scenario === 'json'
          ? 200
          : scenario === 'redirect'
            ? 502
            : scenario,
    );
  }
  meFailure = null;
  console.log(
    'PASS local proxy: cookies, Origin, CSRF, logout/204, 401/403/429, query validation, gateway HTML and redirects',
  );

  if (process.env.ADMIN_SMOKE_HOLD === '1') {
    loggedIn = false;
    console.log(`BROWSER_FIXTURE_URL=${baseUrl}`);
    // Fixture controls exist only in this test process, on a separate loopback port.
    const control = createServer((req, res) => {
      if (importsFixture.control(req.url)) return res.end('ok');
      if (req.url === '/state') {
        res.setHeader('Content-Type', 'application/json');
        return res.end(
          JSON.stringify({
            loggedIn,
            lastPath: received?.url,
            hasCookie: Boolean(received?.headers.cookie),
            cookieNames: (received?.headers.cookie || '')
              .split(';')
              .map(value => value.trim().split('=')[0]),
            originMatches: received?.headers.origin === baseUrl,
          }),
        );
      }
      meFailure =
        req.url === '/forbidden'
          ? 403
          : req.url === '/unavailable'
            ? 'html'
            : req.url === '/malformed'
              ? 'json'
              : null;
      if (req.url === '/revoke') loggedIn = false;
      res.end('ok');
    });
    await new Promise(resolve => control.listen(0, '127.0.0.1', resolve));
    console.log(
      `BROWSER_FIXTURE_CONTROL=http://127.0.0.1:${control.address().port}`,
    );
    await new Promise(resolve => process.once('SIGINT', resolve));
    control.closeAllConnections();
    await new Promise(resolve => control.close(resolve));
  }
} catch (error) {
  console.error(output);
  throw error;
} finally {
  next.kill();
  if (next.exitCode === null) await once(next, 'exit');
  backend.closeAllConnections();
  await new Promise(resolve => backend.close(resolve));
}
