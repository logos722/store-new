'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './Sidebar.module.scss';
import { useCatalogTree } from '@/shared/hooks/useCatalogTree';
import { catalogCategoryHref } from '@/shared/api/catalogTree';

const Sidebar = () => {
  const pathname = usePathname();
  const { data: tree, isError } = useCatalogTree();

  return (
    <aside className={styles.sidebar}>
      <h2>Категории</h2>
      {isError && <p role="status">Категории временно недоступны</p>}
      <nav>
        <ul>
          {tree?.categories.map(category => {
            const href = catalogCategoryHref(category);
            const isActive = pathname === href;

            return (
              <li key={category.id}>
                <Link
                  href={href}
                  className={`${styles.categoryLink} ${isActive ? styles.active : ''}`}
                >
                  {category.name}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
};

export default Sidebar;
