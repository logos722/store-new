'use client';

import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import type { Product } from '@/types/product';
import {
  canPurchaseProduct,
  productAvailabilityText,
} from '@/shared/utils/productAvailability';
import styles from './ProductPresentation.module.scss';

// Presentation only: preview has no storefront analytics, queries, cart or SEO.
export default function ProductPresentation({
  product,
  preview = false,
  actions,
}: {
  product: Product;
  preview?: boolean;
  actions?: ReactNode;
}) {
  const [selectedImage, setSelectedImage] = useState(0);
  const gallery = product.gallery || [];
  const activeImage = gallery[selectedImage] || gallery[0];
  return (
    <div className={styles.productPage}>
      <div>
        <div className={styles.productImage}>
          <Image
            src={activeImage?.url || product.image}
            alt={activeImage?.alt || product.name}
            fill
            priority
            unoptimized={preview}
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
                  unoptimized={preview}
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

        <div className={styles.actions}>{actions}</div>
      </div>
    </div>
  );
}
