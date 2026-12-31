'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { SearchCategory } from '@/types/search';
import styles from './HeaderSearchField.module.scss';
import { useDebounce } from '../../hooks/useDebounce';
import { Product } from '@/types/product';
import { useProductSearch } from '@/shared/hooks/useProductSearch';
import { useCatalogTree } from '@/shared/hooks/useCatalogTree';
import { productAvailabilityText } from '@/shared/utils/productAvailability';

type SearchItem = Product | SearchCategory;

const HeaderSearchField = () => {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 500);
  const [isOpen, setIsOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { data: tree, isError: categoryError } = useCatalogTree();
  const categoryResults = debouncedQuery.trim()
    ? (tree?.categories ?? []).filter(category =>
        category.name
          .toLowerCase()
          .includes(debouncedQuery.trim().toLowerCase()),
      )
    : [];
  const search = useProductSearch(
    debouncedQuery,
    tree?.catalogVersion || '',
    isOpen,
  );
  const isLoading = search.isFetching;
  const visibleResults = {
    products: search.isError ? [] : search.data || [],
    categories: categoryResults,
  };

  // Закрываем выпадающий список при клике вне компонента
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchRef.current &&
        !searchRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Поиск по продуктам через API
  useEffect(() => {
    setIsOpen(Boolean(debouncedQuery.trim()));
  }, [debouncedQuery]);

  // Обработчик выбора результата
  const handleSelect = (type: 'product' | 'category', item: SearchItem) => {
    if (type === 'product') {
      router.push(`/product/${encodeURIComponent(item.slug || item.id)}`);
    } else {
      router.push(`/catalog/${encodeURIComponent(item.slug || item.id)}`);
    }
    setIsOpen(false);
    setQuery('');
  };

  return (
    <div className={styles.searchContainer} ref={searchRef}>
      <div className={styles.searchInput}>
        <input
          type="text"
          placeholder="Поиск товаров и категорий..."
          value={query}
          onChange={e => setQuery(e.target.value)}
          onFocus={() => {
            if (debouncedQuery) setIsOpen(true);
          }}
        />
      </div>

      {isOpen && (query || isLoading) && (
        <div className={styles.searchResults}>
          {isLoading && <div className={styles.loading}>Поиск...</div>}
          {
            <>
              {search.isError && (
                <p role="alert">
                  Не удалось обновить результаты поиска.{' '}
                  <button onClick={() => void search.refetch()}>
                    Повторить
                  </button>
                </p>
              )}
              {categoryError && (
                <p role="status">Категории временно недоступны</p>
              )}
              {visibleResults.categories?.length > 0 && (
                <div className={styles.resultsSection}>
                  <h3>Категории</h3>
                  {visibleResults.categories.map(category => (
                    <div
                      key={category.id}
                      className={styles.resultItem}
                      onClick={() => handleSelect('category', category)}
                    >
                      {category.name}
                    </div>
                  ))}
                </div>
              )}

              {visibleResults.products?.length > 0 && (
                <div className={styles.resultsSection}>
                  <h3>Товары</h3>
                  {visibleResults.products.map(product => (
                    <div
                      key={product.id}
                      className={styles.resultItem}
                      onClick={() => handleSelect('product', product)}
                    >
                      {product.name}
                      <small> · {productAvailabilityText(product)}</small>
                    </div>
                  ))}
                </div>
              )}

              {!isLoading &&
                !search.isError &&
                !categoryError &&
                visibleResults.products.length === 0 &&
                visibleResults.categories.length === 0 && (
                  <div className={styles.noResults}>Ничего не найдено</div>
                )}
            </>
          }
        </div>
      )}
    </div>
  );
};

export default HeaderSearchField;
