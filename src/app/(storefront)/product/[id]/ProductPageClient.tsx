'use client';

import React, { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { catalogQueryOptions } from '@/shared/api/catalogFreshness';
import { parseProduct } from '@/shared/api/parseProduct';
import Container from '@/shared/components/container/Container';
import { Product } from '@/types/product';
import ProductPresentation from '@/shared/components/productCard/ProductPresentation';
import QuantityToggleButton from '@/shared/components/quantityToggleButton/QuantityToggleButton';
import Breadcrumbs from '@/shared/components/seo/Breadcrumbs';
import {
  CatalogTree,
  fetchCatalogTree,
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
  product: initialProduct,
  initialTree,
}: {
  product: Product;
  initialTree?: CatalogTree;
}) => {
  const client = useQueryClient();
  const { data: tree = initialTree } = useCatalogTree(initialTree);
  const version = tree?.catalogVersion || initialProduct.catalogVersion || '';
  const query = useQuery({
    ...catalogQueryOptions,
    queryKey: ['product', initialProduct.id, version],
    initialData:
      !initialProduct.catalogVersion ||
      initialProduct.catalogVersion === version
        ? initialProduct
        : undefined,
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `/api/product/${encodeURIComponent(initialProduct.id)}`,
        {
          cache: 'no-store',
          signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
        },
      );
      if (!response.ok)
        throw new Error(
          response.status === 404
            ? 'Товар больше недоступен'
            : 'Не удалось обновить товар',
        );
      const product = parseProduct(await response.json());
      if (product.id !== initialProduct.id)
        throw new Error('Некорректный ответ каталога');
      if (product.catalogVersion && product.catalogVersion !== version) {
        client.setQueryData(
          ['catalog-tree'],
          await fetchCatalogTree('', signal),
        );
        throw new Error('Каталог обновился. Загружаем карточку новой версии.');
      }
      return product;
    },
  });
  const product = query.data ?? initialProduct;
  const { trackProductView } = useProductTracking();
  const trackedProduct = useRef<string>();

  // Отслеживаем просмотр товара при загрузке страницы
  useEffect(() => {
    if (trackedProduct.current !== product.id) {
      trackedProduct.current = product.id;
      trackProductView(product);
    }
  }, [product, trackProductView]);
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

      {query.isError && (
        <p role="alert">
          {query.error.message}. Сохранённые данные могут устареть.{' '}
          <button onClick={() => void query.refetch()}>Повторить</button>
        </p>
      )}
      <ProductPresentation
        product={product}
        actions={
          <QuantityToggleButton
            product={product}
            disabled={query.isError || query.isFetching || query.isPending}
          />
        }
      />
    </Container>
  );
};

export default ProductPageClient;
