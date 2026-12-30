'use client';

import { FormEvent, useRef, useState } from 'react';
import Link from 'next/link';
import { useAdminSession } from './AdminSessionProvider';
import styles from './Admin.module.scss';

export default function AdminLogin() {
  const { login, message } = useAdminSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    const secret = password;
    setPassword('');
    try {
      await login(email.trim(), secret);
    } finally {
      submitting.current = false;
    }
  }

  return (
    <section className={styles.card} aria-labelledby="admin-login-title">
      <h1 id="admin-login-title">Вход для сотрудников</h1>
      <p>Панель управления магазином «Гелион»</p>
      {message && <p role="alert">{message}</p>}
      <form onSubmit={submit} method="post" action="/api/admin/session">
        <label htmlFor="admin-email">Email</label>
        <input
          id="admin-email"
          name="email"
          type="email"
          autoComplete="username"
          maxLength={254}
          value={email}
          onChange={event => setEmail(event.target.value)}
          required
        />
        <label htmlFor="admin-password">Пароль</label>
        <input
          id="admin-password"
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={72}
          value={password}
          onChange={event => setPassword(event.target.value)}
          required
        />
        <button type="submit">Войти</button>
      </form>
      <Link href="/" prefetch={false}>
        Вернуться в магазин
      </Link>
    </section>
  );
}
