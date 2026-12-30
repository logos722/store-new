import Link from 'next/link';

export default function AdminNotFound() {
  return (
    <section>
      <h1>Страница не найдена</h1>
      <Link href="/admin">В панель управления</Link>
    </section>
  );
}
