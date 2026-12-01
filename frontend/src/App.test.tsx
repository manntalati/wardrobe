import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { ApiError, type ApiClient, type Category, type Photo } from './api/client';

const CATEGORIES: Category[] = [
  { id: 'shoes', name: 'Shoes', photo_count: 0 },
  { id: 'tops', name: 'Tops', photo_count: 2 },
];

const TOPS: Photo[] = [
  { id: 'photo_2', url: 'https://cdn.example.com/photos/photo_2.jpg', uploaded_at: '2026-11-30T18:32:00Z' },
  { id: 'photo_1', url: 'https://cdn.example.com/photos/photo_1.jpg', uploaded_at: '2026-11-29T09:00:00Z' },
];

function fakeClient(overrides: Partial<ApiClient> = {}): ApiClient {
  const photosByCategory: Record<string, Photo[]> = { shoes: [], tops: TOPS };
  return {
    listCategories: vi.fn(async () => CATEGORIES),
    getCategoryPhotos: vi.fn(async (id: string) => ({ category: id, photos: photosByCategory[id] ?? [] })),
    uploadPhoto: vi.fn(async (categoryId: string) => ({
      id: 'photo_3',
      category_id: categoryId,
      url: 'https://cdn.example.com/photos/photo_3.png',
      uploaded_at: '2026-11-30T20:00:00Z',
    })),
    getConfig: vi.fn(async () => ({ ai_enabled: false, max_upload_bytes: 10485760 })),
    addCapture: vi.fn(),
    deletePhoto: vi.fn(async () => {}),
    getWeather: vi.fn(),
    searchPlaces: vi.fn(),
    suggestOutfits: vi.fn(),
    suggestShopping: vi.fn(),
    ...overrides,
  };
}

function nav() {
  return screen.getByRole('navigation', { name: 'Categories' });
}

describe('App', () => {
  it('lists categories and opens the first one by default', async () => {
    const client = fakeClient();
    render(<App client={client} />);

    expect(await screen.findByRole('heading', { name: 'Shoes' })).toBeInTheDocument();
    expect(within(nav()).getByRole('button', { name: /Shoes/ })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByText('No shoes yet.')).toBeInTheDocument();
    expect(client.getCategoryPhotos).toHaveBeenCalledWith('shoes', expect.any(AbortSignal));
    expect(window.location.search).toBe('?category=shoes');
  });

  it('opens the category named in the URL', async () => {
    window.history.replaceState(null, '', '/?category=tops');
    render(<App client={fakeClient()} />);

    const gallery = await screen.findByRole('list', { name: 'Tops photos' });
    const images = within(gallery).getAllByRole('img');
    expect(images.map((img) => img.getAttribute('src'))).toEqual(TOPS.map((photo) => photo.url));
  });

  it('loads photos when another category is selected', async () => {
    const user = userEvent.setup();
    const client = fakeClient();
    render(<App client={client} />);
    await screen.findByText('No shoes yet.');

    await user.click(within(nav()).getByRole('button', { name: /Tops/ }));

    expect(await screen.findByRole('list', { name: 'Tops photos' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tops' })).toBeInTheDocument();
    expect(screen.getByText('2 items')).toBeInTheDocument();
    expect(client.getCategoryPhotos).toHaveBeenLastCalledWith('tops', expect.any(AbortSignal));
  });

  it('removes an item from the closet', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const client = fakeClient();
    window.history.replaceState(null, '', '/?category=tops');
    render(<App client={client} />);

    const gallery = await screen.findByRole('list', { name: 'Tops photos' });
    await user.click(within(gallery).getAllByRole('button', { name: /^Remove/ })[0]!);

    expect(client.deletePhoto).toHaveBeenCalledWith('photo_2');
    expect(within(gallery).getAllByRole('img')).toHaveLength(1);
    expect(screen.getByText('1 item')).toBeInTheDocument();
    expect(within(nav()).getByRole('button', { name: /Tops/ })).toHaveTextContent('1');
  });

  it('keeps the item when removal is cancelled', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const client = fakeClient();
    window.history.replaceState(null, '', '/?category=tops');
    render(<App client={client} />);

    const gallery = await screen.findByRole('list', { name: 'Tops photos' });
    await user.click(within(gallery).getAllByRole('button', { name: /^Remove/ })[0]!);

    expect(client.deletePhoto).not.toHaveBeenCalled();
    expect(within(gallery).getAllByRole('img')).toHaveLength(2);
  });

  it('lets the user retry when categories fail to load', async () => {
    const user = userEvent.setup();
    const listCategories = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(0, 'network_error', 'Could not reach the server.'))
      .mockResolvedValueOnce(CATEGORIES);
    render(<App client={fakeClient({ listCategories })} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.');
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { name: 'Shoes' })).toBeInTheDocument();
  });

  it('lets the user retry when photos fail to load', async () => {
    const user = userEvent.setup();
    const getCategoryPhotos = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(500, 'internal_error', 'Something went wrong'))
      .mockResolvedValueOnce({ category: 'shoes', photos: [] });
    render(<App client={fakeClient({ getCategoryPhotos })} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('No shoes yet.')).toBeInTheDocument();
  });
});
