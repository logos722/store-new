'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AdminApiError,
  AdminSession,
  adminErrorMessage,
  requestAdminSession,
} from '@/shared/api/adminSession';
import styles from './Admin.module.scss';

type SessionState = {
  status: 'checking' | 'authenticated' | 'anonymous' | 'forbidden' | 'error';
  session: AdminSession | null;
  message: string;
};

interface AdminSessionContextValue extends SessionState {
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  rejectAccess: (error: AdminApiError) => void;
}

const AdminSessionContext = createContext<AdminSessionContextValue | null>(
  null,
);

export function useAdminSession() {
  const context = useContext(AdminSessionContext);
  if (!context) throw new Error('AdminSessionProvider is required');
  return context;
}

export function AdminSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [state, setState] = useState<SessionState>({
    status: 'checking',
    session: null,
    message: '',
  });
  const activeRequest = useRef<AbortController | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === '/admin/login';

  const performRequest = useCallback(
    async (
      method: 'GET' | 'POST' | 'DELETE',
      options: {
        credentials?: { email: string; password: string };
        csrfToken?: string;
      } = {},
    ) => {
      activeRequest.current?.abort();
      const controller = new AbortController();
      activeRequest.current = controller;
      // Background session checks must preserve the mounted editor and its local draft.
      setState(previous =>
        method === 'GET' && previous.status === 'authenticated'
          ? previous
          : { status: 'checking', session: null, message: '' },
      );
      try {
        const session = await requestAdminSession(method, {
          ...options,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setState({
          status: session ? 'authenticated' : 'anonymous',
          session,
          message: '',
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        const unauthorized =
          error instanceof AdminApiError && error.status === 401;
        const forbidden =
          error instanceof AdminApiError && error.status === 403;
        setState({
          status: unauthorized
            ? 'anonymous'
            : forbidden
              ? 'forbidden'
              : 'error',
          session: null,
          message:
            unauthorized && method === 'POST'
              ? 'Неверный email или пароль.'
              : unauthorized && method === 'GET'
                ? 'Войдите с учётной записью сотрудника.'
                : adminErrorMessage(error),
        });
      } finally {
        if (activeRequest.current === controller) activeRequest.current = null;
      }
    },
    [],
  );

  const refresh = useCallback(() => performRequest('GET'), [performRequest]);
  const rejectAccess = useCallback((error: AdminApiError) => {
    activeRequest.current?.abort();
    setState({
      status: error.status === 401 ? 'anonymous' : 'forbidden',
      session: null,
      message: adminErrorMessage(error),
    });
  }, []);
  const login = useCallback(
    (email: string, password: string) =>
      performRequest('POST', { credentials: { email, password } }),
    [performRequest],
  );
  const logout = useCallback(
    () => performRequest('DELETE', { csrfToken: state.session?.csrfToken }),
    [performRequest, state.session?.csrfToken],
  );

  useEffect(() => {
    void refresh();
    return () => activeRequest.current?.abort();
  }, [refresh]);

  useEffect(() => {
    if (state.status !== 'authenticated' || !state.session) return;
    const expire = () => {
      activeRequest.current?.abort();
      setState({
        status: 'anonymous',
        session: null,
        message: 'Сессия завершена. Войдите снова.',
      });
    };
    const timeout = window.setTimeout(
      expire,
      Math.max(0, Date.parse(state.session.expiresAt) - Date.now()),
    );
    const check = () => {
      if (document.visibilityState === 'visible' && !activeRequest.current)
        void refresh();
    };
    // Revalidate revocation/role changes on return to a tab and while it is open.
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    const interval = window.setInterval(check, 60_000);
    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(interval);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [state.status, state.session, refresh]);

  useEffect(() => {
    if (state.status === 'anonymous' && !isLogin)
      router.replace('/admin/login');
    if (state.status === 'authenticated' && isLogin) router.replace('/admin');
  }, [state.status, isLogin, router]);

  // Never render protected children until /me has confirmed the session.
  let content = children;
  if (state.status === 'checking') {
    content = <p role="status">Проверяем сессию…</p>;
  } else if (isLogin) {
    if (state.status === 'authenticated')
      content = <p role="status">Открываем панель…</p>;
  } else if (state.status === 'anonymous') {
    content = <p role="status">Переходим ко входу…</p>;
  } else if (state.status === 'error' || state.status === 'forbidden') {
    content = (
      <section className={styles.card}>
        <h1>Панель управления</h1>
        <p role="alert">{state.message}</p>
        <button type="button" onClick={() => void refresh()}>
          Проверить сессию снова
        </button>
        <Link href="/admin/login">Перейти ко входу</Link>
      </section>
    );
  } else {
    content = (
      <>
        <header className={styles.header}>
          <strong>Гелион · Управление</strong>
          <Link href="/admin">Главная</Link>
          <Link href="/admin/imports">Импорт ERP</Link>

          <Link href="/admin/products">Товары</Link>
          <Link href="/admin/catalog">Категории и характеристики</Link>
          <span>{state.session?.user.name}</span>
          <button type="button" onClick={() => void logout()}>
            Выйти
          </button>
        </header>
        {children}
      </>
    );
  }

  return (
    <AdminSessionContext.Provider
      value={{ ...state, login, logout, refresh, rejectAccess }}
    >
      {content}
    </AdminSessionContext.Provider>
  );
}
