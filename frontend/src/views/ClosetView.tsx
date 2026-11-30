import { useEffect, useState } from 'react';
import type { ApiClient, Category, Photo, UploadedPhoto } from '../api/client';
import { errorMessage, isAbort, type AsyncState } from '../async-state';
import { PhotoGrid } from '../components/PhotoGrid';
import { UploadPanel } from '../components/UploadPanel';

interface Props {
  client: ApiClient;
  categories: Category[];
  category: Category;
  /** Called after an upload so the app can update counts and show the photo's category. */
  onPhotoUploaded: (photo: UploadedPhoto) => void;
}

export function ClosetView({ client, categories, category, onPhotoUploaded }: Props) {
  // Photos are tagged with the category they belong to, so switching categories
  // shows a loading state instead of the previous category's photos.
  const [photos, setPhotos] = useState<{ categoryId: string; state: AsyncState<Photo[]> } | null>(null);
  const [photosAttempt, setPhotosAttempt] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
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
  }, [client, activeId, photosAttempt]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  function retryPhotos() {
    setPhotos(null);
    setPhotosAttempt((n) => n + 1);
  }

  function handleUploaded(photo: UploadedPhoto) {
    setUploadOpen(false);
    if (photo.category_id === activeId) {
      if (photos?.categoryId === activeId && photos.state.status === 'ready') {
        const added: Photo = { id: photo.id, url: photo.url, uploaded_at: photo.uploaded_at };
        setPhotos({ categoryId: activeId, state: { status: 'ready', data: [added, ...photos.state.data] } });
      } else {
        // The list was still loading or had failed; fetch it again so it includes the new photo.
        retryPhotos();
      }
    }
    onPhotoUploaded(photo);
    const name = categories.find((c) => c.id === photo.category_id)?.name;
    setNotice(name ? `Photo added to ${name}.` : 'Photo added.');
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
        {!uploadOpen && (
          <button type="button" className="button" onClick={() => setUploadOpen(true)}>
            Add photo
          </button>
        )}
      </header>

      {uploadOpen && (
        <UploadPanel
          client={client}
          categories={categories}
          defaultCategoryId={activeId}
          onUploaded={handleUploaded}
          onCancel={() => setUploadOpen(false)}
        />
      )}

      <div className="notice" role="status" aria-live="polite">
        {notice}
      </div>

      <PhotoGrid
        photos={activePhotos}
        categoryName={category.name}
        onRetry={retryPhotos}
        onAddPhoto={() => setUploadOpen(true)}
      />
    </>
  );
}
