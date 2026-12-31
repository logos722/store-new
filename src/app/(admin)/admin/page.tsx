import Link from 'next/link';

export default function AdminHomePage() {
  return (
    <section>
      <h1>Панель управления</h1>
      <p>
        <Link href="/admin/products">Товары и редактор</Link>
      </p>
      <Link href="/admin/catalog">Категории и определения характеристик</Link>
    </section>
  );
}
