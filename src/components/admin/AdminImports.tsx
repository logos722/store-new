'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ImportJob,
  ImportReport,
  ReviewedReport,
  canApplyReport,
  importErrorMessage,
  loadImport,
  loadImportReport,
  mutateImport,
  uploadImport,
  validJobId,
} from '@/shared/api/adminImports';
import { AdminApiError } from '@/shared/api/adminSession';
import { useAdminSession } from './AdminSessionProvider';
import {
  ImportHistory,
  importActorName,
  importStateLabels,
  importTime,
} from './ImportHistory';
import styles from './Imports.module.scss';

const changeLabels = {
  new: 'Новый',
  changed: 'Изменён',
  missing: 'Отсутствует в выгрузке',
  unchanged: 'Без изменений',
  validation: 'Проверка',
};

export function AdminImports({ jobId }: { jobId: string }) {
  const { session, rejectAccess } = useAdminSession();
  const router = useRouter();
  const [job, setJob] = useState<ImportJob | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [review, setReview] = useState<ReviewedReport | null>(null);
  const [viewed, setViewed] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [restoreId, setRestoreId] = useState('');
  const [pendingUpload, setPendingUpload] = useState(true);
  const [historyGeneration, setHistoryGeneration] = useState(0);
  const [uploadStartedAt, setUploadStartedAt] = useState<number | null>(null);
  const [uploadSeconds, setUploadSeconds] = useState(0);
  const reportHeading = useRef<HTMLHeadingElement | null>(null);
  const active = useRef<AbortController | null>(null);
  const storageKey = `admin-import-upload-pending:${session?.user.id}`;

  useEffect(() => {
    if (uploadStartedAt === null) return;
    setUploadSeconds(0);
    const timer = window.setInterval(() => {
      setUploadSeconds(Math.floor((Date.now() - uploadStartedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [uploadStartedAt]);

  const reportPage = report?.page;
  const reportVersion = report?.reportVersion;
  useEffect(() => {
    if (reportPage === undefined || !reportVersion) return;
    reportHeading.current?.focus({ preventScroll: true });
    reportHeading.current?.scrollIntoView({ block: 'start' });
  }, [reportPage, reportVersion]);

  const fail = useCallback(
    (error: unknown) => {
      setConfirmed(false);
      setReview(null);
      setViewed([]);
      if (error instanceof AdminApiError && error.code === 'REPORT_STALE') {
        setReport(current =>
          current ? { ...current, stale: true, canApply: false } : null,
        );
        setViewed([]);
      }
      setHistoryGeneration(value => value + 1);
      if (error instanceof AdminApiError && [401, 403].includes(error.status))
        rejectAccess(error);
      else setError(importErrorMessage(error));
    },
    [rejectAccess],
  );

  // Persist only an uncertainty marker, never the archive, session or review credentials.
  useEffect(() => {
    try {
      setPendingUpload(localStorage.getItem(storageKey) !== null);
    } catch {
      setPendingUpload(true);
    }
  }, [storageKey]);

  const updateJob = useCallback((next: ImportJob) => {
    setJob(next);
    setConfirmed(true);
    setReport(current =>
      current && current.reportVersion === next.reportVersion ? current : null,
    );
    setReview(current =>
      current &&
      next.state === 'ready' &&
      current.reportVersion === next.reportVersion &&
      next.canApply
        ? current
        : null,
    );
  }, []);

  const refreshJob = useCallback(async () => {
    if (!jobId || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    try {
      const next = await loadImport(jobId, controller.signal);
      if (!controller.signal.aborted) updateJob(next);
    } catch (error) {
      if (!controller.signal.aborted) fail(error);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }, [jobId, updateJob, fail]);

  useEffect(() => {
    void refreshJob();
    // Poll ready jobs too: another import can make their report stale.
    const timer = window.setInterval(() => {
      void refreshJob();
    }, 4000);
    return () => {
      window.clearInterval(timer);
      active.current?.abort();
      active.current = null;
    };
  }, [refreshJob]);

  async function run(operation: (signal: AbortSignal) => Promise<void>) {
    if (active.current || !session) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) fail(error);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  async function viewReport(page: number) {
    await run(async signal => {
      // Fetch both to reconcile concurrent recalculation, apply and other staff actions.
      const next = await loadImport(jobId, signal);
      const nextReport = await loadImportReport(jobId, page, signal);
      if (signal.aborted) return;
      updateJob(next);
      if (next.reportVersion !== nextReport.reportVersion)
        throw new AdminApiError(409, 'REPORT_STALE');
      setViewed(current =>
        report?.reportVersion === nextReport.reportVersion
          ? Array.from(new Set([...current, page]))
          : [page],
      );
      setReport(nextReport);
      setReview(null);
    });
  }

  async function act(
    action: 'review' | 'apply' | 'recalculate' | 'cancel',
    skipViewing = false,
  ) {
    if (!job || !session || !confirmed) return;
    if (action === 'apply' && !canApplyReport(job, report, review)) return;
    if (
      action === 'review' &&
      (!report ||
        !reportCurrent ||
        report.summary.errors ||
        (!skipViewing && viewed.length < Math.max(1, report.totalPages)))
    )
      return;
    const body =
      action === 'review'
        ? { reportVersion: report?.reportVersion }
        : action === 'apply'
          ? { reportVersion: review?.reportVersion, reviewId: review?.reviewId }
          : { revision: job.revision };
    await run(async signal => {
      setReview(null);
      const result = await mutateImport(
        job.id,
        action,
        body,
        session.csrfToken,
        signal,
      );
      if (signal.aborted) return;
      if (action === 'review') {
        const reviewed = result as ReviewedReport;
        if (
          reviewed.reportVersion !== report?.reportVersion ||
          reviewed.baseImportId !== report.baseImportId
        )
          throw new AdminApiError(409, 'REPORT_STALE');
        const next = await loadImport(job.id, signal);
        const latestReport = await loadImportReport(
          job.id,
          report.page,
          signal,
        );
        if (signal.aborted) return;
        updateJob(next);
        if (
          latestReport.reportVersion !== reviewed.reportVersion ||
          latestReport.stale
        )
          throw new AdminApiError(409, 'REPORT_STALE');
        setReport(latestReport);
        setReview(reviewed);
        setNotice(
          'Просмотр текущей версии подтверждён сервером. Можно применить импорт.',
        );
      } else {
        updateJob(result as ImportJob);
        setReport(null);
        setViewed([]);
        setHistoryGeneration(value => value + 1);
        setNotice(
          action === 'apply'
            ? 'Запрос принят. Итог отслеживается по состоянию задания.'
            : 'Состояние задания обновлено.',
        );
      }
    });
  }

  async function upload() {
    if (!file || !session || pendingUpload) return;
    await run(async signal => {
      if (!/\.7z$/i.test(file.name) || !file.size || file.size > 50 * 1024 ** 2)
        throw new AdminApiError(400, 'INVALID_ARCHIVE');
      // Write before POST, so reload or a lost response cannot silently resend the archive.
      localStorage.setItem(storageKey, 'pending');
      setPendingUpload(true);
      setUploadStartedAt(Date.now());
      setNotice(
        'Передаём архив и проверяем XML. После загрузки появится задание.',
      );
      const next = await uploadImport(file, session.csrfToken, signal);
      if (signal.aborted) return;
      localStorage.removeItem(storageKey);
      setPendingUpload(false);
      router.replace(`/admin/imports?job=${encodeURIComponent(next.id)}`);
    });
    setUploadStartedAt(null);
  }

  const reportCurrent = Boolean(
    confirmed &&
      job?.state === 'ready' &&
      report &&
      job.reportVersion === report.reportVersion &&
      !report.stale,
  );
  const allViewed = Boolean(
    report && viewed.length >= Math.max(1, report.totalPages),
  );
  return (
    <div className={styles.workspace}>
      <h1>Импорт каталога ERP</h1>
      {error && (
        <p className={styles.notice} role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <section className={styles.panel}>
        <h2>Загрузить 7z</h2>
        <p>
          Архив до 50 МиБ. Загрузка создаёт задание; каталог изменится после
          просмотра отчёта и применения.
        </p>
        {pendingUpload && uploadStartedAt === null && (
          <div className={styles.notice}>
            <p>
              Есть неподтверждённая загрузка. Обновите историю ниже и откройте
              созданное задание. При потере ответа не отправляйте архив повторно
              вслепую.
            </p>
            <button
              disabled={busy}
              onClick={() => {
                try {
                  localStorage.removeItem(storageKey);
                  setPendingUpload(false);
                } catch {
                  setError(
                    'Для безопасной загрузки разрешите локальное хранилище браузера.',
                  );
                }
              }}
            >
              Я сверил историю; разрешить новую загрузку
            </button>
          </div>
        )}
        <form
          aria-busy={uploadStartedAt !== null}
          onSubmit={event => {
            event.preventDefault();
            void upload();
          }}
        >
          <label>
            Архив ERP
            <input
              type="file"
              accept=".7z"
              disabled={busy || pendingUpload}
              onChange={event => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <button disabled={busy || pendingUpload || !file}>
            {uploadStartedAt !== null ? 'Загрузка архива…' : 'Загрузить архив'}
          </button>
          {uploadStartedAt !== null && (
            <div className={styles.uploadStatus}>
              <progress aria-label="Загрузка и проверка архива" />
              <p role="status">
                Передаём архив и проверяем XML. Прошло: {uploadSeconds} с.
              </p>
              <p>
                Дождитесь номера задания. Повторно отправлять архив не нужно.
              </p>
            </div>
          )}
        </form>
        <form
          onSubmit={event => {
            event.preventDefault();
            if (validJobId(restoreId))
              router.push(
                `/admin/imports?job=${encodeURIComponent(restoreId)}`,
              );
          }}
        >
          <label>
            ID задания для восстановления
            <input
              value={restoreId}
              onChange={event => setRestoreId(event.target.value)}
              maxLength={200}
            />
          </label>
          <button disabled={busy || !validJobId(restoreId)}>
            Открыть задание
          </button>
        </form>
      </section>
      {jobId && (
        <section className={styles.panel} aria-label="Текущее задание">
          <h2>Задание {jobId}</h2>
          <button disabled={busy} onClick={() => void refreshJob()}>
            Обновить состояние
          </button>
          {!job && !error && <p role="status">Загружаем задание…</p>}
          {job && (
            <>
              <p role="status">
                {importStateLabels[job.state]} · Обработано:{' '}
                {job.progress.processed}
                {job.progress.total === null ? '' : ` из ${job.progress.total}`}
              </p>
              <p>
                Автор:{' '}
                {importActorName(
                  job.createdBy,
                  job.createdByName,
                  session?.user,
                )}{' '}
                · {importTime(job.createdAt)} · Обновлено:{' '}
                {importTime(job.updatedAt)}
              </p>
              {job.heartbeatAt && (
                <p>Последний сигнал обработки: {importTime(job.heartbeatAt)}</p>
              )}
              {job.error && (
                <p role="alert">
                  Обработка импорта завершилась ошибкой. Проверьте отчёт, если
                  он доступен, либо обратитесь к администратору.
                </p>
              )}
              {job.result && (
                <p>
                  Применено: {importTime(job.result.appliedAt)}. Обновление
                  витрины:{' '}
                  {job.result.invalidation === 'complete'
                    ? 'завершено'
                    : 'ожидается'}
                  .
                </p>
              )}
              <div className={styles.actions}>
                <button
                  disabled={busy || !confirmed || !job.reportVersion}
                  onClick={() => void viewReport(1)}
                >
                  Открыть отчёт
                </button>
                <button
                  disabled={busy || !confirmed || job.state !== 'ready'}
                  onClick={() => void act('recalculate')}
                >
                  Пересчитать отчёт
                </button>
                <button
                  disabled={
                    busy ||
                    !confirmed ||
                    !['uploaded', 'ready'].includes(job.state)
                  }
                  onClick={() => void act('cancel')}
                >
                  Отменить задание
                </button>
              </div>
              <details>
                <summary>События задания</summary>
                <ul className={styles.list}>
                  {job.history.map((entry, index) => (
                    <li key={index}>
                      {importStateLabels[entry.state]} · {importTime(entry.at)}{' '}
                      ·{' '}
                      {importActorName(
                        entry.actor,
                        entry.actorName,
                        session?.user,
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </section>
      )}
      {report && (
        <section className={styles.panel} aria-label="Отчёт импорта">
          <h2
            ref={reportHeading}
            tabIndex={-1}
            className={styles.reportHeading}
          >
            Отчёт
          </h2>
          <p>Версия: {report.reportVersion}</p>
          {(report.stale ||
            job?.reportVersion !== report.reportVersion ||
            (job?.state === 'ready' && !job.canApply && review)) && (
            <p className={styles.notice}>
              Отчёт устарел или подтверждение недействительно. Пересчитайте и
              просмотрите новую версию.
            </p>
          )}
          <div className={styles.summary}>
            <span>Новые: {report.summary.new}</span>
            <span>Изменённые: {report.summary.changed}</span>
            <span>Отсутствуют: {report.summary.missing}</span>
            <span>Без изменений: {report.summary.unchanged}</span>
            <span>Ошибки: {report.summary.errors}</span>
            <span>Предупреждения: {report.summary.warnings}</span>
          </div>
          <p>
            Отсутствующие товары будут недоступны на витрине. Предупреждения
            требуют внимания перед применением.
          </p>
          <ul className={styles.list}>
            {report.items.map((item, index) => (
              <li key={index}>
                <strong>
                  {item.name ?? item.externalId ?? 'Общая проверка'} ·{' '}
                  {changeLabels[item.change]}
                </strong>
                {item.externalId && <p>ID: {item.externalId}</p>}
                <ul>
                  {item.fields.map(field => (
                    <li key={field.name}>
                      {field.name}: {String(field.before ?? '—')} →{' '}
                      {String(field.after ?? '—')}
                    </li>
                  ))}
                </ul>
                <ul>
                  {item.issues.map((issue, index) => (
                    <li key={index}>
                      {issue.severity === 'error' ? 'Ошибка' : 'Предупреждение'}
                      : {issue.code}
                      {issue.field ? ` · ${issue.field}` : ''}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <nav className={styles.actions} aria-label="Страницы отчёта">
            <button
              disabled={busy || report.page <= 1}
              onClick={() => void viewReport(report.page - 1)}
            >
              Предыдущая страница отчёта
            </button>
            <span>
              {report.page} / {Math.max(1, report.totalPages)} · Просмотрено
              страниц: {viewed.length}
            </span>
            <button
              disabled={busy || report.page >= report.totalPages}
              onClick={() => void viewReport(report.page + 1)}
            >
              Следующая страница отчёта
            </button>
          </nav>
          <p>
            Просмотрите все страницы текущей версии и подтвердите просмотр либо
            явно пропустите его. После перезагрузки подтверждение нужно
            выполнить заново.
          </p>
          <p role="status">
            Статус отчёта:{' '}
            {canApplyReport(job, report, review)
              ? 'Просмотрен'
              : 'Не просмотрен'}
          </p>
          <div className={styles.actions}>
            <button
              disabled={
                busy ||
                !reportCurrent ||
                !allViewed ||
                report.summary.errors > 0
              }
              onClick={() => void act('review')}
            >
              Подтвердить просмотр отчёта
            </button>
            <button
              className={styles.dangerButton}
              disabled={
                busy ||
                !reportCurrent ||
                report.summary.errors > 0 ||
                canApplyReport(job, report, review)
              }
              onClick={() => {
                if (
                  window.confirm(
                    'Пропустить просмотр всех страниц и отметить текущий отчёт как просмотренный? Изменения каталога и предупреждения останутся без полной проверки. Импорт применяется отдельной кнопкой.',
                  )
                )
                  void act('review', true);
              }}
            >
              Пропуск просмотра отчёта
            </button>
            <button
              disabled={
                busy || !confirmed || !canApplyReport(job, report, review)
              }
              onClick={() => void act('apply')}
            >
              Применить импорт
            </button>
          </div>
        </section>
      )}
      <ImportHistory generation={historyGeneration} />
      <Link href="/admin">Вернуться к сводке</Link>
    </div>
  );
}
