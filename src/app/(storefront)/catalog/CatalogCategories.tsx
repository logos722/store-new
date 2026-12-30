'use client';
import Container from '@/shared/components/container/Container';
import Breadcrumbs from '@/shared/components/seo/Breadcrumbs';
import { LinkTrack } from '@/shared/components/linkTrack/LinkTrack';
import {
  CatalogTree,
  catalogCategoryHref,
  catalogCategoryPath,
} from '@/shared/api/catalogTree';
import { useCatalogTree } from '@/shared/hooks/useCatalogTree';
import styles from './CatalogPage.module.scss';

export default function CatalogCategories({
  initialTree,
}: {
  initialTree: CatalogTree;
}) {
  const { data = initialTree, isError, refetch } = useCatalogTree(initialTree);
  return (
    <Container>
      <Breadcrumbs />
      <div className={styles.catalogPage}>
        <h1>Каталог товаров</h1>
        {isError && (
          <p role="alert">
            Не удалось обновить категории.{' '}
            <button onClick={() => refetch()}>Повторить</button>
          </p>
        )}
        {data.categories.length === 0 && <p>Категорий пока нет</p>}
        <div className={styles.categories}>
          {data.categories.map(category => (
            <LinkTrack
              key={category.id}
              href={catalogCategoryHref(category)}
              className={styles.categoryCard}
            >
              <h2>{category.name}</h2>
              <p>
                {catalogCategoryPath(data, category.id)
                  .map(node => node.name)
                  .join(' / ')}
              </p>
              <p>Товаров: {category.productCount}</p>
            </LinkTrack>
          ))}
        </div>
      </div>
    </Container>
  );
}
