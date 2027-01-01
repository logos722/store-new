import { notifyCatalogChanged } from './catalogFreshness';
import { AdminApiError } from './adminSession';

export const importStates = [
  'uploaded',
  'validating',
  'ready',
  'applying',
  'applied',
  'failed',
  'cancelled',
] as const;
export type ImportState = (typeof importStates)[number];
export interface ImportJob {
  id: string;
  state: ImportState;
  revision: number;
  createdAt: string;
  createdBy: string;
  createdByName?: string | null;
  updatedAt: string;
  heartbeatAt: string | null;
  progress: { phase: string; processed: number; total: number | null };
  baseImportId: string | null;
  reportVersion: string | null;
  canApply: boolean;
  error: { code: string } | null;
  result: { appliedAt: string; invalidation: string } | null;
  history: {
    state: ImportState;
    at: string;
    actor: string;
    actorName?: string | null;
    code: string | null;
  }[];
}
export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
export interface ImportReport extends Page<ReportItem> {
  jobId: string;
  reportVersion: string;
  baseImportId: string | null;
  summary: {
    new: number;
    changed: number;
    missing: number;
    unchanged: number;
    errors: number;
    warnings: number;
  };
  stale: boolean;
  canApply: boolean;
}
export interface ReportItem {
  name?: string | null;
  externalId: string | null;
  change: 'new' | 'changed' | 'missing' | 'unchanged' | 'validation';
  fields: {
    name: string;
    before: string | number | null;
    after: string | number | null;
  }[];
  issues: {
    severity: 'warning' | 'error';
    code: string;
    field: string | null;
  }[];
}
export interface ReviewedReport {
  reviewId: string;
  reportVersion: string;
  baseImportId: string | null;
}

const invalid = (): never => {
  throw new AdminApiError(502, 'INVALID_RESPONSE');
};
function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : invalid();
}
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;
const count = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;
const nullableText = (value: unknown) => value === null || text(value);
const optionalName = (value: unknown, max: number) =>
  value === undefined || value === null || (text(value) && value.length <= max);
const date = (value: unknown) =>
  text(value) && Number.isFinite(Date.parse(value));
const uuid = (value: unknown) => text(value) && /^[a-f0-9-]{36}$/.test(value);
export const validJobId = (value: unknown): value is string =>
  text(value) && /^[A-Za-z0-9_-]{1,200}$/.test(value);
function envelope(value: unknown) {
  const data = object(value);
  if (data.contractVersion !== 1) invalid();
  return data;
}

export function parseImportJob(value: unknown): ImportJob {
  const data = object(value),
    progress = object(data.progress);
  if (
    !validJobId(data.id) ||
    !importStates.includes(data.state as ImportState) ||
    !count(data.revision) ||
    data.revision < 1 ||
    !date(data.createdAt) ||
    !text(data.createdBy) ||
    !optionalName(data.createdByName, 200) ||
    !date(data.updatedAt) ||
    !(data.heartbeatAt === null || date(data.heartbeatAt)) ||
    !text(progress.phase) ||
    !count(progress.processed) ||
    !(progress.total === null || count(progress.total)) ||
    !nullableText(data.baseImportId) ||
    !(data.reportVersion === null || uuid(data.reportVersion)) ||
    typeof data.canApply !== 'boolean' ||
    !Array.isArray(data.history)
  )
    invalid();
  const history = (data.history as unknown[]).map(value => {
    const entry = object(value);
    if (
      !importStates.includes(entry.state as ImportState) ||
      !date(entry.at) ||
      !text(entry.actor) ||
      !optionalName(entry.actorName, 200) ||
      !nullableText(entry.code)
    )
      invalid();
    return entry as ImportJob['history'][number];
  });
  const error = data.error === null ? null : object(data.error);
  if (error && !text(error.code)) invalid();
  const result = data.result === null ? null : object(data.result);
  if (
    result &&
    (!date(result.appliedAt) ||
      !['pending', 'complete'].includes(String(result.invalidation)))
  )
    invalid();
  return { ...data, progress, history, error, result } as unknown as ImportJob;
}

function parsePage<T>(
  data: Record<string, unknown>,
  page: number,
  limit: number,
  parse: (value: unknown) => T,
): Page<T> {
  if (
    data.page !== page ||
    data.limit !== limit ||
    !count(data.total) ||
    data.totalPages !== Math.ceil(data.total / limit) ||
    !Array.isArray(data.items)
  )
    invalid();
  const items = (data.items as unknown[]).map(parse);
  if (
    items.length !==
    Math.max(0, Math.min(limit, Number(data.total) - (page - 1) * limit))
  )
    invalid();
  return {
    items,
    page,
    limit,
    total: Number(data.total),
    totalPages: Number(data.totalPages),
  };
}

export function parseImportReport(
  value: unknown,
  id: string,
  page: number,
): ImportReport {
  const data = envelope(value),
    summary = object(data.summary);
  if (
    data.jobId !== id ||
    !uuid(data.reportVersion) ||
    !nullableText(data.baseImportId) ||
    typeof data.stale !== 'boolean' ||
    typeof data.canApply !== 'boolean' ||
    !['new', 'changed', 'missing', 'unchanged', 'errors', 'warnings'].every(
      key => count(summary[key]),
    )
  )
    invalid();
  const pagination = parsePage(data, page, 50, value => {
    const item = object(value);
    if (
      !nullableText(item.externalId) ||
      !optionalName(item.name, 300) ||
      !['new', 'changed', 'missing', 'unchanged', 'validation'].includes(
        String(item.change),
      ) ||
      !Array.isArray(item.fields) ||
      !Array.isArray(item.issues)
    )
      invalid();
    const fields = (item.fields as unknown[]).map(value => {
      const field = object(value);
      const scalar = (value: unknown) =>
        value === null ||
        typeof value === 'string' ||
        (typeof value === 'number' && Number.isFinite(value));
      if (!text(field.name) || !scalar(field.before) || !scalar(field.after))
        invalid();
      return field;
    });
    const issues = (item.issues as unknown[]).map(value => {
      const issue = object(value);
      if (
        !['warning', 'error'].includes(String(issue.severity)) ||
        !text(issue.code) ||
        !nullableText(issue.field)
      )
        invalid();
      return { severity: issue.severity, code: issue.code, field: issue.field };
    });
    return {
      externalId: item.externalId,
      name: item.name ?? null,
      change: item.change,
      fields,
      issues,
    } as ReportItem;
  });
  return { ...data, ...pagination, summary } as unknown as ImportReport;
}

async function request(
  path: string,
  signal: AbortSignal,
  options: RequestInit = {},
) {
  const response = await fetch(`/api/admin/${path}`, {
    ...options,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.any([
      signal,
      AbortSignal.timeout(options.method === 'POST' ? 660_000 : 15_000),
    ]),
  });
  let value: unknown;
  try {
    value = await response.json();
  } catch {
    if (response.ok) invalid();
  }
  if (!response.ok) {
    const data =
      value && typeof value === 'object'
        ? (value as { error?: { code?: unknown } })
        : null;
    throw new AdminApiError(
      response.status,
      typeof data?.error?.code === 'string'
        ? data.error.code
        : 'REQUEST_FAILED',
    );
  }
  return { data: envelope(value), status: response.status };
}

export async function loadImports(page: number, signal: AbortSignal) {
  const { data, status } = await request(
    `imports?page=${page}&limit=20`,
    signal,
  );
  if (status !== 200) invalid();
  return parsePage(data, page, 20, parseImportJob);
}
export async function loadImport(id: string, signal: AbortSignal) {
  if (!validJobId(id)) throw new AdminApiError(404, 'IMPORT_NOT_FOUND');
  const { data, status } = await request(
    `imports/${encodeURIComponent(id)}`,
    signal,
  );
  const job = parseImportJob(data.job);
  if (status !== 200 || job.id !== id) invalid();
  notifyAppliedImport(job);
  return job;
}
export async function loadImportReport(
  id: string,
  page: number,
  signal: AbortSignal,
) {
  const { data, status } = await request(
    `imports/${encodeURIComponent(id)}/report?page=${page}&limit=50`,
    signal,
  );
  if (status !== 200) invalid();
  return parseImportReport(data, id, page);
}
export async function uploadImport(
  file: File,
  csrfToken: string,
  signal: AbortSignal,
) {
  if (
    !/\.7z$/i.test(file.name) ||
    file.size === 0 ||
    file.size > 50 * 1024 ** 2
  )
    throw new AdminApiError(400, 'INVALID_ARCHIVE');
  const body = new FormData();
  body.append('file', file);
  const { data, status } = await request('imports', signal, {
    method: 'POST',
    headers: { 'X-CSRF-Token': csrfToken },
    body,
  });
  if (status !== 202) invalid();
  return parseImportJob(data.job);
}
export async function mutateImport(
  id: string,
  action: 'review' | 'apply' | 'recalculate' | 'cancel',
  body: unknown,
  csrfToken: string,
  signal: AbortSignal,
) {
  const { data, status } = await request(
    `imports/${encodeURIComponent(id)}/${action}`,
    signal,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(body),
    },
  );
  if (action === 'review') {
    if (
      status !== 200 ||
      !uuid(data.reviewId) ||
      !uuid(data.reportVersion) ||
      !nullableText(data.baseImportId)
    )
      invalid();
    return data as unknown as ReviewedReport;
  }
  if (!(action === 'apply' ? [200, 202] : [202]).includes(status)) invalid();
  const job = parseImportJob(data.job);
  if (job.id !== id) invalid();
  notifyAppliedImport(job);
  return job;
}
export function canApplyReport(
  job: ImportJob | null,
  report: ImportReport | null,
  review: ReviewedReport | null,
) {
  return Boolean(
    job &&
      report &&
      review &&
      job.state === 'ready' &&
      job.canApply &&
      report.canApply &&
      !report.stale &&
      report.summary.errors === 0 &&
      job.id === report.jobId &&
      job.reportVersion === report.reportVersion &&
      review.reportVersion === report.reportVersion &&
      job.baseImportId === report.baseImportId &&
      review.baseImportId === report.baseImportId,
  );
}
export async function loadUnpreparedCount(signal: AbortSignal) {
  const { data, status } = await request(
    'products?publication=draft&page=1&limit=1',
    signal,
  );
  if (status !== 200) invalid();
  return parsePage(data, 1, 1, value => object(value)).total;
}
export function importErrorMessage(error: unknown): string {
  if (error instanceof AdminApiError) {
    const messages: Record<string, string> = {
      REPORT_STALE:
        'Отчёт устарел. Пересчитайте его и просмотрите новую версию.',
      REVISION_CONFLICT:
        'Задание изменилось. Обновите состояние перед действием.',
      INVALID_STATE:
        'Действие недоступно в текущем состоянии. Обновите задание.',
      IMPORT_BUSY:
        'Сервер выполняет другой импорт. Подождите и обновите состояние.',
      IMPORT_NOT_FOUND:
        'Задание не найдено. Проверьте ID или откройте историю.',
      INVALID_ARCHIVE: 'Выберите непустой архив .7z размером до 50 МиБ.',
      UNSUPPORTED_FORMAT: 'Нужен архив 7z с выгрузкой ERP.',
      UPLOAD_TOO_LARGE: 'Архив превышает допустимый размер.',
      IMPORT_DISK_FULL:
        'Недостаточно места на сервере. Обратитесь к администратору.',
    };
    if (messages[error.code]) return messages[error.code];
    if (error.status === 401) return 'Сессия завершена. Войдите снова.';
    if (error.status === 403)
      return 'Доступ запрещён или сессия требует обновления.';
    if (error.status === 429)
      return 'Слишком много запросов. Подождите перед обновлением.';
  }
  return 'Результат запроса не подтверждён. Проверьте состояние задания и историю перед повтором действия.';
}

const notifiedImports = new Set<string>();
function notifyAppliedImport(job: ImportJob) {
  if (job.state !== 'applied' || notifiedImports.has(job.id)) return;
  notifiedImports.add(job.id);
  if (notifiedImports.size > 100)
    notifiedImports.delete(notifiedImports.values().next().value!);
  notifyCatalogChanged();
}
