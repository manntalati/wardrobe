import type { ClothingAttributes, OutfitPlan, ShoppingPlan, TrendReport } from '../../src/ai/schemas.js';
import type { AiClient, OutfitRequest, ShoppingRequest, TrendRequest } from '../../src/ai/types.js';
import type { Category, CategorySummary, Photo, StoredTrendReport } from '../../src/domain.js';
import type {
  CategoryRepository,
  NewPhoto,
  PhotoRepository,
  TrendReportRepository,
} from '../../src/repositories/types.js';
import type { FileStorage, PutFileInput } from '../../src/storage/types.js';
import type { Place, WeatherReport } from '../../src/weather/open-meteo.js';
import type { WeatherProvider } from '../../src/weather/types.js';

export class InMemoryCategoryRepository implements CategoryRepository {
  constructor(
    private readonly categories: Category[],
    private readonly photos: InMemoryPhotoRepository,
  ) {}

  async findById(id: string): Promise<Category | null> {
    return this.categories.find((category) => category.id === id) ?? null;
  }

  async listWithPhotoCounts(): Promise<CategorySummary[]> {
    return [...this.categories]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((category) => ({
        ...category,
        photoCount: this.photos.all.filter((photo) => photo.categoryId === category.id).length,
      }));
  }
}

export class InMemoryPhotoRepository implements PhotoRepository {
  readonly all: Photo[] = [];
  failNextCreate: Error | null = null;

  async create(photo: NewPhoto): Promise<Photo> {
    if (this.failNextCreate) {
      const err = this.failNextCreate;
      this.failNextCreate = null;
      throw err;
    }
    const created: Photo = { ...photo, description: null, attributes: null };
    this.all.push(created);
    return { ...created };
  }

  async listByCategoryId(categoryId: string): Promise<Photo[]> {
    return (await this.listAll()).filter((photo) => photo.categoryId === categoryId);
  }

  async listAll(): Promise<Photo[]> {
    return [...this.all]
      .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime() || b.id.localeCompare(a.id))
      .map((photo) => ({ ...photo }));
  }

  async saveAttributes(
    id: string,
    tagging: { description: string; attributes: ClothingAttributes },
  ): Promise<void> {
    const photo = this.all.find((p) => p.id === id);
    if (photo) Object.assign(photo, { description: tagging.description, attributes: tagging.attributes });
  }
}

export class InMemoryTrendReportRepository implements TrendReportRepository {
  readonly reports: StoredTrendReport[] = [];

  async findLatest(seasonKey: string, since: Date): Promise<StoredTrendReport | null> {
    return (
      this.reports
        .filter((r) => r.seasonKey === seasonKey && r.createdAt >= since)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
    );
  }

  async create(report: StoredTrendReport): Promise<void> {
    this.reports.push(report);
  }
}

export class InMemoryFileStorage implements FileStorage {
  readonly files = new Map<string, Omit<PutFileInput, 'key'>>();

  async put({ key, body, contentType }: PutFileInput): Promise<{ url: string }> {
    this.files.set(key, { body, contentType });
    return { url: `https://storage.example.com/${key}` };
  }

  async delete(key: string): Promise<void> {
    this.files.delete(key);
  }
}

export function attributes(overrides: Partial<ClothingAttributes> = {}): ClothingAttributes {
  return {
    is_clothing: true,
    item_type: 't-shirt',
    description: 'White cotton tee',
    colors: ['white'],
    pattern: 'solid',
    material: 'cotton',
    role: 'top',
    warmth: 'light',
    formality: 'casual',
    water_resistant: false,
    seasons: ['spring', 'summer'],
    style_tags: ['minimal'],
    ...overrides,
  };
}

export const TREND_REPORT: TrendReport = {
  season_label: 'Winter 2026–27',
  summary: 'Soft tailoring and warm neutrals.',
  trends: [
    {
      name: 'Chocolate brown',
      description: 'Brown replaces black as the go-to neutral.',
      how_to_wear: 'Swap a black coat for a brown one.',
      key_pieces: ['brown coat'],
      source_urls: ['https://vogue.example.com/trends', 'https://made-up.example.com/'],
    },
  ],
};

/** Scriptable stand-in for Claude. Each method records its calls and returns what the test set. */
export class FakeAiClient implements AiClient {
  describeCalls = 0;
  trendCalls: TrendRequest[] = [];
  outfitCalls: OutfitRequest[] = [];
  shoppingCalls: ShoppingRequest[] = [];

  describe: (callIndex: number) => ClothingAttributes | Error = () => attributes();
  trends: () => { report: TrendReport; sourceUrls: string[] } | Error = () => ({
    report: TREND_REPORT,
    sourceUrls: ['https://vogue.example.com/trends'],
  });
  outfits: (request: OutfitRequest) => OutfitPlan | Error = (request) => ({
    outfits: [
      {
        title: 'Easy layers',
        item_ids: request.items.slice(0, 2).map((item) => item.id),
        why_it_works: 'Light layers for a mild day.',
        trend_connection: '',
        styling_tip: 'Half-tuck the tee.',
      },
    ],
    missing_pieces: [],
  });
  shopping: (request: ShoppingRequest) => { plan: ShoppingPlan; sourceUrls: string[] } | Error = () => ({
    plan: { suggestions: [] },
    sourceUrls: [],
  });

  async describeClothing(): Promise<ClothingAttributes> {
    return unwrap(this.describe(this.describeCalls++));
  }

  async researchTrends(request: TrendRequest) {
    this.trendCalls.push(request);
    return unwrap(this.trends());
  }

  async suggestOutfits(request: OutfitRequest): Promise<OutfitPlan> {
    this.outfitCalls.push(request);
    return unwrap(this.outfits(request));
  }

  async findPieces(request: ShoppingRequest) {
    this.shoppingCalls.push(request);
    return unwrap(this.shopping(request));
  }
}

function unwrap<T>(value: T | Error): T {
  if (value instanceof Error) throw value;
  return value;
}

export const SAMPLE_WEATHER: WeatherReport = {
  latitude: 41.88,
  longitude: -87.63,
  timezone: 'America/Chicago',
  localTime: '2026-11-30T15:15',
  current: {
    temperatureC: 3.4,
    feelsLikeC: -0.3,
    humidityPct: 72,
    precipitationMm: 0,
    windKph: 9.2,
    weatherCode: 3,
    conditions: 'Overcast',
    isDay: true,
  },
  today: {
    highC: 4.1,
    lowC: -0.7,
    precipitationChancePct: 10,
    uvIndexMax: 2.5,
    weatherCode: 3,
    conditions: 'Overcast',
  },
};

export class FakeWeather implements WeatherProvider {
  calls = 0;
  failWith: Error | null = null;

  async getWeather(): Promise<WeatherReport> {
    this.calls++;
    if (this.failWith) throw this.failWith;
    return SAMPLE_WEATHER;
  }

  async searchPlaces(query: string): Promise<Place[]> {
    return query.toLowerCase().startsWith('chi')
      ? [{ name: 'Chicago', region: 'Illinois', country: 'United States', countryCode: 'US', latitude: 41.85, longitude: -87.65 }]
      : [];
  }
}
