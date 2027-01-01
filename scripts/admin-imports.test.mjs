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
const api = loadModule('src/shared/api/adminImports.ts', {
  './catalogFreshness': {
    notifyCatalogChanged: () => {
      notifications++;
    },
  },
  './adminSession': session,
});
const version = '11111111-1111-4111-8111-111111111111';
const reviewId = '22222222-2222-4222-8222-222222222222';
const job = {
  id: 'fixture',
  state: 'ready',
  revision: 1,
  createdAt: new Date().toISOString(),
  createdBy: 'staff',
  createdByName: 'Vlad',
  updatedAt: new Date().toISOString(),
  heartbeatAt: null,
  progress: { phase: 'ready', processed: 1, total: 1 },
  baseImportId: null,
  reportVersion: version,
  canApply: true,
  error: null,
  result: null,
  history: [],
};
const report = {
  contractVersion: 1,
  jobId: job.id,
  reportVersion: version,
  baseImportId: null,
  canApply: true,
  stale: false,
  summary: {
    new: 1,
    changed: 0,
    missing: 0,
    unchanged: 0,
    warnings: 1,
    errors: 0,
  },
  items: [
    {
      externalId: 'one',
      name: 'Наименование товара',
      change: 'new',
      fields: [{ name: 'price', before: null, after: 12 }],
      issues: [{ severity: 'warning', code: 'WARNING', field: null }],
    },
  ],
  page: 1,
  limit: 50,
  total: 1,
  totalPages: 1,
};
const review = { reviewId, reportVersion: version, baseImportId: null };

test('job/report DTO boundary rejects malformed data, pagination and unsafe values', () => {
  assert.equal(api.parseImportJob(job).id, job.id);
  assert.equal(api.parseImportJob(job).createdByName, 'Vlad');
  assert.equal(
    api.parseImportReport(report, job.id, 1).items[0].name,
    'Наименование товара',
  );
  const legacyJob = { ...job };
  delete legacyJob.createdByName;
  assert.equal(api.parseImportJob(legacyJob).id, job.id);
  const legacyItem = { ...report.items[0] };
  delete legacyItem.name;
  assert.equal(
    api.parseImportReport({ ...report, items: [legacyItem] }, job.id, 1)
      .items[0].name,
    null,
  );
  assert.throws(() =>
    api.parseImportJob({ ...job, createdByName: { password: 'bad' } }),
  );
  assert.throws(() =>
    api.parseImportJob({ ...job, createdByName: 'x'.repeat(201) }),
  );
  assert.throws(() =>
    api.parseImportJob({
      ...job,
      history: [
        {
          state: 'ready',
          at: job.createdAt,
          actor: 'staff',
          code: null,
          actorName: [],
        },
      ],
    }),
  );
  assert.throws(() =>
    api.parseImportReport(
      { ...report, items: [{ ...report.items[0], name: 'x'.repeat(301) }] },
      job.id,
      1,
    ),
  );
  assert.equal(api.parseImportReport(report, job.id, 1).summary.warnings, 1);
  for (const patch of [
    { state: 'unknown' },
    { revision: 0 },
    { progress: null },
    { createdAt: 'bad' },
    { canApply: 1 },
    { id: '../me' },
    { result: {} },
  ])
    assert.throws(() => api.parseImportJob({ ...job, ...patch }));
  for (const patch of [
    { contractVersion: 2 },
    { jobId: 'another' },
    { stale: 'false' },
    { summary: {} },
    { totalPages: 2 },
    { items: [] },
    {
      items: [
        {
          ...report.items[0],
          fields: [{ name: 'price', before: {}, after: null }],
        },
      ],
    },
  ])
    assert.throws(() =>
      api.parseImportReport({ ...report, ...patch }, job.id, 1),
    );
});

test('apply requires current ready report, server permission and in-memory review', () => {
  assert.equal(api.canApplyReport(job, report, review), true);
  for (const state of [
    'uploaded',
    'validating',
    'applying',
    'applied',
    'failed',
    'cancelled',
  ])
    assert.equal(api.canApplyReport({ ...job, state }, report, review), false);
  assert.equal(api.canApplyReport(job, report, null), false);
  assert.equal(
    api.canApplyReport({ ...job, canApply: false }, report, review),
    false,
  );
  for (const patch of [
    { stale: true },
    { reportVersion: reviewId },
    { baseImportId: 'other' },
    { jobId: 'other' },
    { canApply: false },
    { summary: { ...report.summary, errors: 1 } },
  ])
    assert.equal(
      api.canApplyReport(job, { ...report, ...patch }, review),
      false,
    );
  assert.equal(
    api.canApplyReport(job, report, { ...review, reportVersion: reviewId }),
    false,
  );
});

test('multipart upload has no manual content-type; mutations send exact CSRF/report credentials once', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return Response.json({ contractVersion: 1, job }, { status: 202 });
  });
  const controller = new AbortController();
  await api.uploadImport(
    new File(['fixture'], 'export.7z'),
    'csrf',
    controller.signal,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.body.get('file').name, 'export.7z');
  assert.equal(calls[0].options.headers['Content-Type'], undefined);
  assert.equal(calls[0].options.headers['X-CSRF-Token'], 'csrf');
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.equal(calls[0].options.cache, 'no-store');
  await api.mutateImport(
    job.id,
    'apply',
    { reportVersion: version, reviewId },
    'csrf',
    controller.signal,
  );
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    reportVersion: version,
    reviewId,
  });
  await assert.rejects(
    api.uploadImport(
      new File(['bad'], 'export.zip'),
      'csrf',
      controller.signal,
    ),
  );
  assert.equal(calls.length, 2);
});

test('lost responses, HTTP errors and broken JSON never automatically repeat a mutation or expose server messages', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    throw new TypeError('network secret');
  });
  await assert.rejects(
    api.mutateImport(
      job.id,
      'apply',
      review,
      'csrf',
      new AbortController().signal,
    ),
  );
  assert.equal(calls, 1);
  for (const status of [401, 403, 409, 429, 503]) {
    globalThis.fetch = async () =>
      Response.json(
        {
          error: {
            code: status === 409 ? 'REPORT_STALE' : 'FAIL',
            message: '/private/secret',
          },
        },
        { status },
      );
    await assert.rejects(
      api.loadImport(job.id, new AbortController().signal),
      error =>
        error.status === status &&
        !api.importErrorMessage(error).includes('secret'),
    );
  }
  globalThis.fetch = async () =>
    new Response('<html>secret</html>', { status: 200 });
  await assert.rejects(
    api.loadImport(job.id, new AbortController().signal),
    error => error.code === 'INVALID_RESPONSE',
  );
});

test('applied pending import triggers refetch on direct success or recovery, without replaying apply', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return Response.json({
      contractVersion: 1,
      job: {
        ...job,
        state: 'applied',
        result: { appliedAt: job.updatedAt, invalidation: 'pending' },
      },
    });
  });
  await api.mutateImport(
    job.id,
    'apply',
    review,
    'csrf',
    new AbortController().signal,
  );
  assert.equal(notifications, 1);
  await api.loadImport(job.id, new AbortController().signal);
  assert.equal(
    notifications,
    1,
    'stable history reads must not keep invalidating other tabs',
  );
  assert.equal(calls, 2);
});
