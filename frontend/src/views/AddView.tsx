import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { ApiError, AUTO_CATEGORY, type ApiClient, type Category, type UploadedPhoto } from '../api/client';
import { errorMessage } from '../async-state';
import { prepareForUpload } from '../lib/prepare-upload';
import { takeSharedFiles } from '../pwa';

const MAX_PARALLEL_UPLOADS = 2;

type Status = 'waiting' | 'uploading' | 'done' | 'skipped' | 'failed';

interface QueueItem {
  key: string;
  file: File;
  previewUrl: string | null;
  categoryId: string;
  status: Status;
  message: string | null;
  /** Items cut out of this photo (automatic mode). */
  found: UploadedPhoto[];
}

interface Props {
  client: ApiClient;
  categories: Category[];
  aiEnabled: boolean;
  /** Category to start with when opened from a closet category. */
  defaultCategoryId: string | null;
  /** True when the app was opened from the share sheet with photos waiting. */
  receivingShare: boolean;
  onUploaded: (photo: UploadedPhoto) => void;
  onViewCloset: (categoryId: string | null) => void;
}

let nextKey = 0;

export function AddView({ client, categories, aiEnabled, defaultCategoryId, receivingShare, onUploaded, onViewCloset }: Props) {
  const ids = { camera: useId(), library: useId(), category: useId() };
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [categoryId, setCategoryId] = useState<string>('');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [dragging, setDragging] = useState(false);
  const started = useRef(new Set<string>());
  const queueRef = useRef<HTMLElement>(null);
  const [scrollToQueue, setScrollToQueue] = useState(0);
  const previews = useRef(new Set<string>());

  // With AI off and no category picked yet, photos wait instead of landing in an arbitrary category.
  const effectiveCategory = categoryTouched ? categoryId : aiEnabled ? AUTO_CATEGORY : (defaultCategoryId ?? '');

  // Free preview images when leaving the app's Add screen for good.
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    if (!receivingShare) return;
    let cancelled = false;
    void takeSharedFiles().then((files) => {
      if (!cancelled) addFiles(files);
    });
    return () => {
      cancelled = true;
    };
    // Runs once, on arrival from the share sheet.
  }, [receivingShare]);

  // Photos added before a category was chosen take the category once there is one.
  useEffect(() => {
    if (!effectiveCategory) return;
    setQueue((prev) =>
      prev.some((item) => !item.categoryId)
        ? prev.map((item) => (item.categoryId ? item : { ...item, categoryId: effectiveCategory }))
        : prev,
    );
  }, [effectiveCategory]);

  // Start waiting uploads, a couple at a time.
  useEffect(() => {
    let inFlight = queue.filter((item) => item.status === 'uploading').length;
    for (const item of queue) {
      if (inFlight >= MAX_PARALLEL_UPLOADS) break;
      if (item.status !== 'waiting' || !item.categoryId || started.current.has(item.key)) continue;
      started.current.add(item.key);
      inFlight++;
      void upload(item);
    }
  }, [queue]);

  function update(key: string, changes: Partial<QueueItem>) {
    setQueue((prev) => prev.map((item) => (item.key === key ? { ...item, ...changes } : item)));
  }

  async function upload(item: QueueItem) {
    update(item.key, { status: 'uploading', message: null });
    const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;
    try {
      const prepared = await prepareForUpload(item.file);
      if (item.categoryId === AUTO_CATEGORY) {
        // Find every item in the photo and cut each one out.
        const result = await client.addCapture(prepared);
        const [only] = result.items;
        const message =
          result.items.length === 1 && only
            ? `${categoryName(only.category_id)} · ${only.description ?? 'Added'}`
            : `Found ${result.items.length} items`;
        update(item.key, {
          status: 'done',
          message: result.skipped > 0 ? `${message} (${result.skipped} skipped)` : message,
          found: result.items,
        });
        result.items.forEach(onUploaded);
      } else {
        const photo = await client.uploadPhoto(item.categoryId, prepared);
        const category = categoryName(photo.category_id);
        update(item.key, {
          status: 'done',
          message: photo.description ? `${category} · ${photo.description}` : `Added to ${category}`,
        });
        onUploaded(photo);
      }
    } catch (err) {
      const skipped = err instanceof ApiError && (err.code === 'not_clothing' || err.code === 'no_items_found');
      update(item.key, {
        status: skipped ? 'skipped' : 'failed',
        message: skipped ? 'Skipped: no clothing found' : errorMessage(err),
      });
    }
  }

  function addFiles(files: Iterable<File>) {
    const items: QueueItem[] = [];
    for (const file of files) {
      const previewUrl = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;
      if (previewUrl) previews.current.add(previewUrl);
      items.push({
        key: `upload-${nextKey++}`,
        file,
        previewUrl,
        categoryId: effectiveCategory,
        status: 'waiting',
        message: null,
        found: [],
      });
    }
    if (items.length) {
      setQueue((prev) => [...items, ...prev]);
      setScrollToQueue((n) => n + 1);
    }
  }

  // On a phone the list starts below the fold; bring it into view so progress is visible.
  useEffect(() => {
    if (scrollToQueue) queueRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [scrollToQueue]);

  function retry(item: QueueItem) {
    started.current.delete(item.key);
    update(item.key, { status: 'waiting', categoryId: effectiveCategory, message: null });
  }

  function clearFinished() {
    setQueue((prev) => {
      for (const item of prev) {
        if (item.status === 'done' && item.previewUrl) {
          URL.revokeObjectURL(item.previewUrl);
          previews.current.delete(item.previewUrl);
        }
      }
      return prev.filter((item) => item.status !== 'done');
    });
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    addFiles([...event.dataTransfer.files].filter((file) => file.type.startsWith('image/')));
  }

  const counts = {
    done: queue.filter((item) => item.status === 'done').length,
    busy: queue.filter((item) => item.status === 'waiting' || item.status === 'uploading').length,
    problems: queue.filter((item) => item.status === 'failed' || item.status === 'skipped').length,
  };

  return (
    <>
      <header className="main__header">
        <div>
          <h1>Add photos</h1>
          <p className="main__subtitle">
            Take a photo or pick several at once. Photos from Meta glasses are in your camera roll after the Meta AI
            app imports them.
          </p>
        </div>
      </header>

      <div
        className={`card add-card${dragging ? ' add-card--dragging' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <div className="add-card__actions">
          <label htmlFor={ids.camera} className="button button--large">
            <CameraIcon /> Take photo
          </label>
          <input
            id={ids.camera}
            className="visually-hidden"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => {
              addFiles(event.target.files ?? []);
              event.target.value = '';
            }}
          />
          <label htmlFor={ids.library} className="button button--secondary button--large">
            <PhotosIcon /> Choose photos
          </label>
          <input
            id={ids.library}
            className="visually-hidden"
            type="file"
            accept="image/*"
            multiple
            onChange={(event) => {
              addFiles(event.target.files ?? []);
              event.target.value = '';
            }}
          />
        </div>

        <div className="add-card__category">
          <label htmlFor={ids.category} className="field-label">
            Category
          </label>
          <select
            id={ids.category}
            className="select"
            value={effectiveCategory}
            onChange={(event) => {
              setCategoryTouched(true);
              setCategoryId(event.target.value);
            }}
          >
            {!effectiveCategory && (
              <option value="" disabled>
                Choose a category
              </option>
            )}
            {aiEnabled && <option value={AUTO_CATEGORY}>Detect automatically</option>}
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <p className="muted small">
            {effectiveCategory === AUTO_CATEGORY
              ? 'Every item in a photo, even several at once, is cut out into its own picture and sorted into the right category.'
              : effectiveCategory
                ? 'Every photo you add now goes into this category.'
                : 'Pick where these photos go.'}
          </p>
        </div>
        <p className="add-card__drop-hint muted small">You can also drop photos here.</p>
      </div>

      {queue.length > 0 && (
        <section ref={queueRef} className="upload-queue" aria-labelledby="queue-heading">
          <div className="upload-queue__header">
            <h2 id="queue-heading" className="card__title">
              Uploads
            </h2>
            <p className="muted small" role="status" aria-live="polite">
              {[
                counts.busy > 0 && `${counts.busy} in progress`,
                counts.done > 0 && `${counts.done} added`,
                counts.problems > 0 && `${counts.problems} need attention`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <ul className="upload-queue__list" aria-label="Uploads">
            {queue.map((item) => (
              <li key={item.key} className={`upload-item upload-item--${item.status}`}>
                {item.previewUrl ? (
                  <img src={item.previewUrl} alt="" className="upload-item__thumb" />
                ) : (
                  <span className="upload-item__thumb" aria-hidden="true" />
                )}
                <div className="upload-item__text">
                  <span className="upload-item__name">{item.file.name || 'Photo'}</span>
                  <span className="upload-item__status">{statusText(item)}</span>
                  {item.found.length > 1 && (
                    <ul className="upload-item__found" aria-label={`Items found in ${item.file.name || 'photo'}`}>
                      {item.found.map((photo) => (
                        <li key={photo.id}>
                          <img src={photo.url} alt={photo.description ?? 'Item'} title={photo.description ?? undefined} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {item.status === 'failed' && (
                  <button type="button" className="button button--secondary button--small" onClick={() => retry(item)}>
                    Retry
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="upload-queue__footer">
            {counts.done > 0 && (
              <button type="button" className="link-button" onClick={clearFinished}>
                Clear added
              </button>
            )}
            <button
              type="button"
              className="button button--secondary"
              onClick={() => onViewCloset(effectiveCategory === AUTO_CATEGORY ? null : effectiveCategory)}
            >
              View closet
            </button>
          </div>
        </section>
      )}
    </>
  );
}

function statusText(item: QueueItem): string {
  switch (item.status) {
    case 'waiting':
      return item.categoryId ? 'Waiting…' : 'Choose a category above';
    case 'uploading':
      return item.categoryId === AUTO_CATEGORY ? 'Finding and cutting out items…' : 'Uploading…';
    default:
      return item.message ?? '';
  }
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function PhotosIcon() {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="m21 16-5-5-8 8" />
    </svg>
  );
}
