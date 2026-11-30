import { useCallback, useEffect, useState } from 'react';
import { api as defaultClient, type ApiClient, type Category, type UploadedPhoto } from './api/client';
import { errorMessage, isAbort, type AsyncState } from './async-state';
import { CategoryNav } from './components/CategoryNav';
import {
  loadSavedLocation,
  loadTemperatureUnit,
  saveLocation,
  saveTemperatureUnit,
  type SavedLocation,
  type TemperatureUnit,
} from './preferences';
import { ClosetView } from './views/ClosetView';
import { OutfitsView } from './views/OutfitsView';
import { ShopView } from './views/ShopView';

type View = 'closet' | 'outfits' | 'shop';

const VIEWS: { id: View; label: string }[] = [
  { id: 'closet', label: 'Closet' },
  { id: 'outfits', label: 'Outfits' },
  { id: 'shop', label: 'Shop' },
];

function readUrl(): { view: View; categoryId: string | null } {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  return {
    view: view === 'outfits' || view === 'shop' ? view : 'closet',
    categoryId: params.get('category'),
  };
}

export function App({ client = defaultClient }: { client?: ApiClient }) {
  const [initialUrl] = useState(readUrl);
  const [view, setView] = useState<View>(initialUrl.view);
  // Views stay mounted once opened, so switching tabs never throws away results.
  const [visited, setVisited] = useState<Set<View>>(() => new Set([initialUrl.view]));
  const [categories, setCategories] = useState<AsyncState<Category[]>>({ status: 'loading' });
  const [categoriesAttempt, setCategoriesAttempt] = useState(0);
  const [requestedCategoryId, setRequestedCategoryId] = useState<string | null>(initialUrl.categoryId);
  const [location, setLocation] = useState<SavedLocation | null>(loadSavedLocation);
  const [unit, setUnit] = useState<TemperatureUnit>(loadTemperatureUnit);
  const [shopNeeds, setShopNeeds] = useState<{ text: string; requestId: number } | null>(null);

  const categoryList = categories.status === 'ready' ? categories.data : [];
  // Fall back to the first category when none (or an unknown one) is in the URL.
  const activeCategory =
    categoryList.find((category) => category.id === requestedCategoryId) ?? categoryList[0] ?? null;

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
    const url = new URL(window.location.href);
    if (view === 'closet') url.searchParams.delete('view');
    else url.searchParams.set('view', view);
    if (view === 'closet' && activeCategory) url.searchParams.set('category', activeCategory.id);
    else if (view !== 'closet') url.searchParams.delete('category');
    if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  }, [view, activeCategory]);

  const showView = useCallback((next: View) => {
    setView(next);
    setVisited((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
  }, []);

  const selectCategory = useCallback(
    (categoryId: string) => {
      setRequestedCategoryId(categoryId);
      showView('closet');
    },
    [showView],
  );

  function handlePhotoUploaded(photo: UploadedPhoto) {
    setCategories((prev) =>
      prev.status === 'ready'
        ? {
            ...prev,
            data: prev.data.map((category) =>
              category.id === photo.category_id ? { ...category, photo_count: category.photo_count + 1 } : category,
            ),
          }
        : prev,
    );
    setRequestedCategoryId(photo.category_id);
  }

  function changeLocation(next: SavedLocation) {
    setLocation(next);
    saveLocation(next);
  }

  function changeUnit(next: TemperatureUnit) {
    setUnit(next);
    saveTemperatureUnit(next);
  }

  function shopFor(needs: string) {
    setShopNeeds((prev) => ({ text: needs, requestId: (prev?.requestId ?? 0) + 1 }));
    showView('shop');
  }

  function retryCategories() {
    setCategories({ status: 'loading' });
    setCategoriesAttempt((n) => n + 1);
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <HangerIcon />
          <span>Wardrobe</span>
        </div>

        <nav aria-label="Sections" className="section-nav">
          <ul>
            {VIEWS.map(({ id, label }) => (
              <li key={id}>
                <button
                  type="button"
                  className="section-nav__item"
                  aria-current={view === id ? 'page' : undefined}
                  onClick={() => showView(id)}
                >
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        {view === 'closet' && (
          <>
            <h2 className="sidebar__heading">Categories</h2>
            {categories.status === 'ready' && (
              <CategoryNav categories={categories.data} activeId={activeCategory?.id ?? null} onSelect={selectCategory} />
            )}
            {categories.status === 'loading' && <p className="sidebar__status">Loading categories…</p>}
          </>
        )}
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
            <div hidden={view !== 'closet'}>
              {activeCategory ? (
                <ClosetView
                  client={client}
                  categories={categoryList}
                  category={activeCategory}
                  onPhotoUploaded={handlePhotoUploaded}
                />
              ) : (
                categories.status === 'ready' && (
                  <div className="state-message">
                    <p>No categories yet.</p>
                  </div>
                )
              )}
            </div>

            {visited.has('outfits') && (
              <div hidden={view !== 'outfits'}>
                <OutfitsView
                  client={client}
                  location={location}
                  onLocationChange={changeLocation}
                  unit={unit}
                  onUnitChange={changeUnit}
                  onGoToCloset={() => showView('closet')}
                  onShopFor={shopFor}
                />
              </div>
            )}

            {visited.has('shop') && (
              <div hidden={view !== 'shop'}>
                <ShopView
                  client={client}
                  categories={categoryList}
                  location={location}
                  needs={shopNeeds}
                  onGoToCloset={() => showView('closet')}
                />
              </div>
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
