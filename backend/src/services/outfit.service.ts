import type { AiClient } from '../ai/types.js';
import type { StoredTrendReport } from '../domain.js';
import type { PhotoRepository } from '../repositories/types.js';
import { assembleOutfit, planLayers, type AssembledOutfit, type LayerPlan } from '../stylist/layering.js';
import type { WeatherReport } from '../weather/open-meteo.js';
import type { WeatherProvider } from '../weather/types.js';
import { assertAiEnabled, loadTaggedCloset, resolveItems, type TaggedPhoto } from './closet.js';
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

export interface OutfitSuggestion extends AssembledOutfit<TaggedPhoto> {
  title: string;
  whyItWorks: string;
  trendConnection: string;
  stylingTip: string;
}

export interface OutfitSuggestions {
  weather: WeatherReport;
  layerPlan: LayerPlan;
  trends: StoredTrendReport | null;
  outfits: OutfitSuggestion[];
  missingPieces: string[];
  /** For each current trend, the closet items that already fit it. */
  trendMatches: { trend: string; items: TaggedPhoto[] }[];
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
    trend: string | null;
  }): Promise<OutfitSuggestions> {
    assertAiEnabled(this.deps.tagging);
    const ai = this.deps.ai!;

    const [weather, closet, trends] = await Promise.all([
      this.deps.weather.getWeather(input.latitude, input.longitude),
      loadTaggedCloset(this.deps.photos, this.deps.tagging, { minItems: 2 }),
      this.deps.trends?.currentOrNull(input.latitude) ?? null,
    ]);
    const layerPlan = planLayers(weather);

    const plan = await ai.suggestOutfits({
      items: closet.items,
      weather,
      layerPlan,
      occasion: OCCASIONS[input.occasion],
      notes: input.notes,
      trends: trends?.report ?? null,
      focusTrend: input.trend,
    });

    const closetHasFootwear = closet.items.some((item) => item.attributes.role === 'footwear');
    const outfits = plan.outfits
      .map((outfit) => ({
        title: outfit.title,
        ...assembleOutfit(
          outfit.pieces.map((piece) => ({ itemId: piece.item_id, slot: piece.slot })),
          closet.photosById,
          layerPlan,
          { closetHasFootwear },
        ),
        whyItWorks: outfit.why_it_works,
        trendConnection: outfit.trend_connection,
        stylingTip: outfit.styling_tip,
      }))
      .filter((outfit) => outfit.layers.length + (outfit.onePiece ? 1 : 0) + (outfit.bottom ? 1 : 0) > 0);

    const trendNames = new Set(trends?.report.trends.map((t) => t.name) ?? []);
    const trendMatches = plan.trend_matches
      .filter((match) => trendNames.has(match.trend))
      .map((match) => ({ trend: match.trend, items: resolveItems(match.item_ids, closet.photosById) }))
      .filter((match) => match.items.length > 0);

    return {
      weather,
      layerPlan,
      trends,
      outfits,
      missingPieces: plan.missing_pieces,
      trendMatches,
      skippedItems: closet.skipped,
    };
  }
}
