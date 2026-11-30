import type { AiClient } from '../ai/types.js';
import type { Photo, StoredTrendReport } from '../domain.js';
import { filterToKnownUrls } from '../lib/urls.js';
import { seasonAt } from '../lib/season.js';
import type { CategoryRepository, PhotoRepository } from '../repositories/types.js';
import type { WeatherReport } from '../weather/open-meteo.js';
import type { WeatherProvider } from '../weather/types.js';
import { assertAiEnabled, loadTaggedCloset, resolveItems } from './closet.js';
import type { TaggingService } from './tagging.service.js';
import type { TrendService } from './trend.service.js';

export const BUDGETS = {
  any: null,
  under_50: 'Under $50 (or the local equivalent)',
  '50_150': '$50–150 (or the local equivalent)',
  '150_300': '$150–300 (or the local equivalent)',
  over_300: '$300 and up (or the local equivalent)',
} as const;
export type Budget = keyof typeof BUDGETS;

export interface ShoppingLink {
  title: string;
  url: string;
  retailer: string;
  price: string;
}

export interface ShoppingSuggestion {
  name: string;
  categoryId: string | null;
  why: string;
  priceRange: string;
  pairsWith: Photo[];
  /** Only links that appeared in Claude's web search results. */
  links: ShoppingLink[];
  /** A store search for the piece, always present as a fallback. */
  searchUrl: string;
}

export interface ShoppingSuggestions {
  suggestions: ShoppingSuggestion[];
  trends: StoredTrendReport | null;
  weather: WeatherReport | null;
  skippedItems: number;
}

const MAX_LINKS = 3;

export class ShoppingService {
  constructor(
    private readonly deps: {
      photos: PhotoRepository;
      categories: CategoryRepository;
      tagging: TaggingService;
      trends: TrendService | null;
      weather: WeatherProvider;
      ai: AiClient | null;
      now?: () => Date;
    },
  ) {}

  async suggest(input: {
    latitude: number | null;
    longitude: number | null;
    budget: Budget;
    country: string | null;
    notes: string | null;
  }): Promise<ShoppingSuggestions> {
    assertAiEnabled(this.deps.tagging);
    const ai = this.deps.ai!;
    const now = this.deps.now?.() ?? new Date();
    const latitude = input.latitude ?? 40; // Northern-hemisphere seasons when location is unknown.
    const hasLocation = input.latitude !== null && input.longitude !== null;

    const [closet, categories, trends, weather] = await Promise.all([
      loadTaggedCloset(this.deps.photos, this.deps.tagging, { minItems: 1 }),
      this.deps.categories.listWithPhotoCounts(),
      this.deps.trends?.currentOrNull(latitude) ?? null,
      hasLocation ? this.deps.weather.getWeather(input.latitude!, input.longitude!).catch(() => null) : null,
    ]);

    const { plan, sourceUrls } = await ai.findPieces({
      items: closet.items,
      categories: categories.map(({ id, name }) => ({ id, name })),
      trends: trends?.report ?? null,
      weather,
      seasonLabel: seasonAt(now, latitude).label,
      budget: BUDGETS[input.budget],
      country: input.country,
      notes: input.notes,
    });

    const categoryIds = new Set(categories.map((category) => category.id));
    const suggestions = plan.suggestions.map((suggestion) => {
      const verified = new Set(filterToKnownUrls(suggestion.links.map((link) => link.url), sourceUrls));
      return {
        name: suggestion.name,
        categoryId: categoryIds.has(suggestion.category_id) ? suggestion.category_id : null,
        why: suggestion.why,
        priceRange: suggestion.price_range,
        pairsWith: resolveItems(suggestion.pairs_with_item_ids, closet.photosById),
        links: suggestion.links.filter((link) => verified.has(link.url)).slice(0, MAX_LINKS),
        searchUrl: `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(suggestion.name)}`,
      };
    });

    return { suggestions, trends, weather, skippedItems: closet.skipped };
  }
}
