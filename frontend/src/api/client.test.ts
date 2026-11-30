import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from './client';

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('createApiClient', () => {
  it('loads a category’s photos from the base URL', async () => {
    const body = { category: 'tops', photos: [{ id: 'photo_1', url: 'https://x/1.jpg', uploaded_at: '2026-11-30T18:32:00Z' }] };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, body));
    vi.stubGlobal('fetch', fetchMock);

    const result = await createApiClient('https://api.example.com/').getCategoryPhotos('tops');

    expect(result).toEqual(body);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.example.com/api/categories/tops/photos');
  });

  it('encodes category ids', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { category: 'a/b', photos: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await createApiClient('https://api.example.com').getCategoryPhotos('a/b');

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.example.com/api/categories/a%2Fb/photos');
  });

  it('uploads multipart form data with category_id and file', async () => {
    const created = { id: 'photo_1', category_id: 'tops', url: 'https://x/1.jpg', uploaded_at: '2026-11-30T18:32:00Z' };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(201, created));
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['img'], 'shirt.jpg', { type: 'image/jpeg' });

    const result = await createApiClient('https://api.example.com').uploadPhoto('tops', file);

    expect(result).toEqual(created);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.example.com/api/photos');
    expect(init.method).toBe('POST');
    const form = init.body as FormData;
    expect(form.get('category_id')).toBe('tops');
    expect((form.get('file') as File).name).toBe('shirt.jpg');
  });

  it('posts outfit requests as JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { outfits: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await createApiClient('https://api.example.com').suggestOutfits({
      latitude: 41.85,
      longitude: -87.65,
      occasion: 'work',
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.example.com/api/outfits/suggestions');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Accept: 'application/json', 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body as string)).toEqual({ latitude: 41.85, longitude: -87.65, occasion: 'work' });
  });

  it('builds weather and place queries', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, {}))
      .mockResolvedValueOnce(jsonResponse(200, { locations: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const client = createApiClient('https://api.example.com');

    await client.getWeather({ latitude: 41.85, longitude: -87.65 });
    expect(await client.searchPlaces('São Paulo')).toEqual([]);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.example.com/api/weather?latitude=41.85&longitude=-87.65');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://api.example.com/api/locations?query=S%C3%A3o+Paulo');
  });

  it('turns API error bodies into ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(404, { error: { code: 'category_not_found', message: 'Category "hats" not found' } }),
      ),
    );

    const promise = createApiClient('https://api.example.com').getCategoryPhotos('hats');

    await expect(promise).rejects.toEqual(new ApiError(404, 'category_not_found', 'Category "hats" not found'));
  });

  it('handles non-JSON error responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Bad gateway', { status: 502 })));

    await expect(createApiClient('').listCategories()).rejects.toMatchObject({
      status: 502,
      code: 'http_error',
      message: 'Request failed (502)',
    });
  });

  it('reports network failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(createApiClient('').listCategories()).rejects.toMatchObject({ code: 'network_error' });
  });
});
