import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const exports = {};
new Function(
  'exports',
  ts.transpileModule(readFileSync('src/shared/api/catalogTree.ts', 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
)(exports);
const {
  parseCatalogTree,
  resolveCatalogCategory,
  catalogCategoryPath,
  catalogCategoryHref,
  fetchCatalogTree,
} = exports;
const node = (id, parentId = null, changes = {}) => ({
  id,
  parentId,
  slug: id,
  name: id,
  aliases: [],
  sortOrder: 0,
  productCount: 0,
  ...changes,
});
const tree = categories => ({
  contractVersion: 1,
  catalogVersion: 'v1',
  categories,
});

test('one public registry resolves IDs/aliases and uses canonical paths after rename/move', () => {
  const parsed = parseCatalogTree(
    tree([
      node('root', null, { slug: 'pipes', aliases: ['PVC'] }),
      node('other'),
      node('leaf', 'other', { slug: 'renamed', aliases: ['old-leaf'] }),
    ]),
  );
  assert.equal(resolveCatalogCategory(parsed, 'PVC').id, 'root');
  assert.equal(resolveCatalogCategory(parsed, 'root').slug, 'pipes');
  assert.equal(
    catalogCategoryHref(resolveCatalogCategory(parsed, 'old-leaf')),
    '/catalog/renamed',
  );
  assert.deepEqual(
    catalogCategoryPath(parsed, 'leaf').map(node => node.id),
    ['other', 'leaf'],
  );
  assert.equal(resolveCatalogCategory(parsed, '__proto__'), undefined);
  assert.deepEqual(parseCatalogTree(tree([])).categories, []);
});

test('rejects cycles, orphans, collisions, drafts and malformed public trees', () => {
  for (const invalid of [
    {},
    tree([node('a', 'missing')]),
    tree([node('a', 'a')]),
    tree([node('a', 'b'), node('b', 'a')]),
    tree([node('a'), node('a')]),
    tree([node('a', null, { aliases: ['b'] }), node('b')]),
    tree([node('a', null, { status: 'draft' })]),
    tree([node('a', null, { active: false })]),
    tree([node('a', null, { productCount: -1 })]),
    tree([node('a', null, { aliases: ['../admin'] })]),
    tree([node('a', null, { slug: '</script>' })]),
  ])
    assert.throws(() => parseCatalogTree(invalid));
});

test('fetch does not cache, propagates API/JSON failures, and accepts a genuinely empty tree', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'http://fixture/api/catalog-tree');
      assert.equal(options.cache, 'no-store');
      assert.ok(options.signal instanceof AbortSignal);
      return Response.json(tree([]));
    };
    assert.deepEqual((await fetchCatalogTree('http://fixture')).categories, []);
    globalThis.fetch = async () => new Response('{}', { status: 503 });
    await assert.rejects(fetchCatalogTree(), /503/);
    globalThis.fetch = async () => new Response('<html>');
    await assert.rejects(fetchCatalogTree());
  } finally {
    globalThis.fetch = original;
  }
});

test('default catalog price range keeps nullable-price products; explicit ranges stay bounded', () => {
  const priceExports = {};
  new Function(
    'exports',
    ts.transpileModule(
      readFileSync('src/shared/api/catalogPriceParams.ts', 'utf8'),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText,
  )(priceExports);
  assert.deepEqual(priceExports.catalogPriceParams(0, 100_000), {});
  assert.deepEqual(priceExports.catalogPriceParams(0, 500), {
    minPrice: '0',
    maxPrice: '500',
  });
  assert.deepEqual(priceExports.catalogPriceParams(10, 100_000), {
    minPrice: '10',
    maxPrice: '100000',
  });
});
