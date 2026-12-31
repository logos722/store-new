'use client';

import React, { useEffect } from 'react';
import Container from '@/shared/components/container/Container';
import { Product } from '@/types/product';
import ProductPresentation from '@/shared/components/productCard/ProductPresentation';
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

      <ProductPresentation
        product={product}
        actions={<QuantityToggleButton product={product} />}
      />
    </Container>
  );
};

export default ProductPageClient;
