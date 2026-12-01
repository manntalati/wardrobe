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
  onPhotoRemoved: (categoryId: string) => void;
}

export function ClosetView({ client, category, version, onAddPhotos, onPhotoRemoved }: Props) {
  const [notice, setNotice] = useState<string | null>(null);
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

  async function remove(photo: Photo) {
    if (!window.confirm(`Remove ${photo.description ?? 'this item'} from your closet?`)) return;
    try {
      await client.deletePhoto(photo.id);
      setPhotos((prev) =>
        prev && prev.state.status === 'ready'
          ? { ...prev, state: { status: 'ready', data: prev.state.data.filter((p) => p.id !== photo.id) } }
          : prev,
      );
      onPhotoRemoved(activeId);
      setNotice('Removed.');
    } catch (err) {
      setNotice(`Couldn’t remove it. ${errorMessage(err)}`);
    }
  }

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

      <div className="notice" role="status" aria-live="polite">
        {notice}
      </div>

      <PhotoGrid
        photos={activePhotos}
        categoryName={category.name}
        onRetry={() => {
          setPhotos(null);
          setAttempt((n) => n + 1);
        }}
        onAddPhoto={() => onAddPhotos(activeId)}
        onRemove={remove}
      />
    </>
  );
}
