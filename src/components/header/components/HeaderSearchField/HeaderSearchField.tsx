'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { SearchCategory, SearchResult } from '@/types/search';
import styles from './HeaderSearchField.module.scss';
import { useDebounce } from '../../hooks/useDebounce';
import { Product } from '@/types/product';
import { parseProductSearch } from '@/shared/api/parseProduct';
import { useCatalogTree } from '@/shared/hooks/useCatalogTree';
import { productAvailabilityText } from '@/shared/utils/productAvailability';

type SearchItem = Product | SearchCategory;

const HeaderSearchField = () => {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 500);
  const [results, setResults] = useState<SearchResult>({
    products: [],
    categories: [],
  });
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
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
  const visibleResults = { ...results, categories: categoryResults };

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
  const searchProducts = async (searchQuery: string): Promise<Product[]> => {
    try {
      setIsLoading(true);
      const res = await fetch(
        `/api/search?query=${encodeURIComponent(searchQuery)}`,
        { signal: AbortSignal.timeout(10_000) },
      );
      if (!res.ok) {
        console.error('Search API error', res.status);
        return [];
      }
      const data: unknown = await res.json();

      return parseProductSearch(data);
    } catch (error) {
      console.error('Ошибка при поиске продуктов:', error);
      return [];
    } finally {
      setIsLoading(false);
    }
  };

  // Поиск при изменении debouncedQuery
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (!q) {
      setResults({ products: [], categories: [] });
      setIsOpen(false);
      return;
    }

    let active = true;
    setIsOpen(true);
    (async () => {
      const products = await searchProducts(q);
      if (active) setResults({ products, categories: [] });
    })();
    return () => {
      active = false;
    };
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
