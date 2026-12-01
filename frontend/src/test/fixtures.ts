import { vi } from 'vitest';
import type { ApiClient, Category, OutfitSuggestions, ShoppingSuggestions, Weather } from '../api/client';

export const CATEGORIES: Category[] = [
  { id: 'shoes', name: 'Shoes', photo_count: 1 },
  { id: 'tops', name: 'Tops', photo_count: 2 },
];

export const WEATHER: Weather = {
  timezone: 'America/Chicago',
  local_time: '2026-11-30T15:15',
  current: {
    conditions: 'Overcast',
    weather_code: 3,
    is_day: true,
    temperature_c: 3,
    temperature_f: 38,
    feels_like_c: 0,
    feels_like_f: 31,
    humidity_pct: 72,
    wind_kph: 9,
    wind_mph: 6,
  },
  today: {
    conditions: 'Light rain',
    weather_code: 61,
    high_c: 4,
    high_f: 39,
    low_c: -1,
    low_f: 31,
    precipitation_chance_pct: 40,
    uv_index_max: 2.5,
  },
};

const TEE = { id: 'photo_1', category_id: 'tops', url: 'https://cdn.example.com/tee.jpg', description: 'Rust tee', layer: 'base' as const };
const BOOTS = { id: 'photo_2', category_id: 'shoes', url: 'https://cdn.example.com/boots.jpg', description: 'Brown boots', layer: 'none' as const };
const HOODIE = { id: 'photo_3', category_id: 'tops', url: 'https://cdn.example.com/hoodie.jpg', description: 'Oatmeal hoodie', layer: 'mid' as const };
const JACKET = { id: 'photo_4', category_id: 'outerwear', url: 'https://cdn.example.com/jacket.jpg', description: 'Waxed jacket', layer: 'outer' as const };
const JEANS = { id: 'photo_5', category_id: 'bottoms', url: 'https://cdn.example.com/jeans.jpg', description: 'Dark jeans', layer: 'none' as const };

export const OUTFITS: OutfitSuggestions = {
  weather: WEATHER,
  layer_plan: {
    layer_count: 3,
    layers: ['base', 'mid', 'outer'],
    carry_layer: false,
    wet: true,
    coldest_c: -1,
    coldest_f: 31,
    warmest_c: 4,
    warmest_f: 39,
    accessories: ['beanie', 'scarf', 'gloves'],
  },
  trends: {
    season: 'Fall 2026',
    summary: 'Warm browns and soft tailoring.',
    researched_at: '2026-11-29T12:00:00Z',
    trends: [
      {
        name: 'Chocolate brown',
        description: 'Brown is the new black.',
        how_to_wear: 'Swap black boots for brown.',
        key_pieces: ['brown boots'],
        source_urls: ['https://www.vogue.example.com/trends', 'javascript:alert(1)'],
      },
    ],
  },
  outfits: [
    {
      title: 'Rainy-day earth tones',
      layers: [
        { slot: 'base', item: TEE },
        { slot: 'mid', item: HOODIE },
        { slot: 'outer', item: JACKET },
      ],
      one_piece: null,
      bottom: JEANS,
      footwear: BOOTS,
      accessories: [],
      warmth: { score: 6, target: 7, fit: 'right' },
      warnings: ['Rain or snow is likely and the Waxed jacket isn’t water-resistant.'],
      why_it_works: 'Boots handle the drizzle.',
      trend_connection: 'Leans into chocolate brown.',
      styling_tip: 'Roll the sleeves once.',
    },
  ],
  missing_pieces: ['A waterproof jacket'],
  trend_matches: [{ trend: 'Chocolate brown', items: [BOOTS] }],
  skipped_items: 0,
};

export const SHOPPING: ShoppingSuggestions = {
  suggestions: [
    {
      name: 'Waterproof trench coat',
      category_id: 'tops',
      why: 'Nothing in the closet keeps out rain.',
      price_range: '$120–200',
      pairs_with: [TEE],
      links: [
        { title: 'Classic trench', url: 'https://shop.example.com/trench', retailer: 'Example Shop', price: '$159' },
        { title: 'Sneaky', url: 'javascript:alert(1)', retailer: 'Bad', price: '' },
      ],
      search_url: 'https://www.google.com/search?tbm=shop&q=Waterproof%20trench%20coat',
    },
  ],
  trends: null,
  weather: null,
  skipped_items: 0,
};

export function fakeClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    getConfig: vi.fn(async () => ({ ai_enabled: true, max_upload_bytes: 10485760 })),
    listCategories: vi.fn(async () => CATEGORIES),
    getCategoryPhotos: vi.fn(async (id: string) => ({ category: id, photos: [] })),
    uploadPhoto: vi.fn(),
    addCapture: vi.fn(),
    deletePhoto: vi.fn(async () => {}),
    getWeather: vi.fn(async () => WEATHER),
    searchPlaces: vi.fn(async () => [
      { name: 'Chicago', region: 'Illinois', country: 'United States', country_code: 'US', latitude: 41.85, longitude: -87.65 },
    ]),
    suggestOutfits: vi.fn(async () => OUTFITS),
    suggestShopping: vi.fn(async () => SHOPPING),
    ...overrides,
  };
}
