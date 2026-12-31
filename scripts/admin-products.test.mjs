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
const session = loadModule('src/shared/api/adminSession.ts');
const api = loadModule('src/shared/api/adminProducts.ts', {
  './catalogFreshness': {
    notifyCatalogChanged: () => {
      notifications++;
    },
  },
  './adminSession': session,
  './parseProduct': loadModule('src/shared/api/parseProduct.ts'),
});
const draft = {
  name: '',
  description: '',
  categoryId: null,
  attributes: [],
  gallery: [],
};
const product = {
  contractVersion: 1,
  id: 'id/one',
  slug: 'slug',
  revision: 1,
  publication: 'draft',
  hasUnpublishedChanges: true,
  draft,
  published: null,
  erp: {
    importId: 'snapshot',
    presence: 'missing',
    sourceName: 'ERP name',
    article: null,
    price: null,
    priceTypeId: null,
    currency: null,
    quantity: null,
    unit: null,
    unitCode: null,
    groupId: null,
  },
  updatedAt: '2026-12-30T12:00:00Z',
  updatedBy: 'staff',
};
test('staff draft accepts empty optional content and incomplete publication fields; attributes omit derived unit', () => {
  assert.deepEqual(api.parseDraft(draft), draft);
  assert.deepEqual(api.parseAdminProduct(product).draft, draft);
  const attributes = [
    { definitionId: 'text', type: 'text', value: '' },
    { definitionId: 'number', type: 'number', value: 0 },
    { definitionId: 'enum', type: 'enum', value: 'option' },
    { definitionId: 'bool', type: 'bool', value: false },
  ];
  assert.deepEqual(
    api.parseDraft({ ...draft, attributes }).attributes,
    attributes,
  );
  for (const patch of [
    { gallery: null },
    { attributes: [{ definitionId: 'n', type: 'number', value: NaN }] },
    { attributes: [attributes[0], attributes[0]] },
    {
      gallery: [
        { assetId: 'one', alt: '' },
        { assetId: 'one', alt: '' },
      ],
    },
  ])
    assert.throws(
      () => api.parseDraft({ ...draft, ...patch }),
      /INVALID_RESPONSE/,
    );
  assert.throws(
    () =>
      api.parseAdminProduct({ ...product, erp: { ...product.erp, price: 4 } }),
    /INVALID_RESPONSE/,
  );
  assert.throws(
    () => api.parseAdminProduct({ ...product, publication: 'published' }),
    /INVALID_RESPONSE/,
  );
});
test('save sends only editorial draft + revision; publish is a separate CSRF mutation; no automatic retry', async () => {
  const original = global.fetch;
  const signal = new AbortController().signal;
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    return Response.json({ ...product, revision: 2 });
  };
  try {
    await api.saveAdminProduct(product.id, 1, draft, 'fixture-csrf', signal);
    assert.equal(
      notifications,
      0,
      'draft save must not refresh public content',
    );
    assert.equal(calls[0].url, '/api/admin/products/id%2Fone');
    assert.deepEqual(JSON.parse(calls[0].options.body), { revision: 1, draft });
    assert.equal(calls[0].options.headers['X-CSRF-Token'], 'fixture-csrf');
    assert.equal(calls[0].options.credentials, 'same-origin');
    assert.equal(calls[0].options.cache, 'no-store');
    for (const status of [401, 403, 409, 422, 503]) {
      let count = 0;
      global.fetch = async () => {
        count++;
        return Response.json(
          { error: { code: 'REVISION_CONFLICT' } },
          { status },
        );
      };
      await assert.rejects(
        api.saveAdminProduct(product.id, 1, draft, 'csrf', signal),
        error => error.status === status,
      );
      assert.equal(count, 1);
    }
    global.fetch = async (url, options) => {
      assert.equal(url, '/api/admin/products/id%2Fone/publish');
      assert.deepEqual(JSON.parse(options.body), { revision: 1 });
      return Response.json({
        contractVersion: 1,
        product: {
          ...product,
          revision: 2,
          publication: 'published',
          published: {
            revision: 2,
            content: draft,
            publishedAt: product.updatedAt,
            publishedBy: 'staff',
          },
        },
        catalogVersion: 'new',
        invalidation: 'pending',
      });
    };
    assert.equal(
      (await api.publishAdminProduct(product.id, 1, 'csrf', signal))
        .invalidation,
      'pending',
    );
    assert.equal(
      notifications,
      1,
      'pending publish must refresh public queries immediately',
    );
    global.fetch = async () =>
      new Response('<html>gateway</html>', { status: 502 });
    await assert.rejects(
      api.loadAdminProduct(product.id, signal),
      error => error.status === 502,
    );
    global.fetch = async () => new Response('{');
    await assert.rejects(
      api.loadAdminProduct(product.id, signal),
      /INVALID_RESPONSE/,
    );
  } finally {
    global.fetch = original;
  }
});
test('preview allows incomplete names only here, binds revision and accepts only staff media URLs', async () => {
  const original = global.fetch;
  const signal = new AbortController().signal;
  const preview = {
    contractVersion: 1,
    revision: 1,
    catalogVersion: 'v1',
    product: {
      id: product.id,
      name: '',
      description: '<script>text only</script>',
      price: null,
      stock: 0,
      gallery: [
        { id: 'asset', url: '/api/admin/media/asset/preview', alt: '' },
      ],
    },
  };
  try {
    global.fetch = async () => Response.json(preview);
    assert.equal(
      (await api.loadProductPreview(product.id, 1, signal)).name,
      'Без названия',
    );
    await assert.rejects(
      api.loadProductPreview(product.id, 2, signal),
      error => error.status === 409,
    );
    global.fetch = async () =>
      Response.json({
        ...preview,
        product: {
          ...preview.product,
          gallery: [{ id: 'asset', url: '/api/media/asset' }],
        },
      });
    await assert.rejects(
      api.loadProductPreview(product.id, 1, signal),
      /INVALID_RESPONSE/,
    );
    const file = new File(['fixture'], 'test.png', { type: 'image/png' });
    global.fetch = async (url, options) => {
      assert.equal(url, '/api/admin/media');
      assert.equal(options.body.get('productExternalId'), product.id);
      assert.equal(options.headers['Content-Type'], undefined);
      return Response.json(
        {
          contractVersion: 1,
          asset: {
            id: 'asset',
            productExternalId: product.id,
            previewUrl: '/api/admin/media/asset/preview',
          },
        },
        { status: 201 },
      );
    };
    assert.deepEqual(
      await api.uploadProductImage(product.id, file, 'csrf', signal),
      { assetId: 'asset', alt: '' },
    );
    await assert.rejects(
      api.uploadProductImage(
        product.id,
        new File(['x'], 'bad.svg', { type: 'image/svg+xml' }),
        'csrf',
        signal,
      ),
      /INVALID_IMAGE/,
    );
  } finally {
    global.fetch = original;
  }
});
test('list rejects inconsistent pagination, validates summaries and encodes literal filters', async () => {
  const original = global.fetch;
  try {
    const item = {
      id: 'one',
      slug: 'one',
      name: '',
      article: null,
      revision: 1,
      publication: 'draft',
      hasUnpublishedChanges: true,
      erpPresence: 'missing',
      updatedAt: product.updatedAt,
      updatedBy: 'staff',
    };
    global.fetch = async url => {
      const query = new URL(url, 'http://fixture.invalid').searchParams;
      assert.equal(query.get('q'), 'a&b');
      assert.equal(query.get('erp'), 'missing');
      return Response.json({
        contractVersion: 1,
        items: [item],
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
    };
    const filters = {
      q: 'a&b',
      categoryId: '',
      publication: '',
      erp: 'missing',
    };
    assert.equal(
      (await api.loadAdminProducts(filters, 1, new AbortController().signal))
        .total,
      1,
    );
    global.fetch = async () =>
      Response.json({
        contractVersion: 1,
        items: [],
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
    await assert.rejects(
      api.loadAdminProducts(filters, 1, new AbortController().signal),
      /INVALID_RESPONSE/,
    );
  } finally {
    global.fetch = original;
  }
});
