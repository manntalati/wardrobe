import { render, screen, waitFor, within } from '@testing-library/react';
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

  it('uploads a photo into the chosen category and shows it', async () => {
    const user = userEvent.setup();
    const client = fakeClient();
    window.history.replaceState(null, '', '/?category=tops');
    render(<App client={client} />);
    await screen.findByRole('list', { name: 'Tops photos' });

    await user.click(screen.getByRole('button', { name: 'Add photo' }));
    const form = screen.getByRole('form', { name: 'Upload a photo' });
    const file = new File(['png'], 'tee.png', { type: 'image/png' });
    await user.upload(within(form).getByLabelText(/Choose a photo/), file);
    expect(within(form).getByLabelText('Category')).toHaveValue('tops');
    await user.click(within(form).getByRole('button', { name: 'Upload' }));

    expect(client.uploadPhoto).toHaveBeenCalledWith('tops', file);
    expect(await screen.findByRole('status')).toHaveTextContent('Photo added to Tops.');
    expect(screen.queryByRole('form', { name: 'Upload a photo' })).not.toBeInTheDocument();
    const images = within(screen.getByRole('list', { name: 'Tops photos' })).getAllByRole('img');
    expect(images[0]).toHaveAttribute('src', 'https://cdn.example.com/photos/photo_3.png');
    expect(screen.getByText('3 items')).toBeInTheDocument();
  });

  it('switches to the upload’s category when it differs from the open one', async () => {
    const user = userEvent.setup();
    const client = fakeClient();
    render(<App client={client} />);
    await screen.findByText('No shoes yet.');

    await user.click(screen.getByRole('button', { name: 'Add photo' }));
    await user.upload(screen.getByLabelText(/Choose a photo/), new File(['png'], 'tee.png', { type: 'image/png' }));
    await user.selectOptions(screen.getByLabelText('Category'), 'tops');
    await user.click(screen.getByRole('button', { name: 'Upload' }));

    expect(await screen.findByRole('heading', { name: 'Tops' })).toBeInTheDocument();
    expect(client.uploadPhoto).toHaveBeenCalledWith('tops', expect.any(File));
    await waitFor(() => expect(client.getCategoryPhotos).toHaveBeenLastCalledWith('tops', expect.any(AbortSignal)));
  });

  it('shows the server’s message when an upload fails', async () => {
    const user = userEvent.setup();
    const client = fakeClient({
      uploadPhoto: vi.fn().mockRejectedValue(new ApiError(413, 'file_too_large', 'file must be at most 10 MB')),
    });
    render(<App client={client} />);
    await screen.findByText('No shoes yet.');

    await user.click(screen.getByRole('button', { name: 'Add photo' }));
    await user.upload(screen.getByLabelText(/Choose a photo/), new File(['png'], 'big.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Upload' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('file must be at most 10 MB');
    expect(screen.getByRole('button', { name: 'Upload' })).toBeEnabled();
  });

  it('asks for a file before uploading', async () => {
    const user = userEvent.setup();
    const client = fakeClient();
    render(<App client={client} />);
    await screen.findByText('No shoes yet.');

    await user.click(screen.getByRole('button', { name: 'Add photo' }));
    await user.click(screen.getByRole('button', { name: 'Upload' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a photo to upload.');
    expect(client.uploadPhoto).not.toHaveBeenCalled();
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
