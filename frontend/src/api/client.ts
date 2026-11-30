export interface Category {
  id: string;
  name: string;
  photo_count: number;
}

export interface Photo {
  id: string;
  url: string;
  uploaded_at: string;
  /** Short AI-written description; null until the photo has been tagged. */
  description?: string | null;
}

export interface CategoryPhotos {
  category: string;
  photos: Photo[];
}

export interface UploadedPhoto extends Photo {
  category_id: string;
}

export interface Weather {
  timezone: string;
  local_time: string;
  current: {
    conditions: string;
    weather_code: number;
    is_day: boolean;
    temperature_c: number;
    temperature_f: number;
    feels_like_c: number;
    feels_like_f: number;
    humidity_pct: number;
    wind_kph: number;
    wind_mph: number;
  };
  today: {
    conditions: string;
    weather_code: number;
    high_c: number;
    high_f: number;
    low_c: number;
    low_f: number;
    precipitation_chance_pct: number;
    uv_index_max: number;
  };
}

export interface Place {
  name: string;
  region: string | null;
  country: string | null;
  country_code: string | null;
  latitude: number;
  longitude: number;
}

/** A closet item as it appears inside an outfit or shopping suggestion. */
export interface ClosetItem {
  id: string;
  category_id: string;
  url: string;
  description: string | null;
}

export interface Trends {
  season: string;
  summary: string;
  researched_at: string;
  trends: {
    name: string;
    description: string;
    how_to_wear: string;
    key_pieces: string[];
    source_urls: string[];
  }[];
}

export interface Outfit {
  title: string;
  items: ClosetItem[];
  why_it_works: string;
  trend_connection: string;
  styling_tip: string;
}

export interface OutfitSuggestions {
  weather: Weather;
  trends: Trends | null;
  outfits: Outfit[];
  missing_pieces: string[];
  skipped_items: number;
}

export type Occasion = 'everyday' | 'work' | 'date_night' | 'workout' | 'formal_event' | 'outdoors' | 'travel';
export type Budget = 'any' | 'under_50' | '50_150' | '150_300' | 'over_300';

export interface ShoppingSuggestion {
  name: string;
  category_id: string | null;
  why: string;
  price_range: string;
  pairs_with: ClosetItem[];
  links: { title: string; url: string; retailer: string; price: string }[];
  search_url: string;
}

export interface ShoppingSuggestions {
  suggestions: ShoppingSuggestion[];
  trends: Trends | null;
  weather: Weather | null;
  skipped_items: number;
}

export interface ServerConfig {
  /** Whether the server has an Anthropic key: auto categories, outfits and shopping. */
  ai_enabled: boolean;
  max_upload_bytes: number;
}

/** category_id that asks the server to pick the category from the photo. */
export const AUTO_CATEGORY = 'auto';

export interface Coordinates {
  latitude: number;
  longitude: number;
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
  getConfig(signal?: AbortSignal): Promise<ServerConfig>;
  listCategories(signal?: AbortSignal): Promise<Category[]>;
  getCategoryPhotos(categoryId: string, signal?: AbortSignal): Promise<CategoryPhotos>;
  uploadPhoto(categoryId: string, file: File): Promise<UploadedPhoto>;
  getWeather(at: Coordinates, signal?: AbortSignal): Promise<Weather>;
  searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]>;
  suggestOutfits(
    request: Coordinates & { occasion: Occasion; notes?: string },
    signal?: AbortSignal,
  ): Promise<OutfitSuggestions>;
  suggestShopping(
    request: Partial<Coordinates> & { budget: Budget; country?: string; notes?: string },
    signal?: AbortSignal,
  ): Promise<ShoppingSuggestions>;
}

export function createApiClient(baseUrl: string): ApiClient {
  const base = baseUrl.replace(/\/+$/, '');

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        ...init,
        headers: { Accept: 'application/json', ...init?.headers },
      });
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
    getConfig(signal) {
      return request<ServerConfig>('/api/config', { signal });
    },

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

    getWeather({ latitude, longitude }, signal) {
      const query = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude) });
      return request<Weather>(`/api/weather?${query}`, { signal });
    },

    async searchPlaces(query, signal) {
      const { locations } = await request<{ locations: Place[] }>(
        `/api/locations?${new URLSearchParams({ query })}`,
        { signal },
      );
      return locations;
    },

    suggestOutfits(body, signal) {
      return request<OutfitSuggestions>('/api/outfits/suggestions', postJson(body, signal));
    },

    suggestShopping(body, signal) {
      return request<ShoppingSuggestions>('/api/shopping/suggestions', postJson(body, signal));
    },
  };
}

function postJson(body: unknown, signal?: AbortSignal): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  };
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL;
if (!apiBaseUrl) {
  console.warn('VITE_API_BASE_URL is not set; API requests will go to this site’s own origin.');
}

export const api = createApiClient(apiBaseUrl ?? '');
