'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Container from '@/shared/components/container/Container';
import { Product } from '@/types/product';
import styles from './ProductPage.module.scss';
import {
  canPurchaseProduct,
  productAvailabilityText,
} from '@/shared/utils/productAvailability';
import QuantityToggleButton from '@/shared/components/quantityToggleButton/QuantityToggleButton';
import Breadcrumbs from '@/shared/components/seo/Breadcrumbs';
import {
  CatalogTree,
  catalogCategoryPath,
  catalogCategoryHref,
  resolveCatalogCategory,
} from '@/shared/api/catalogTree';
import { useCatalogTree } from '@/shared/hooks/useCatalogTree';
import { useProductTracking } from '@/hooks/useAnalyticsTracking';

/**
 * Клиентский компонент страницы продукта
 * Получает данные через пропсы от серверного компонента
 *
 * Аналитика:
 * - Отслеживает просмотр товара при загрузке страницы
 */
const ProductPageClient = ({
  product,
  initialTree,
}: {
  product: Product;
  initialTree?: CatalogTree;
}) => {
  const { trackProductView } = useProductTracking();

  // Отслеживаем просмотр товара при загрузке страницы
  useEffect(() => {
    if (product) {
      trackProductView(product);
    }
  }, [product, trackProductView]);
  const [selectedImage, setSelectedImage] = useState(0);
  const gallery = product.gallery || [];
  const activeImage = gallery[selectedImage] || gallery[0];

  const { data: tree = initialTree } = useCatalogTree(initialTree);
  const selectedCategory =
    tree &&
    resolveCatalogCategory(tree, product.categoryId || product.groupId || '');
  const path =
    tree && selectedCategory
      ? catalogCategoryPath(tree, selectedCategory.id)
      : [];

  const breadcrumbItems = [
    { name: 'Главная', href: '/' },
    { name: 'Каталог', href: '/catalog' },
    ...path.map(node => ({ name: node.name, href: catalogCategoryHref(node) })),
    {
      name: product.name,
      href: `/product/${encodeURIComponent(product.slug || product.id)}`,
      current: true,
    },
  ];

  return (
    <Container>
      <Breadcrumbs items={breadcrumbItems} />

      <div className={styles.productPage}>
        <div>
          <div className={styles.productImage}>
            <Image
              src={activeImage?.url || product.image}
              alt={activeImage?.alt || product.name}
              fill
              priority
              sizes="(max-width: 768px) 100vw, 50vw"
              className={styles.image}
            />
          </div>

          {gallery.length > 1 && (
            <div
              className={styles.thumbnails}
              role="group"
              aria-label="Фотографии товара"
            >
              {gallery.map((image, index) => (
                <button
                  key={image.id}
                  type="button"
                  aria-label={`Фото ${index + 1}`}
                  aria-pressed={selectedImage === index}
                  onClick={() => setSelectedImage(index)}
                >
                  <Image
                    src={image.url}
                    alt={image.alt || product.name}
                    width={72}
                    height={72}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={styles.productInfo}>
          <h1>{product.name}</h1>
          {product.article && <p>Артикул: {product.article}</p>}
          {canPurchaseProduct(product) && (
            <p className={styles.price}>{product.price.toFixed(2)} ₽</p>
          )}
          <p className={styles.description}>{product.description}</p>

          <div className={styles.stock}>
            <span
              className={
                canPurchaseProduct(product) ? styles.inStock : styles.outOfStock
              }
            >
              {productAvailabilityText(product)}
            </span>
          </div>
          {Object.keys(product.characteristics || {}).length > 0 && (
            <section aria-label="Характеристики">
              <h2>Характеристики</h2>
              <dl className={styles.characteristics}>
                {Object.entries(product.characteristics || {}).map(
                  ([name, value]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{value}</dd>
                    </div>
                  ),
                )}
              </dl>
            </section>
          )}

          <div className={styles.actions}>
            <QuantityToggleButton product={product} />
          </div>
        </div>
      </div>
    </Container>
  );
};

export default ProductPageClient;
