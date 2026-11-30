export interface Category {
  id: string;
  name: string;
  photo_count: number;
}

export interface Photo {
  id: string;
  url: string;
  uploaded_at: string;
}

export interface CategoryPhotos {
  category: string;
  photos: Photo[];
}

export interface UploadedPhoto extends Photo {
  category_id: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClient {
  listCategories(signal?: AbortSignal): Promise<Category[]>;
  getCategoryPhotos(categoryId: string, signal?: AbortSignal): Promise<CategoryPhotos>;
  uploadPhoto(categoryId: string, file: File): Promise<UploadedPhoto>;
}

export function createApiClient(baseUrl: string): ApiClient {
  const base = baseUrl.replace(/\/+$/, '');

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, { headers: { Accept: 'application/json' }, ...init });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      throw new ApiError(0, 'network_error', 'Could not reach the server. Check your connection and try again.');
    }

    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const error = (body as { error?: { code?: string; message?: string } } | null)?.error;
      throw new ApiError(
        res.status,
        error?.code ?? 'http_error',
        error?.message ?? `Request failed (${res.status})`,
      );
    }
    return body as T;
  }

  return {
    async listCategories(signal) {
      const { categories } = await request<{ categories: Category[] }>('/api/categories', { signal });
      return categories;
    },

    getCategoryPhotos(categoryId, signal) {
      return request<CategoryPhotos>(`/api/categories/${encodeURIComponent(categoryId)}/photos`, { signal });
    },

    uploadPhoto(categoryId, file) {
      const form = new FormData();
      form.append('category_id', categoryId);
      form.append('file', file);
      return request<UploadedPhoto>('/api/photos', { method: 'POST', body: form });
    },
  };
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL;
if (!apiBaseUrl) {
  console.warn('VITE_API_BASE_URL is not set; API requests will go to this site’s own origin.');
}

export const api = createApiClient(apiBaseUrl ?? '');
