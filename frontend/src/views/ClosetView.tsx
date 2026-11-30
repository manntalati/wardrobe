import { useEffect, useState } from 'react';
import type { ApiClient, Category, Photo } from '../api/client';
import { errorMessage, isAbort, type AsyncState } from '../async-state';
import { PhotoGrid } from '../components/PhotoGrid';

interface Props {
  client: ApiClient;
  category: Category;
  /** Bumped by the app when photos were added elsewhere, to reload the list. */
  version: number;
  onAddPhotos: (categoryId: string) => void;
}

export function ClosetView({ client, category, version, onAddPhotos }: Props) {
  // Photos are tagged with the category they belong to, so switching categories
  // shows a loading state instead of the previous category's photos.
  const [photos, setPhotos] = useState<{ categoryId: string; state: AsyncState<Photo[]> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const activeId = category.id;
  const activePhotos: AsyncState<Photo[]> =
    photos && photos.categoryId === activeId ? photos.state : { status: 'loading' };

  useEffect(() => {
    const controller = new AbortController();
    client
      .getCategoryPhotos(activeId, controller.signal)
      .then(({ photos: data }) => setPhotos({ categoryId: activeId, state: { status: 'ready', data } }))
      .catch((err: unknown) => {
        if (!isAbort(err)) {
          setPhotos({ categoryId: activeId, state: { status: 'error', error: errorMessage(err) } });
        }
      });
    return () => controller.abort();
  }, [client, activeId, attempt, version]);

  return (
    <>
      <header className="main__header">
        <div>
          <h1>{category.name}</h1>
          <p className="main__subtitle">
            {category.photo_count} {category.photo_count === 1 ? 'item' : 'items'}
          </p>
        </div>
        <button type="button" className="button" onClick={() => onAddPhotos(activeId)}>
          Add photos
        </button>
      </header>

      <PhotoGrid
        photos={activePhotos}
        categoryName={category.name}
        onRetry={() => {
          setPhotos(null);
          setAttempt((n) => n + 1);
        }}
        onAddPhoto={() => onAddPhotos(activeId)}
      />
    </>
  );
}
