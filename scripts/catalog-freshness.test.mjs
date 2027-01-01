import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
import { QueryClient, InfiniteQueryObserver } from '@tanstack/react-query';
import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

function load(path, dependencies = {}) {
  const exports = {};
  new Function(
    'exports',
    'require',
    ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
      fileName: path,
    }).outputText,
  )(exports, name => {
    assert.ok(dependencies[name], `Missing dependency ${name}`);
    return dependencies[name];
  });
  return exports;
}
const freshness = load('src/shared/api/catalogFreshness.ts');
const parsers = load('src/shared/api/parseProduct.ts');
const treeApi = load('src/shared/api/catalogTree.ts');

test('public proxy preserves error status/body, cache and opaque version headers; never forwards validators', async t => {
  const { proxyPublicCatalog } = load('src/shared/api/proxyPublicCatalog.ts', {
    '@/shared/utils/getApiUrl': { getApiUrl: () => 'http://fixture' },
  });
  let upstream;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'http://fixture/api/product?page=2');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers, undefined);
    assert.ok(options.signal instanceof AbortSignal);
    return upstream;
  });
  const request = new Request('http://local/api/product?page=2', {
    headers: { 'If-None-Match': 'stale' },
  });
  for (const status of [200, 400, 404, 503]) {
    const body =
      status === 200 ? '[{"id":"one"}]' : '{"code":"UPSTREAM_FAILURE"}';
    upstream = new Response(body, {
      status,
      headers: {
        'Cache-Control': 'no-store',
        'X-Catalog-Version': 'opaque:erp/references+publication',
        'X-Catalog-Contract-Version': '1',
        'X-Total': '41',
      },
    });
    const response = await proxyPublicCatalog(request, 'product?page=2');
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(
      response.headers.get('x-catalog-version'),
      'opaque:erp/references+publication',
    );
    assert.equal(response.headers.get('x-total'), '41');
    assert.equal(await response.text(), body);
  }
  for (const body of ['', '<html>', '{']) {
    upstream = new Response(body);
    const response = await proxyPublicCatalog(request, 'product?page=2');
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});

test('desktop and mobile search errors never also report a successful empty result', () => {
  for (const component of ['HeaderSearchField', 'MobileHeaderSearchField']) {
    for (const failure of ['search', 'tree', null]) {
      let state = 0;
      const { default: Search } = load(
        `src/components/header/components/${component}/${component}.tsx`,
        {
          react: {
            ...React,
            default: React,
            useState: () => [state++ === 0 ? 'Товар' : true, () => {}],
          },
          'react/jsx-runtime': jsxRuntime,
          'next/navigation': { useRouter: () => ({}) },
          [`./${component}.module.scss`]: { default: {} },
          '../../hooks/useDebounce': { useDebounce: value => value },
          '@/shared/hooks/useProductSearch': {
            useProductSearch: () => ({
              isError: failure === 'search',
              isFetching: false,
              data: [],
              refetch: () => {},
            }),
          },
          '@/shared/hooks/useCatalogTree': {
            useCatalogTree: () => ({
              isError: failure === 'tree',
              data: { categories: [] },
            }),
          },
          '@/shared/utils/productAvailability': {
            productAvailabilityText: () => '',
          },
          'react-icons/fa': { FaSearch: () => null, FaTimes: () => null },
        },
      );
      const html = renderToStaticMarkup(React.createElement(Search));
      if (failure) {
        assert.doesNotMatch(html, /Ничего не найдено/);
        assert.match(
          html,
          failure === 'search'
            ? /Не удалось обновить результаты поиска/
            : /Категории временно недоступны/,
        );
      } else assert.match(html, /Ничего не найдено/);
    }
  }
});

test('a version change between pages never appends mixed data and a new query starts at page one', async t => {
  const client = new QueryClient();
  let options;
  const { useCategoryProducts } = load(
    'src/app/(storefront)/catalog/[category]/hooks/useCategoryProducts.ts',
    {
      '@/shared/api/catalogFreshness': freshness,
      '@/shared/api/catalogPriceParams': load(
        'src/shared/api/catalogPriceParams.ts',
      ),
      '@/shared/api/catalogTree': treeApi,
      '@/shared/api/parseProduct': parsers,
      '@/constants/catalogs': { PAGE_SIZE: 20 },
      '@tanstack/react-query': {
        useQueryClient: () => client,
        useInfiniteQuery: value => {
          options = value;
        },
      },
    },
  );
  let version = 'v1';
  const pages = [];
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(init.cache, 'no-store');
    if (path === '/api/catalog-tree')
      return Response.json({
        contractVersion: 1,
        catalogVersion: version,
        categories: [],
      });
    const page = Number(
      new URL(path, 'http://fixture').searchParams.get('page'),
    );
    pages.push(page);
    return Response.json({
      contractVersion: 1,
      catalogVersion: version,
      category: 'root',
      products: [{ id: `${version}-${page}`, name: version, price: page }],
      page,
      totalPages: 3,
      total: 41,
    });
  });
  const filters = {
    selectedCategories: [],
    priceRange: { min: 0, max: 100000 },
    inStock: false,
    sort: 'name-asc',
  };
  useCategoryProducts('root', filters, null, version);
  assert.equal(options.staleTime, 0);
  assert.ok(options.refetchInterval <= 30000);
  assert.equal(options.refetchOnWindowFocus, 'always');
  const observer = new InfiniteQueryObserver(client, {
    ...options,
    retry: false,
  });
  await observer.refetch();
  await observer.fetchNextPage();
  assert.equal(observer.getCurrentResult().data.pages.length, 2);
  version = 'opaque:v2+publication';
  await observer.fetchNextPage();
  assert.equal(observer.getCurrentResult().data.pages.length, 2);
  assert.equal(observer.getCurrentResult().isError, true);
  assert.equal(client.getQueryData(['catalog-tree']).catalogVersion, version);
  useCategoryProducts('root', filters, null, version);
  observer.setOptions({ ...options, retry: false });
  await observer.refetch();
  assert.deepEqual(observer.getCurrentResult().data.pageParams, [1]);
  assert.equal(
    observer.getCurrentResult().data.pages[0].catalogVersion,
    version,
  );
  assert.deepEqual(pages, [1, 2, 3, 1]);
  observer.destroy();
  client.clear();
});

test('home preserves SSR initialData before the tree query resolves and rejects mixed-version showcases', async t => {
  const client = new QueryClient();
  let options;
  const { default: HomeCatalogShowcases } = load(
    'src/shared/components/catalog/HomeCatalogShowcases.tsx',
    {
      'react/jsx-runtime': jsxRuntime,
      '@tanstack/react-query': {
        useQueryClient: () => client,
        useQuery: value => {
          options = value;
          return {
            data: value.initialData,
            isPending: value.initialData === undefined,
          };
        },
      },
      '@/shared/hooks/useCatalogTree': {
        useCatalogTree: () => ({ isPending: true }),
      },
      '@/shared/api/catalogFreshness': freshness,
      '@/shared/api/catalogPriceParams': load(
        'src/shared/api/catalogPriceParams.ts',
      ),
      '@/shared/api/catalogTree': treeApi,
      '@/shared/api/parseProduct': parsers,
      './CatalogShowcaseList': { default: () => null },
    },
  );
  const initialTree = {
    contractVersion: 1,
    catalogVersion: 'v1',
    categories: [
      { id: 'a', parentId: null },
      { id: 'b', parentId: null },
    ],
  };
  const showcases = [{ catalogVersion: 'v1', categoryId: 'a', products: [] }];
  const rendered = HomeCatalogShowcases({ initialTree, showcases });
  assert.equal(
    rendered.props.isLoading,
    false,
    'SSR must render server showcases rather than just a loader',
  );
  assert.deepEqual(options.queryKey, ['showcase', 'home', 'v1']);
  assert.equal(options.initialData, showcases);
  HomeCatalogShowcases({
    initialTree,
    showcases: [{ ...showcases[0], catalogVersion: 'v2' }],
  });
  assert.equal(
    options.initialData,
    undefined,
    'mismatched server response cannot seed an old key',
  );
  t.mock.method(globalThis, 'fetch', async path =>
    path === '/api/catalog-tree'
      ? Response.json({
          contractVersion: 1,
          catalogVersion: 'v2',
          categories: [],
        })
      : Response.json({
          contractVersion: 1,
          catalogVersion: path.includes('/a?') ? 'v1' : 'v2',
          category: '',
          products: [],
          page: 1,
          totalPages: 0,
          total: 0,
        }),
  );
  await assert.rejects(
    options.queryFn({ signal: new AbortController().signal }),
    /Каталог обновился/,
  );
  assert.equal(client.getQueryData(['catalog-tree']).catalogVersion, 'v2');
  client.clear();
});

test('search and detail reject a response for another public token instead of caching it under the old key', async t => {
  const client = new QueryClient();
  let options;
  const queries = {
    useQueryClient: () => client,
    useQuery: value => {
      options = value;
      return { data: value.initialData };
    },
  };
  const { useProductSearch } = load('src/shared/hooks/useProductSearch.ts', {
    '@tanstack/react-query': queries,
    '@/shared/api/catalogFreshness': freshness,
    '@/shared/api/catalogTree': treeApi,
    '@/shared/api/parseProduct': parsers,
  });
  const dto = {
    id: 'item',
    name: 'Updated',
    price: 42,
    contractVersion: 1,
    catalogVersion: 'v2',
  };
  t.mock.method(globalThis, 'fetch', async path =>
    path === '/api/catalog-tree'
      ? Response.json({
          contractVersion: 1,
          catalogVersion: 'v2',
          categories: [],
        })
      : path.startsWith('/api/search')
        ? Response.json({
            contractVersion: 1,
            catalogVersion: 'v2',
            results: [dto],
          })
        : Response.json(dto),
  );
  useProductSearch('товар', 'v1', true);
  assert.deepEqual(options.queryKey, ['search', 'товар', 'v1']);
  await assert.rejects(
    options.queryFn({ signal: new AbortController().signal }),
    /Каталог обновился/,
  );
  assert.equal(client.getQueryData(['catalog-tree']).catalogVersion, 'v2');

  let tree = { contractVersion: 1, catalogVersion: 'v1', categories: [] };
  const { default: ProductPageClient } = load(
    'src/app/(storefront)/product/[id]/ProductPageClient.tsx',
    {
      react: { ...React, default: React },
      'react/jsx-runtime': jsxRuntime,
      '@tanstack/react-query': queries,
      '@/shared/api/catalogFreshness': freshness,
      '@/shared/api/catalogPriceParams': load(
        'src/shared/api/catalogPriceParams.ts',
      ),
      '@/shared/api/catalogTree': treeApi,
      '@/shared/api/parseProduct': parsers,
      '@/shared/hooks/useCatalogTree': {
        useCatalogTree: () => ({ data: tree }),
      },
      '@/hooks/useAnalyticsTracking': {
        useProductTracking: () => ({ trackProductView: () => {} }),
      },
      '@/shared/components/container/Container': {
        default: ({ children }) => React.createElement('main', null, children),
      },
      '@/shared/components/productCard/ProductPresentation': {
        default: () => null,
      },
      '@/shared/components/quantityToggleButton/QuantityToggleButton': {
        default: () => null,
      },
      '@/shared/components/seo/Breadcrumbs': { default: () => null },
    },
  );
  const initialProduct = parsers.parseProduct({ ...dto, catalogVersion: 'v1' });
  renderToStaticMarkup(
    React.createElement(ProductPageClient, {
      product: initialProduct,
      initialTree: tree,
    }),
  );
  assert.deepEqual(options.queryKey, ['product', 'item', 'v1']);
  await assert.rejects(
    options.queryFn({ signal: new AbortController().signal }),
    /Каталог обновился/,
  );
  tree = client.getQueryData(['catalog-tree']);
  renderToStaticMarkup(
    React.createElement(ProductPageClient, {
      product: initialProduct,
      initialTree: tree,
    }),
  );
  assert.deepEqual(options.queryKey, ['product', 'item', 'v2']);
  assert.equal(options.initialData, undefined);
  assert.equal(parsers.parseProduct(dto).catalogVersion, 'v2');
  assert.throws(() => parsers.parseProduct({ ...dto, catalogVersion: 2 }));
  assert.throws(() =>
    parsers.parseProductSearch({
      contractVersion: 2,
      catalogVersion: 'v1',
      results: [],
    }),
  );
  client.clear();
});

test('staff diagnostics validate scope and counts, preserve failures and never send a mutation', async t => {
  const session = load('src/shared/api/adminSession.ts');
  const { loadCatalogFreshness } = load('src/shared/api/adminFreshness.ts', {
    './adminSession': session,
  });
  let response;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/admin/catalog-freshness');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.method, undefined);
    return response;
  });
  const data = {
    contractVersion: 1,
    scope: 'backend',
    policy: 'no-store',
    invalidation: 'pending',
    pending: { erp: 0, references: 1, publications: 0, imports: 0 },
  };
  response = Response.json(data);
  assert.equal(
    (await loadCatalogFreshness(new AbortController().signal)).invalidation,
    'pending',
  );
  for (const change of [
    { scope: 'all' },
    { pending: {} },
    { policy: 'public' },
  ]) {
    response = Response.json({ ...data, ...change });
    await assert.rejects(
      loadCatalogFreshness(new AbortController().signal),
      /INVALID_RESPONSE/,
    );
  }
  for (const status of [401, 403, 503]) {
    response = Response.json({}, { status });
    await assert.rejects(
      loadCatalogFreshness(new AbortController().signal),
      error => error.status === status,
    );
  }
});

test('mutation signals refresh this document and other tabs even when browser storage fails', t => {
  const window = new EventTarget();
  let written = 0;
  window.localStorage = {
    setItem: () => {
      written++;
    },
  };
  globalThis.window = window;
  t.after(() => {
    delete globalThis.window;
  });
  let refreshes = 0;
  const unsubscribe = freshness.subscribeCatalogChanges(() => refreshes++);
  freshness.notifyCatalogChanged();
  assert.equal(refreshes, 1);
  assert.equal(written, 1);
  const event = new Event('storage');
  Object.defineProperty(event, 'key', { value: 'catalog-refresh' });
  window.dispatchEvent(event);
  assert.equal(refreshes, 2);
  window.localStorage.setItem = () => {
    throw new Error('Storage disabled');
  };
  freshness.notifyCatalogChanged();
  assert.equal(refreshes, 3);
  unsubscribe();
  freshness.notifyCatalogChanged();
  assert.equal(refreshes, 3);
});
