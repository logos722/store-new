'use client';
export default function CatalogError({ reset }: { reset: () => void }) {
  return (
    <div role="alert">
      <p>Каталог временно недоступен. Попробуйте ещё раз.</p>
      <button onClick={reset}>Повторить</button>
    </div>
  );
}
