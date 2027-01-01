'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { AnalyticsConfig } from '@/types/analytics';
import {
  ANALYTICS_CONSENT_KEY,
  analyticsAllowed,
  parseAnalyticsChoice,
  type AnalyticsChoice,
} from '@/shared/utils/analyticsConsent';
import styles from '@/components/cookieConsent/CookieConsent.module.scss';

interface ConsentContextValue {
  allowed: boolean;
  available: boolean;
  open: boolean;
  openPreferences: () => void;
}
const ConsentContext = createContext<ConsentContextValue | null>(null);

function stopCounters(config: AnalyticsConfig) {
  if (config.googleAnalytics)
    Object.assign(window, {
      ['ga-disable-' + config.googleAnalytics.measurementId]: true,
    });
  if (config.yandexMetrika && window.ym) {
    try {
      window.ym(config.yandexMetrika.id, 'destruct');
    } catch {
      /* Continue blocking local events even if the vendor is unavailable. */
    }
  }
}

export function AnalyticsConsentProvider({
  config,
  vitalsEnabled,
  children,
}: {
  config: AnalyticsConfig;
  vitalsEnabled: boolean;
  children: React.ReactNode;
}) {
  const available = Boolean(
    config.yandexMetrika || config.googleAnalytics || vitalsEnabled,
  );
  const [choice, setChoice] = useState<AnalyticsChoice | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const restoreFocus = useRef<HTMLElement | null>(null);
  const firstChoice = useRef<HTMLButtonElement | null>(null);
  const allowed = analyticsAllowed(available, ready, choice);
  const allowedRef = useRef(false);
  allowedRef.current = allowed;

  useEffect(() => {
    try {
      const saved = parseAnalyticsChoice(
        localStorage.getItem(ANALYTICS_CONSENT_KEY),
      );
      setChoice(saved);
      setReady(true);
      setOpen(available && saved === null);
    } catch {
      setError('Не удалось прочитать настройки. Аналитика отключена.');
      setOpen(available);
    }
  }, [available]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (
        event.storageArea !== localStorage ||
        (event.key !== ANALYTICS_CONSENT_KEY && event.key !== null)
      )
        return;
      const saved = parseAnalyticsChoice(event.newValue);
      if (allowedRef.current && saved !== 'granted') {
        stopCounters(config);
        window.location.reload();
        return;
      }
      setChoice(saved);
      setOpen(available && saved === null);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [available, config]);

  useEffect(() => {
    if (open && restoreFocus.current) firstChoice.current?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    restoreFocus.current?.focus();
  };
  const choose = (next: AnalyticsChoice) => {
    try {
      localStorage.setItem(
        ANALYTICS_CONSENT_KEY,
        JSON.stringify({ version: 1, choice: next }),
      );
      setError('');
      setReady(true);
      setChoice(next);
      close();
      if (next === 'denied' && allowedRef.current) {
        stopCounters(config);
        window.location.reload();
      }
    } catch {
      setChoice('denied');
      stopCounters(config);
      setError('Не удалось сохранить выбор. Аналитика отключена.');
    }
  };
  const openPreferences = useCallback(() => {
    restoreFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setOpen(true);
  }, []);

  return (
    <ConsentContext.Provider
      value={{ allowed, available, open, openPreferences }}
    >
      {children}
      {available && open && (
        <div className={styles.overlay}>
          <section
            className={styles.banner}
            id="analytics-preferences"
            aria-label="Настройки аналитики"
            onKeyDown={event => {
              if (event.key === 'Escape') close();
            }}
          >
            <div className={styles.content}>
              <h2 className={styles.title}>Настройки аналитики</h2>
              <p className={styles.description}>
                Разрешить сбор статистики посещений и действий на сайте? Вы
                можете отказаться или изменить выбор позже внизу страницы.
              </p>
              {error && <p role="alert">{error}</p>}
              <div className={styles.actions}>
                <button
                  type="button"
                  className={[styles.button, styles.buttonPrimary].join(' ')}
                  ref={firstChoice}
                  onClick={() => choose('granted')}
                >
                  Разрешить аналитику
                </button>
                <button
                  type="button"
                  className={[styles.button, styles.buttonSecondary].join(' ')}
                  onClick={() => choose('denied')}
                >
                  Отказаться от аналитики
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </ConsentContext.Provider>
  );
}

export function useAnalyticsPermission() {
  const context = useContext(ConsentContext);
  if (!context) throw new Error('Analytics permission provider is missing');
  return context;
}

export function AnalyticsSettingsButton() {
  const { available, open, openPreferences } = useAnalyticsPermission();
  if (!available) return null;
  return (
    <button
      type="button"
      className={styles.settingsButton}
      aria-expanded={open}
      aria-controls="analytics-preferences"
      onClick={openPreferences}
    >
      Настройки аналитики
    </button>
  );
}
