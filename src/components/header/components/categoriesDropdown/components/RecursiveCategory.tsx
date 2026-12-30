import React, { useState } from 'react';
import { Category } from '../CategoriesDropdown';
import styles from '../CategoriesDropdown.module.scss';
import { LinkTrack } from '@/shared/components/linkTrack/LinkTrack';

interface RecursiveCategoryProps {
  category: Category;
  defaultInteractionType?: 'hover' | 'click' | 'both';
  onCategorySelect?: () => void;
  depth?: number;
}

export default function RecursiveCategory({
  category,
  onCategorySelect,
  depth = 0,
}: RecursiveCategoryProps) {
  const [isOpen, setIsOpen] = useState(false);
  const children = category.children ?? [];
  return (
    <li
      className={`${styles.dropdownItem} ${children.length ? styles.hasNested : ''}`}
    >
      <div className={styles.categoryContent}>
        {category.link ? (
          <LinkTrack
            href={category.link}
            className={styles.dropdownLink}
            onClick={onCategorySelect}
          >
            {category.name}
          </LinkTrack>
        ) : (
          <span className={styles.dropdownLink}>{category.name}</span>
        )}
        {children.length > 0 && (
          <button
            type="button"
            className={styles.nestedIndicator}
            aria-label={`Подкатегории: ${category.name}`}
            aria-expanded={isOpen}
            onClick={() => setIsOpen(open => !open)}
          >
            ▶
          </button>
        )}
      </div>
      {isOpen && (
        <ul className={`${styles.subMenu} ${styles[`depth-${depth + 1}`]}`}>
          {children.map(child => (
            <RecursiveCategory
              key={child.id}
              category={child}
              onCategorySelect={onCategorySelect}
              depth={depth + 1}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
