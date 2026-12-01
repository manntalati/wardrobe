import type { LayerPlan } from '../stylist/layering.js';
import type { WeatherReport } from '../weather/open-meteo.js';
import type { ClothingAttributes, DetectedItems, OutfitPlan, ShoppingPlan, TrendReport } from './schemas.js';

/** A tagged closet item as Claude sees it. */
export interface ClosetItem {
  id: string;
  categoryId: string;
  attributes: ClothingAttributes;
}

export interface TrendRequest {
  seasonLabel: string;
  hemisphere: 'northern' | 'southern';
  today: string;
}

export interface OutfitRequest {
  items: ClosetItem[];
  weather: WeatherReport;
  layerPlan: LayerPlan;
  occasion: string;
  notes: string | null;
  trends: TrendReport | null;
  /** A trend the user wants at least one outfit built around. */
  focusTrend: string | null;
}

export interface ShoppingRequest {
  items: ClosetItem[];
  categories: { id: string; name: string }[];
  trends: TrendReport | null;
  weather: WeatherReport | null;
  seasonLabel: string;
  budget: string | null;
  country: string | null;
  notes: string | null;
}

/** Everything the app asks of Claude. Swapped for a fake in tests. */
export interface AiClient {
  describeClothing(image: { data: Buffer; mediaType: 'image/jpeg' }): Promise<ClothingAttributes>;
  /** Finds every wearable item in a photo, with a box around each. */
  detectItems(image: { data: Buffer; mediaType: 'image/jpeg' }): Promise<DetectedItems>;
  suggestOutfits(request: OutfitRequest): Promise<OutfitPlan>;
  researchTrends(request: TrendRequest): Promise<{ report: TrendReport; sourceUrls: string[] }>;
  findPieces(request: ShoppingRequest): Promise<{ plan: ShoppingPlan; sourceUrls: string[] }>;
}

export class AiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'AiError';
  }
}
