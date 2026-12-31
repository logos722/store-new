import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

function loadModule(path, dependencies = {}) {
  const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(
    exports,
    name => dependencies[name],
  );
  return exports;
}
let notifications = 0;
const sessionModule = loadModule('src/shared/api/adminSession.ts');
const {
  parseCategory,
  parseDefinition,
  categoryPath,
  loadAdminReferences,
  mutateAdminReference,
  referenceErrorMessage,
} = loadModule('src/shared/api/adminReferences.ts', {
  './catalogFreshness': {
    notifyCatalogChanged: () => {
      notifications++;
    },
  },
  './adminSession': sessionModule,
});
const category = {
  id: 'root',
  name: 'Каталог',
  slug: 'PVC',
  parentId: null,
  sortOrder: 0,
  active: true,
  aliases: [],
  legacyGroupIds: [],
  revision: 1,
};
const definition = {
  id: 'material',
  name: 'Материал',
  type: 'enum',
  unit: null,
  options: [{ id: 'pvc', label: 'ПВХ' }],
  categoryIds: ['root'],
  filterable: true,
  revision: 1,
};
const envelope = { contractVersion: 1, catalogVersion: 'opaque-version' };

test('reference boundary validates all four types, units, options and hierarchy', () => {
  assert.deepEqual(parseCategory(category), category);
  for (const type of ['text', 'number', 'enum', 'bool']) {
    const value = {
      ...definition,
      type,
      unit: type === 'number' ? 'мм' : null,
      options: type === 'enum' ? definition.options : [],
    };
    assert.deepEqual(parseDefinition(value), value);
  }
  for (const value of [
    null,
    { ...category, revision: 0 },
    { ...category, active: 'true' },
    { ...category, sortOrder: NaN },
  ])
    assert.throws(() => parseCategory(value));
  for (const value of [
    { ...definition, type: 'unknown' },
    { ...definition, unit: 'мм' },
    { ...definition, options: [] },
    { ...definition, options: [definition.options[0], definition.options[0]] },
  ])
    assert.throws(() => parseDefinition(value));
  const child = { ...category, id: 'child', parentId: 'root' };
  assert.deepEqual(
    categoryPath([category, child], 'child').map(node => node.id),
    ['root', 'child'],
  );
  assert.throws(() => categoryPath([child], 'child'));
  assert.throws(() =>
    categoryPath([{ ...category, parentId: 'child' }, child], 'child'),
  );
});

test('loads every definition page and rejects mixed registry versions, malformed pages and dangling scope', async t => {
  const definitions = Array.from({ length: 101 }, (_, index) => ({
    ...definition,
    id: `definition-${index}`,
  }));
  let mode = 'valid';
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({ path, options });
    if (path.endsWith('/categories'))
      return Response.json({ ...envelope, categories: [category] });
    const page = Number(
      new URL(path, 'http://fixture.invalid').searchParams.get('page'),
    );
    return Response.json({
      ...envelope,
      catalogVersion:
        mode === 'race' && page === 2 ? 'changed' : envelope.catalogVersion,
      page,
      limit: 100,
      total: 101,
      totalPages: 2,
      items:
        mode === 'short'
          ? []
          : definitions
              .slice((page - 1) * 100, page * 100)
              .map(item =>
                mode === 'scope' ? { ...item, categoryIds: ['missing'] } : item,
              ),
    });
  });
  const result = await loadAdminReferences(new AbortController().signal);
  assert.equal(result.definitions.length, 101);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.credentials, 'same-origin');
  for (const scenario of ['race', 'short', 'scope']) {
    mode = scenario;
    await assert.rejects(loadAdminReferences(new AbortController().signal));
  }
});

test('mutations preserve revision/CSRF and never retry or accept ambiguous success', async t => {
  const calls = [];
  let response = () =>
    Response.json({ ...envelope, category, invalidation: 'pending' });
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({ path, options });
    return response();
  });
  const signal = new AbortController().signal;
  const body = { revision: 1, parentId: 'new-parent' };
  await mutateAdminReference(
    'categories',
    'PATCH',
    'root',
    body,
    'fixture-csrf',
    signal,
  );
  assert.equal(
    notifications,
    1,
    'pending reference mutation refreshes public queries',
  );
  assert.deepEqual(JSON.parse(calls[0].options.body), body);
  assert.equal(calls[0].options.headers['X-CSRF-Token'], 'fixture-csrf');
  for (const status of [401, 403, 409, 422, 429, 503]) {
    response = () =>
      Response.json({ error: { code: 'REFERENCE_IN_USE' } }, { status });
    const before = calls.length;
    await assert.rejects(
      mutateAdminReference(
        'categories',
        'PATCH',
        'root',
        body,
        'fixture-csrf',
        signal,
      ),
      error => error.status === status,
    );
    assert.equal(calls.length, before + 1);
  }
  for (const result of [
    () => new Response('<html>maintenance</html>'),
    () => new Response(null, { status: 204 }),
    () =>
      Response.json({
        ...envelope,
        category: { ...category, id: 'different' },
        invalidation: 'pending',
      }),
  ]) {
    response = result;
    await assert.rejects(
      mutateAdminReference(
        'categories',
        'PATCH',
        'root',
        body,
        'fixture-csrf',
        signal,
      ),
    );
  }
  response = () => new Response(null, { status: 204 });
  await mutateAdminReference(
    'categories',
    'DELETE',
    'root',
    { revision: 1 },
    'fixture-csrf',
    signal,
  );
  response = () => {
    throw new TypeError('network');
  };
  await assert.rejects(
    mutateAdminReference(
      'categories',
      'POST',
      null,
      body,
      'fixture-csrf',
      signal,
    ),
  );
  assert.match(
    referenceErrorMessage(new Error('timeout')),
    /могло сохраниться/,
  );
  assert.match(
    referenceErrorMessage(
      new sessionModule.AdminApiError(409, 'CATEGORY_CYCLE'),
    ),
    /цикл/,
  );
});

test('successful mutations signal exactly once each, including reference DELETE', () => {
  assert.equal(notifications, 2);
});
