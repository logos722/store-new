export interface AdminSession {
  contractVersion: 1;
  user: { id: string; name: string; role: 'staff' | 'admin' };
  expiresAt: string;
  csrfToken: string;
}

export class AdminApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
    this.name = 'AdminApiError';
  }
}

export function parseAdminSession(value: unknown): AdminSession {
  if (!value || typeof value !== 'object')
    throw new AdminApiError(502, 'INVALID_RESPONSE');
  const data = value as Record<string, unknown>;
  const user = data.user as Record<string, unknown> | undefined;
  if (
    data.contractVersion !== 1 ||
    !user ||
    typeof user.id !== 'string' ||
    !user.id ||
    typeof user.name !== 'string' ||
    (user.role !== 'staff' && user.role !== 'admin') ||
    typeof data.expiresAt !== 'string' ||
    !Number.isFinite(Date.parse(data.expiresAt)) ||
    typeof data.csrfToken !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(data.csrfToken)
  )
    throw new AdminApiError(502, 'INVALID_RESPONSE');
  if (Date.parse(data.expiresAt) <= Date.now())
    throw new AdminApiError(401, 'SESSION_EXPIRED');
  return {
    contractVersion: 1,
    user: {
      id: user.id,
      name: user.name,
      role: user.role as 'staff' | 'admin',
    },
    expiresAt: data.expiresAt,
    csrfToken: data.csrfToken,
  };
}

// Cookie is HttpOnly; the session DTO and CSRF token live only in React memory.
export async function requestAdminSession(
  method: 'GET' | 'POST' | 'DELETE',
  options: {
    credentials?: { email: string; password: string };
    csrfToken?: string;
    signal?: AbortSignal;
  } = {},
): Promise<AdminSession | null> {
  const response = await fetch(
    `/api/admin/${method === 'GET' ? 'me' : 'session'}`,
    {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: {
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        ...(options.csrfToken ? { 'X-CSRF-Token': options.csrfToken } : {}),
      },
      ...(method === 'POST'
        ? { body: JSON.stringify(options.credentials) }
        : {}),
      signal: options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000),
    },
  );
  if (!response.ok) {
    let code = 'REQUEST_FAILED';
    try {
      const body = await response.json();
      if (typeof body?.error?.code === 'string') code = body.error.code;
    } catch {
      // Nginx maintenance and gateway errors may return HTML.
    }
    throw new AdminApiError(response.status, code);
  }
  if (method === 'DELETE') {
    if (response.status !== 204)
      throw new AdminApiError(502, 'INVALID_RESPONSE');
    return null;
  }
  if (response.status !== 200) throw new AdminApiError(502, 'INVALID_RESPONSE');
  try {
    return parseAdminSession(await response.json());
  } catch (error) {
    if (error instanceof AdminApiError) throw error;
    throw new AdminApiError(502, 'INVALID_RESPONSE');
  }
}

export function adminErrorMessage(error: unknown): string {
  if (error instanceof AdminApiError) {
    if (error.code === 'CSRF_INVALID')
      return 'Проверка безопасности не пройдена. Обновите сессию и повторите действие.';
    if (error.status === 401) return 'Сессия завершена. Войдите снова.';
    if (error.status === 403)
      return 'Доступ запрещён. Обратитесь к администратору.';
    if (error.status === 429)
      return 'Слишком много попыток. Подождите минуту и попробуйте снова.';
    if (error.status === 400) return 'Проверьте email и пароль.';
  }
  return 'Сервис входа недоступен. Попробуйте ещё раз.';
}
