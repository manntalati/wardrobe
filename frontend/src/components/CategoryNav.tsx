import { useEffect, useRef } from 'react';
import type { Category } from '../api/client';

interface Props {
  categories: Category[];
  activeId: string | null;
  onSelect: (categoryId: string) => void;
}

export function CategoryNav({ categories, activeId, onSelect }: Props) {
  const activeRef = useRef<HTMLButtonElement>(null);

  // On small screens the nav is a horizontal strip; keep the active chip visible.
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  return (
    <nav aria-label="Categories" className="category-nav">
      <ul>
        {categories.map((category) => {
          const active = category.id === activeId;
          return (
            <li key={category.id}>
              <button
                type="button"
                ref={active ? activeRef : undefined}
                className="category-nav__item"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelect(category.id)}
              >
                <span>{category.name}</span>
                <span className="category-nav__count" aria-label={`${category.photo_count} photos`}>
                  {category.photo_count}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
