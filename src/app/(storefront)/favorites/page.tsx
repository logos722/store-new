'use client';

import React, { useState, useCallback } from 'react';
import { useFavoritesStore } from '@/stores/useFavoritesStore';
import { useSavedProductsRefresh } from '@/hooks/useSavedProductsRefresh';
import {
  GridProductCard,
  ListProductCard,
} from '@/shared/components/productCard';
import Container from '@/shared/components/container/Container';
import Breadcrumbs from '@/shared/components/seo/Breadcrumbs';
import StructuredData from '@/shared/components/seo/StructuredData';
import { StructuredDataGenerator } from '@/shared/components/seo/StructuredData';
import SEOHead from '@/shared/components/seo/SEOHead';
import useSEO from '@/shared/hooks/useSEO';
import styles from './FavoritesPage.module.scss';
import { FaThLarge, FaList, FaHeart } from 'react-icons/fa';
import Link from 'next/link';

// Типы для режима отображения
type ViewMode = 'grid' | 'list';

/**
 * Страница избранных товаров
 *
 * Функциональность:
 * - Отображение списка избранных товаров в виде сетки или списка
 * - Переключение между режимами отображения
 * - Очистка всего списка избранного с подтверждением
 * - Обработка пустого состояния
 * - SEO оптимизация с использованием SEOHead компонента
 * - Работает с обновленным useFavoritesStore, который хранит полные объекты товаров
 * - Оптимизирован с помощью React.memo и useCallback
 * - Поддерживает очистку всего списка избранного
 */
const FavoritesPage: React.FC = () => {
  // Состояние из Zustand store
  const products = useFavoritesStore(s => s.products);
  const clearFavorites = useFavoritesStore(s => s.clearFavorites);
  const favoriteQuenty = useFavoritesStore(s => s.favoriteQuenty);
  const removeFavorite = useFavoritesStore(s => s.removeFavorite);
  const { mounted, refreshing, error, refresh } =
    useSavedProductsRefresh('favorites');

  // SEO хук
  const { favoritesPageSEO } = useSEO();

  // Локальное состояние компонента
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  /**
   * Обработчик переключения режима отображения
   */
  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewMode(mode);
  }, []);

  /**
   * Обработчик очистки всех избранных товаров
   * Показывает диалог подтверждения перед очисткой
   */
  const handleClearFavorites = useCallback(() => {
    if (
      window.confirm('Вы уверены, что хотите удалить все товары из избранного?')
    ) {
      clearFavorites();
    }
  }, [clearFavorites]);

  // Генерируем структурированные данные для страницы избранного
  const favoritesSchema = StructuredDataGenerator.generateFavoritesPageSchema();

  // Получаем SEO данные для текущего состояния
  const seoData = favoritesPageSEO(favoriteQuenty());

  if (!mounted)
    return (
      <Container>
        <h1>Избранное</h1>
        <p>Загружаем избранное…</p>
      </Container>
    );

  // Рендер пустого состояния
  if (products.length === 0) {
    return (
      <>
        {/* SEO метаданные */}
        <SEOHead
          title={seoData.title}
          description={seoData.description}
          keywords={seoData.keywords}
          noindex={seoData.noindex}
          nofollow={seoData.nofollow}
          canonicalUrl="/favorites"
          structuredData={favoritesSchema}
        />

        {/* Структурированные данные */}
        <StructuredData data={favoritesSchema} />

        <Container>
          {/* Хлебные крошки для навигации и SEO */}
          <Breadcrumbs />

          <div className={styles.favoritesPage}>
            <div className={styles.header}>
              <h1 className={styles.title}>
                <FaHeart className={styles.heartIcon} />
                Избранное
              </h1>
            </div>

            {/* Пустое состояние */}
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>
                <FaHeart />
              </div>
              <h2 className={styles.emptyTitle}>Список избранного пуст</h2>
              <p className={styles.emptyDescription}>
                Добавляйте товары в избранное, нажимая на иконку сердечка на
                карточках товаров
              </p>
              <Link href="/catalog" className={styles.continueShopping}>
                Перейти к покупкам
              </Link>
            </div>
          </div>
        </Container>
      </>
    );
  }

  return (
    <>
      {/* SEO метаданные */}
      <SEOHead
        title={seoData.title}
        description={seoData.description}
        keywords={seoData.keywords}
        noindex={seoData.noindex}
        nofollow={seoData.nofollow}
        canonicalUrl="/favorites"
        structuredData={favoritesSchema}
      />

      {/* Структурированные данные */}
      <StructuredData data={favoritesSchema} />

      <Container>
        {/* Хлебные крошки для навигации и SEO */}
        <Breadcrumbs />

        <div className={styles.favoritesPage}>
          {refreshing && <p role="status">Обновляем товары…</p>}
          {error && (
            <p role="alert">
              {error} <button onClick={refresh}>Повторить проверку</button>
            </p>
          )}
          {/* Заголовок страницы */}
          <div className={styles.header}>
            <div className={styles.titleSection}>
              <h1 className={styles.title}>
                <FaHeart className={styles.heartIcon} />
                Избранное
              </h1>
              <span className={styles.count}>
                {favoriteQuenty()}{' '}
                {favoriteQuenty() === 1 ? 'товар' : 'товаров'}
              </span>
            </div>

            {/* Элементы управления */}
            <div className={styles.controls}>
              {/* Переключатель режима отображения */}
              <div className={styles.viewModeToggle}>
                <button
                  className={`${styles.viewButton} ${
                    viewMode === 'grid' ? styles.active : ''
                  }`}
                  onClick={() => handleViewModeChange('grid')}
                  aria-label="Отображение сеткой"
                >
                  <FaThLarge />
                </button>
                <button
                  className={`${styles.viewButton} ${
                    viewMode === 'list' ? styles.active : ''
                  }`}
                  onClick={() => handleViewModeChange('list')}
                  aria-label="Отображение списком"
                >
                  <FaList />
                </button>
              </div>

              {/* Кнопка очистки всех товаров */}
              <button
                onClick={handleClearFavorites}
                className={styles.clearButton}
              >
                Очистить все
              </button>
            </div>
          </div>

          {/* Список товаров */}
          <div
            className={
              viewMode === 'grid' ? styles.gridContainer : styles.listContainer
            }
          >
            {products.map((product, index) => (
              <div key={product.id} className={styles.savedProduct}>
                {product.previousPrice !== undefined &&
                  product.price !== null &&
                  product.previousPrice !== product.price && (
                    <p role="status">
                      Цена изменилась: {product.previousPrice.toFixed(2)} ₽ →{' '}
                      {product.price.toFixed(2)} ₽
                    </p>
                  )}
                <button
                  className={styles.clearButton}
                  onClick={() => removeFavorite(product.id)}
                  aria-label={`Удалить из избранного: ${product.name}`}
                >
                  Удалить из избранного
                </button>
                {viewMode === 'grid' ? (
                  <GridProductCard
                    key={product.id}
                    priority={index === 0}
                    product={{
                      ...product,
                      rating: 4.5,
                      ratingCount: 25,
                    }}
                  />
                ) : (
                  <ListProductCard
                    priority={index === 0}
                    key={product.id}
                    product={product}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </Container>
    </>
  );
};

export default React.memo(FavoritesPage);
