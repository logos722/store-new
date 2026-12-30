import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const { outputText } = ts.transpileModule(
  readFileSync('src/shared/api/adminSession.ts', 'utf8'),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
);
const exports = {};
new Function('exports', outputText)(exports);
const {
  parseAdminSession,
  requestAdminSession,
  AdminApiError,
  adminErrorMessage,
} = exports;
const session = () => ({
  contractVersion: 1,
  user: { id: 'fixture-staff', name: 'Сотрудник', role: 'staff' },
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  csrfToken: 'c'.repeat(43),
});

test('session boundary rejects buyer roles, malformed, missing and expired data', () => {
  const valid = session();
  assert.deepEqual(parseAdminSession(valid), valid);
  for (const invalid of [
    null,
    {},
    { ...valid, contractVersion: 2 },
    { ...valid, user: { ...valid.user, role: 'customer' } },
    { ...valid, user: { ...valid.user, id: '' } },
    { ...valid, csrfToken: undefined },
    { ...valid, csrfToken: 'secret' },
    { ...valid, expiresAt: 'tomorrow' },
  ]) {
    assert.throws(() => parseAdminSession(invalid), AdminApiError);
  }
  assert.throws(
    () => parseAdminSession({ ...valid, expiresAt: '2000-01-01T00:00:00Z' }),
    error => error.status === 401 && error.code === 'SESSION_EXPIRED',
  );
});

test('browser transport uses same-origin cookies/no-store and CSRF only on mutation', async t => {
  const calls = [];
  const valid = session();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return options.method === 'DELETE'
      ? new Response(null, { status: 204 })
      : Response.json(valid);
  });
  await requestAdminSession('POST', {
    credentials: { email: 'fixture@example.com', password: 'fixture-only' },
  });
  await requestAdminSession('GET');
  assert.equal(
    await requestAdminSession('DELETE', { csrfToken: valid.csrfToken }),
    null,
  );
  assert.deepEqual(
    calls.map(call => call.url),
    ['/api/admin/session', '/api/admin/me', '/api/admin/session'],
  );
  for (const { url, options } of calls) {
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.headers.Authorization, undefined);
    assert.doesNotMatch(url, /fixture-only|csrf/);
  }
  assert.equal(calls[0].options.headers['X-CSRF-Token'], undefined);
  assert.equal(calls[2].options.headers['X-CSRF-Token'], valid.csrfToken);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    email: 'fixture@example.com',
    password: 'fixture-only',
  });
});

test('empty/malformed success, 401/403/429 and gateway HTML fail closed', async t => {
  let response;
  t.mock.method(globalThis, 'fetch', async () => response);
  for (const candidate of [
    new Response(null, { status: 200 }),
    Response.json({}),
    Response.json(session(), { status: 201 }),
  ]) {
    response = candidate;
    await assert.rejects(
      requestAdminSession('GET'),
      error => error.status === 502,
    );
  }
  response = Response.json(session());
  await assert.rejects(
    requestAdminSession('DELETE'),
    error => error.status === 502,
  );
  for (const [status, code] of [
    [401, 'SESSION_EXPIRED'],
    [403, 'FORBIDDEN'],
    [403, 'CSRF_INVALID'],
    [429, 'RATE_LIMITED'],
  ]) {
    response = Response.json(
      { error: { code, message: 'untrusted backend details' } },
      { status },
    );
    await assert.rejects(requestAdminSession('GET'), error => {
      assert.equal(error.status, status);
      assert.equal(error.code, code);
      assert.doesNotMatch(adminErrorMessage(error), /untrusted/);
      return true;
    });
  }
  response = new Response('<html>maintenance</html>', { status: 503 });
  await assert.rejects(
    requestAdminSession('GET'),
    error => error.status === 503,
  );
});

test('abort and network failures propagate without a successful session', async t => {
  const controller = new AbortController();
  controller.abort();
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    options.signal.throwIfAborted();
    throw new TypeError('Network unavailable');
  });
  await assert.rejects(
    requestAdminSession('GET', { signal: controller.signal }),
    { name: 'AbortError' },
  );
  await assert.rejects(requestAdminSession('POST'), { name: 'TypeError' });
});
