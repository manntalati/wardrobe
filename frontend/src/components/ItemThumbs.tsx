import type { ClosetItem } from '../api/client';

export function ItemThumbs({ items, size = 'large' }: { items: ClosetItem[]; size?: 'large' | 'small' }) {
  return (
    <ul className={`item-thumbs item-thumbs--${size}`}>
      {items.map((item) => (
        <li key={item.id}>
          <img src={item.url} alt={item.description ?? 'Closet item'} loading="lazy" decoding="async" />
        </li>
      ))}
    </ul>
  );
}
