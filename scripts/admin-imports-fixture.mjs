// AC-06/07/08/09 DTO fixture. No archive extraction, database or production calls.
import { randomUUID } from 'node:crypto';

export function createImportsFixture() {
  const jobs = [];
  let activeImportId = null;
  let mode = '';
  const reports = new Map();
  const record = job => {
    job.updatedAt = new Date().toISOString();
    job.revision++;
    job.history.push({
      state: job.state,
      at: job.updatedAt,
      actor: 'fixture-staff',
      code: null,
    });
  };
  const prepare = job => {
    job.state = 'ready';
    job.reportVersion = randomUUID();
    job.baseImportId = activeImportId;
    job.reviewId = null;
    reports.set(
      job.reportVersion,
      Array.from({ length: 51 }, (_, index) => ({
        externalId: `product-${index}`,
        change: index === 1 ? 'changed' : index === 2 ? 'missing' : 'new',
        fields: [
          {
            name: 'price',
            before: index === 1 ? 10 : null,
            after: index === 2 ? null : 12,
          },
        ],
        issues:
          index === 0
            ? [{ severity: 'warning', code: 'CATALOG_SHRINK', field: null }]
            : [],
      })),
    );
    record(job);
  };
  const dto = job => {
    const { reviewId, ...data } = job;
    return {
      ...data,
      canApply:
        job.state === 'ready' &&
        Boolean(reviewId) &&
        job.baseImportId === activeImportId,
    };
  };
  const page = (items, query, fallback) => {
    const page = Number(query.get('page') || 1),
      limit = Number(query.get('limit') || fallback);
    return {
      items: items.slice((page - 1) * limit, page * limit),
      page,
      limit,
      total: items.length,
      totalPages: Math.ceil(items.length / limit),
    };
  };
  function handle(req, res, body, origin) {
    const url = new URL(req.url, 'http://fixture');
    if (!/^\/api\/admin\/(imports(?:\/|$)|products$)/.test(url.pathname))
      return false;
    const send = (status, data) => {
      res
        .writeHead(status)
        .end(JSON.stringify({ contractVersion: 1, ...data }));
      return true;
    };
    const fail = (status, code) =>
      send(status, { error: { code, message: 'Fixture rejection' } });
    if (!origin) return fail(401, 'AUTH_REQUIRED');
    if (
      req.method === 'POST' &&
      (req.headers.origin !== origin ||
        req.headers['x-csrf-token'] !== 'c'.repeat(43))
    )
      return fail(403, 'CSRF_INVALID');
    if (url.pathname === '/api/admin/products')
      return send(200, {
        items: [{}],
        page: 1,
        limit: 1,
        total: 3,
        totalPages: 3,
      });
    if (url.pathname === '/api/admin/imports') {
      if (req.method === 'GET')
        return send(200, page(jobs.map(dto), url.searchParams, 20));
      if (
        !req.headers['content-type']?.startsWith(
          'multipart/form-data; boundary=',
        ) ||
        !body.includes('name="file"; filename=')
      )
        return fail(400, 'INVALID_BODY');
      const now = new Date().toISOString();
      const job = {
        id: randomUUID(),
        state: 'uploaded',
        revision: 1,
        createdAt: now,
        updatedAt: now,
        createdBy: 'fixture-staff',
        heartbeatAt: null,
        progress: { phase: 'uploaded', processed: 0, total: null },
        baseImportId: null,
        reportVersion: null,
        error: null,
        result: null,
        history: [
          { state: 'uploaded', at: now, actor: 'fixture-staff', code: null },
        ],
        reviewId: null,
      };
      jobs.unshift(job);
      setTimeout(() => {
        prepare(job);
      }, 100);
      if (mode === 'drop-upload') {
        mode = '';
        res.destroy();
        return true;
      }
      return send(202, { job: dto(job) });
    }
    const [, id, action] =
      url.pathname.match(/^\/api\/admin\/imports\/([^/]+)(?:\/([^/]+))?$/) ||
      [];
    const job = jobs.find(job => job.id === id);
    if (!job) return fail(404, 'IMPORT_NOT_FOUND');
    if (!action) return send(200, { job: dto(job) });
    if (action === 'report') {
      if (!job.reportVersion) return fail(409, 'INVALID_STATE');
      return send(200, {
        jobId: id,
        reportVersion: job.reportVersion,
        baseImportId: job.baseImportId,
        stale: job.baseImportId !== activeImportId,
        canApply: dto(job).canApply,
        summary: {
          new: 49,
          changed: 1,
          missing: 1,
          unchanged: 0,
          errors: 0,
          warnings: 1,
        },
        ...page(reports.get(job.reportVersion), url.searchParams, 50),
      });
    }
    const input = JSON.parse(body);
    if (['review', 'apply'].includes(action)) {
      if (
        input.reportVersion !== job.reportVersion ||
        job.baseImportId !== activeImportId
      )
        return fail(409, 'REPORT_STALE');
      if (action === 'review') {
        if (job.state !== 'ready') return fail(409, 'INVALID_STATE');
        job.reviewId = randomUUID();
        job.revision++;
        return send(200, {
          reviewId: job.reviewId,
          reportVersion: job.reportVersion,
          baseImportId: job.baseImportId,
        });
      }
      if (!job.reviewId || input.reviewId !== job.reviewId)
        return fail(409, 'INVALID_STATE');
      if (job.state === 'applied') return send(200, { job: dto(job) });
      job.state = 'applying';
      record(job);
      setTimeout(() => {
        activeImportId = randomUUID();
        job.state = 'applied';
        job.result = {
          appliedAt: new Date().toISOString(),
          invalidation: 'complete',
        };
        record(job);
      }, 100);
      if (mode === 'drop-apply') {
        mode = '';
        res.destroy();
        return true;
      }
      return send(202, { job: dto(job) });
    }
    if (input.revision !== job.revision) return fail(409, 'REVISION_CONFLICT');
    if (action === 'recalculate' && job.state === 'ready') {
      job.state = 'validating';
      job.reportVersion = null;
      job.reviewId = null;
      record(job);
      setTimeout(() => prepare(job), 100);
      return send(202, { job: dto(job) });
    }
    if (action === 'cancel' && ['uploaded', 'ready'].includes(job.state)) {
      job.state = 'cancelled';
      record(job);
      return send(202, { job: dto(job) });
    }
    return fail(409, 'INVALID_STATE');
  }
  return {
    handle,
    control(path) {
      if (path === '/imports/stale') activeImportId = randomUUID();
      if (path === '/imports/drop-upload') mode = 'drop-upload';
      if (path === '/imports/drop-apply') mode = 'drop-apply';
      return path.startsWith('/imports/');
    },
  };
}
