import { useCallback, useEffect, useState } from 'react';
import { api as defaultClient, type ApiClient, type Category, type Photo, type UploadedPhoto } from './api/client';
import { errorMessage, isAbort, type AsyncState } from './async-state';
import { CategoryNav } from './components/CategoryNav';
import { PhotoGrid } from './components/PhotoGrid';
import { UploadPanel } from './components/UploadPanel';

const CATEGORY_PARAM = 'category';

function readCategoryFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get(CATEGORY_PARAM);
}

export function App({ client = defaultClient }: { client?: ApiClient }) {
  const [categories, setCategories] = useState<AsyncState<Category[]>>({ status: 'loading' });
  const [categoriesAttempt, setCategoriesAttempt] = useState(0);
  const [requestedId, setRequestedId] = useState<string | null>(readCategoryFromUrl);
  // Photos are tagged with the category they belong to, so switching categories
  // shows a loading state instead of the previous category's photos.
  const [photos, setPhotos] = useState<{ categoryId: string; state: AsyncState<Photo[]> } | null>(null);
  const [photosAttempt, setPhotosAttempt] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const categoryList = categories.status === 'ready' ? categories.data : [];
  // Fall back to the first category when none (or an unknown one) is in the URL.
  const activeCategory =
    categoryList.find((category) => category.id === requestedId) ?? categoryList[0] ?? null;
  const activeId = activeCategory?.id ?? null;
  const activePhotos: AsyncState<Photo[]> =
    photos && photos.categoryId === activeId ? photos.state : { status: 'loading' };

  useEffect(() => {
    const controller = new AbortController();
    client
      .listCategories(controller.signal)
      .then((data) => setCategories({ status: 'ready', data }))
      .catch((err: unknown) => {
        if (!isAbort(err)) setCategories({ status: 'error', error: errorMessage(err) });
      });
    return () => controller.abort();
  }, [client, categoriesAttempt]);

  useEffect(() => {
    if (!activeId) return;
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
    if (!activeId || readCategoryFromUrl() === activeId) return;
    const url = new URL(window.location.href);
    url.searchParams.set(CATEGORY_PARAM, activeId);
    window.history.replaceState(null, '', url);
  }, [activeId]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const selectCategory = useCallback((categoryId: string) => {
    setRequestedId(categoryId);
    setNotice(null);
  }, []);

  function retryCategories() {
    setCategories({ status: 'loading' });
    setCategoriesAttempt((n) => n + 1);
  }

  function retryPhotos() {
    setPhotos(null);
    setPhotosAttempt((n) => n + 1);
  }

  function handleUploaded(photo: UploadedPhoto) {
    setUploadOpen(false);
    setCategories((prev) =>
      prev.status === 'ready'
        ? {
            ...prev,
            data: prev.data.map((category) =>
              category.id === photo.category_id
                ? { ...category, photo_count: category.photo_count + 1 }
                : category,
            ),
          }
        : prev,
    );
    if (photo.category_id === activeId) {
      if (photos?.categoryId === activeId && photos.state.status === 'ready') {
        const added: Photo = { id: photo.id, url: photo.url, uploaded_at: photo.uploaded_at };
        setPhotos({ categoryId: activeId, state: { status: 'ready', data: [added, ...photos.state.data] } });
      } else {
        // The list was still loading or had failed; fetch it again so it includes the new photo.
        retryPhotos();
      }
    } else {
      setRequestedId(photo.category_id);
    }
    const name = categoryList.find((category) => category.id === photo.category_id)?.name;
    setNotice(name ? `Photo added to ${name}.` : 'Photo added.');
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <HangerIcon />
          <span>Wardrobe</span>
        </div>
        {categories.status === 'ready' && (
          <CategoryNav categories={categories.data} activeId={activeId} onSelect={selectCategory} />
        )}
        {categories.status === 'loading' && <p className="sidebar__status">Loading categories…</p>}
      </aside>

      <main className="main">
        {categories.status === 'error' ? (
          <div className="state-message" role="alert">
            <p>Couldn’t load your wardrobe. {categories.error}</p>
            <button type="button" className="button button--secondary" onClick={retryCategories}>
              Try again
            </button>
          </div>
        ) : (
          <>
            <header className="main__header">
              <div>
                <h1>{activeCategory?.name ?? 'Wardrobe'}</h1>
                {activeCategory && (
                  <p className="main__subtitle">
                    {activeCategory.photo_count} {activeCategory.photo_count === 1 ? 'item' : 'items'}
                  </p>
                )}
              </div>
              {!uploadOpen && (
                <button
                  type="button"
                  className="button"
                  onClick={() => setUploadOpen(true)}
                  disabled={categoryList.length === 0}
                >
                  Add photo
                </button>
              )}
            </header>

            {uploadOpen && (
              <UploadPanel
                client={client}
                categories={categoryList}
                defaultCategoryId={activeId}
                onUploaded={handleUploaded}
                onCancel={() => setUploadOpen(false)}
              />
            )}

            <div className="notice" role="status" aria-live="polite">
              {notice}
            </div>

            {activeCategory && (
              <PhotoGrid
                photos={activePhotos}
                categoryName={activeCategory.name}
                onRetry={retryPhotos}
                onAddPhoto={() => setUploadOpen(true)}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

function HangerIcon() {
  return (
    <svg
      className="brand__icon"
      viewBox="0 0 32 32"
      width={24}
      height={24}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M13 9a3 3 0 1 1 4.4 2.65c-.85.46-1.4 1.1-1.4 2.05V15" />
      <path d="M16 15 3.6 23.3A1.8 1.8 0 0 0 4.6 26.6h22.8a1.8 1.8 0 0 0 1-3.3Z" />
    </svg>
  );
}
