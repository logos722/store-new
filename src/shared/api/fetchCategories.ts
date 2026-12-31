export async function fetchCategories(): Promise<string[]> {
  const res = await fetch('/api/categories', {
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error('Ошибка при получении категорий');
  const data: { categories: string[] } = await res.json();
  return data.categories;
}
