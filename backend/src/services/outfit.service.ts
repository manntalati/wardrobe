import type { AiClient } from '../ai/types.js';
import type { Photo, StoredTrendReport } from '../domain.js';
import type { PhotoRepository } from '../repositories/types.js';
import type { WeatherProvider } from '../weather/types.js';
import type { WeatherReport } from '../weather/open-meteo.js';
import { assertAiEnabled, loadTaggedCloset, resolveItems } from './closet.js';
import type { TaggingService } from './tagging.service.js';
import type { TrendService } from './trend.service.js';

export const OCCASIONS = {
  everyday: 'Everyday: errands, hanging out, a normal day',
  work: 'Work in an office',
  date_night: 'A date or evening out',
  workout: 'Working out or an active day',
  formal_event: 'A formal event such as a wedding or gala',
  outdoors: 'Spending most of the day outdoors',
  travel: 'Travelling: comfortable, layerable',
} as const;
export type Occasion = keyof typeof OCCASIONS;

export interface OutfitSuggestion {
  title: string;
  items: Photo[];
  whyItWorks: string;
  trendConnection: string;
  stylingTip: string;
}

export interface OutfitSuggestions {
  weather: WeatherReport;
  trends: StoredTrendReport | null;
  outfits: OutfitSuggestion[];
  missingPieces: string[];
  skippedItems: number;
}

export class OutfitService {
  constructor(
    private readonly deps: {
      photos: PhotoRepository;
      tagging: TaggingService;
      trends: TrendService | null;
      weather: WeatherProvider;
      ai: AiClient | null;
    },
  ) {}

  async suggest(input: {
    latitude: number;
    longitude: number;
    occasion: Occasion;
    notes: string | null;
  }): Promise<OutfitSuggestions> {
    assertAiEnabled(this.deps.tagging);
    const ai = this.deps.ai!;

    const [weather, closet, trends] = await Promise.all([
      this.deps.weather.getWeather(input.latitude, input.longitude),
      loadTaggedCloset(this.deps.photos, this.deps.tagging, { minItems: 2 }),
      this.deps.trends?.currentOrNull(input.latitude) ?? null,
    ]);

    const plan = await ai.suggestOutfits({
      items: closet.items,
      weather,
      occasion: OCCASIONS[input.occasion],
      notes: input.notes,
      trends: trends?.report ?? null,
    });

    const outfits = plan.outfits
      .map((outfit) => ({
        title: outfit.title,
        items: resolveItems(outfit.item_ids, closet.photosById),
        whyItWorks: outfit.why_it_works,
        trendConnection: outfit.trend_connection,
        stylingTip: outfit.styling_tip,
      }))
      .filter((outfit) => outfit.items.length > 0);

    return { weather, trends, outfits, missingPieces: plan.missing_pieces, skippedItems: closet.skipped };
  }
}
