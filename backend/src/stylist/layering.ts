import type { ClothingAttributes } from '../ai/schemas.js';
import { SLOTS, WARMTH } from '../ai/schemas.js';
import type { WeatherReport } from '../weather/open-meteo.js';

export type Slot = (typeof SLOTS)[number];
export type LayerSlot = 'base' | 'mid' | 'outer';

/** Inner to outer. */
const LAYER_ORDER: LayerSlot[] = ['base', 'mid', 'outer'];
const MAX_ACCESSORIES = 4;
const BULK_RANK = { thin: 0, medium: 1, bulky: 2 } as const;
const WARMTH_POINTS: Record<(typeof WARMTH)[number], number> = {
  very_light: 0.5,
  light: 1,
  medium: 2,
  warm: 3,
  very_warm: 4,
};

export interface LayeredItem {
  id: string;
  attributes: ClothingAttributes;
}

export interface LayerPlan {
  /** How many layers on top the day calls for (1–3). */
  layerCount: 1 | 2 | 3;
  /** Layers to wear, inner to outer. With two layers the second can be a mid or an outer layer. */
  layers: LayerSlot[];
  /** Bring an extra light layer that can come off. */
  carryLayer: boolean;
  /** Coldest feels-like temperature expected today. */
  coldestC: number;
  warmestC: number;
  wet: boolean;
  /** Combined warmth the top layers should reach (see WARMTH_POINTS). */
  targetWarmth: number;
  accessories: string[];
}

/**
 * How many layers the day calls for, from the coldest point of the day
 * (the lower of today's low and the current feels-like temperature).
 */
export function planLayers(weather: WeatherReport): LayerPlan {
  const coldestC = Math.min(weather.today.lowC, weather.current.feelsLikeC);
  const warmestC = weather.today.highC;
  const wet = weather.today.precipitationChancePct >= 40 || isWetCode(weather.current.weatherCode);

  let plan: Pick<LayerPlan, 'layerCount' | 'targetWarmth' | 'carryLayer' | 'accessories'>;
  if (coldestC >= 22) plan = { layerCount: 1, targetWarmth: 1, carryLayer: false, accessories: [] };
  else if (coldestC >= 16) plan = { layerCount: 1, targetWarmth: 1.5, carryLayer: true, accessories: [] };
  else if (coldestC >= 9) plan = { layerCount: 2, targetWarmth: 3, carryLayer: false, accessories: [] };
  else if (coldestC >= 1) plan = { layerCount: 3, targetWarmth: 5, carryLayer: false, accessories: ['scarf'] };
  else if (coldestC >= -8) plan = { layerCount: 3, targetWarmth: 7, carryLayer: false, accessories: ['beanie', 'scarf', 'gloves'] };
  else plan = { layerCount: 3, targetWarmth: 8, carryLayer: false, accessories: ['beanie', 'scarf', 'gloves'] };

  // A wet day needs a shell on the outside even when it's mild.
  const layerCount = wet && plan.layerCount === 1 ? 2 : plan.layerCount;
  const layers: LayerSlot[] =
    layerCount === 1 ? ['base'] : layerCount === 2 ? ['base', wet ? 'outer' : 'mid'] : ['base', 'mid', 'outer'];

  return { ...plan, layerCount, layers, coldestC, warmestC, wet };
}

function isWetCode(code: number): boolean {
  return (code >= 51 && code <= 67) || (code >= 71 && code <= 86) || code >= 95;
}

/** The slots an item can be worn in. A shirt can go over a tee; an overshirt or hoodie can be the outer layer. */
export function slotsFor(attributes: ClothingAttributes): Slot[] {
  switch (attributes.role) {
    case 'top':
      if (attributes.layer === 'mid') return ['mid', 'outer'];
      if (attributes.layer === 'outer') return ['outer'];
      return ['base', 'mid'];
    case 'outerwear':
      return attributes.layer === 'mid' ? ['mid', 'outer'] : ['outer'];
    case 'bottom':
      return ['bottom'];
    case 'one_piece':
      return ['one_piece'];
    case 'footwear':
      return ['footwear'];
    case 'accessory':
      return ['accessory'];
  }
}

export interface AssembledOutfit<T extends LayeredItem> {
  /** Top layers, inner to outer. */
  layers: { slot: LayerSlot; item: T }[];
  onePiece: T | null;
  bottom: T | null;
  footwear: T | null;
  accessories: T[];
  warmth: { score: number; target: number; fit: 'too_cool' | 'right' | 'too_warm' };
  warnings: string[];
}

/**
 * Turns a proposed list of (item, slot) pieces into a wearable outfit: unknown or repeated
 * items are dropped, items are moved to a slot they can actually fill, each slot holds one
 * item (accessories excepted), and a dress replaces a separate bottom. Then checks it against
 * the day's layer plan.
 */
export function assembleOutfit<T extends LayeredItem>(
  pieces: { itemId: string; slot: Slot }[],
  itemsById: Map<string, T>,
  plan: LayerPlan,
  options: { closetHasFootwear: boolean },
): AssembledOutfit<T> {
  const filled = new Map<Exclude<Slot, 'accessory'>, T>();
  const accessories: T[] = [];
  const used = new Set<string>();

  for (const piece of pieces) {
    const item = itemsById.get(piece.itemId.trim());
    if (!item || used.has(item.id)) continue;
    const allowed = slotsFor(item.attributes);
    const preferred = allowed.includes(piece.slot) ? [piece.slot, ...allowed.filter((s) => s !== piece.slot)] : allowed;
    const slot = preferred.find((s) => (s === 'accessory' ? accessories.length < MAX_ACCESSORIES : !filled.has(s)));
    if (!slot) continue;
    if (slot === 'accessory') accessories.push(item);
    else filled.set(slot, item);
    used.add(item.id);
  }
  if (filled.has('one_piece')) filled.delete('bottom');

  const layers = LAYER_ORDER.flatMap((slot) => {
    const item = filled.get(slot);
    return item ? [{ slot, item }] : [];
  });
  const onePiece = filled.get('one_piece') ?? null;
  const bottom = filled.get('bottom') ?? null;
  const footwear = filled.get('footwear') ?? null;

  const score = [...layers.map((l) => l.item), ...(onePiece ? [onePiece] : [])].reduce(
    (sum, item) => sum + WARMTH_POINTS[item.attributes.warmth],
    0,
  );
  const fit = score < plan.targetWarmth - 1 ? 'too_cool' : score > plan.targetWarmth + 3 && plan.warmestC >= 18 ? 'too_warm' : 'right';

  const warnings: string[] = [];
  if (layers.length === 0 && !onePiece) warnings.push('No top in this outfit.');
  if (!bottom && !onePiece) warnings.push('No bottom in this outfit.');
  if (!footwear && options.closetHasFootwear) warnings.push('No shoes picked.');
  for (let i = 1; i < layers.length; i++) {
    const inner = layers[i - 1]!.item.attributes;
    const outer = layers[i]!.item.attributes;
    if (BULK_RANK[inner.bulk] > BULK_RANK[outer.bulk] && outer.bulk === 'thin') {
      warnings.push(`The ${inner.description} may be too bulky to fit under the ${outer.description}.`);
    }
  }
  const outermost = layers.at(-1);
  if (plan.wet && !(outermost?.slot === 'outer' && outermost.item.attributes.water_resistant)) {
    warnings.push(
      outermost?.slot === 'outer'
        ? `Rain or snow is likely and the ${outermost.item.attributes.description} isn’t water-resistant.`
        : 'Rain or snow is likely; add a water-resistant outer layer.',
    );
  }
  if (fit === 'too_cool') warnings.push('Probably not warm enough for the coldest part of the day.');
  if (fit === 'too_warm') warnings.push('May be too warm once the day heats up.');

  return {
    layers,
    onePiece,
    bottom,
    footwear,
    accessories,
    warmth: { score, target: plan.targetWarmth, fit },
    warnings,
  };
}
