import { z } from 'zod';

/* Shapes Claude must return. They double as the app's types for this data. */

export const ROLES = ['top', 'bottom', 'one_piece', 'outerwear', 'footwear', 'accessory'] as const;
export const WARMTH = ['very_light', 'light', 'medium', 'warm', 'very_warm'] as const;
export const FORMALITY = ['athletic', 'casual', 'smart_casual', 'business', 'formal'] as const;
export const SEASONS = ['spring', 'summer', 'fall', 'winter'] as const;
/** Where a top sits in a layered outfit: worn against the body, over a base, or as the outermost layer. */
export const LAYERS = ['base', 'mid', 'outer', 'none'] as const;
export const BULK = ['thin', 'medium', 'bulky'] as const;
/** Positions in an assembled outfit. */
export const SLOTS = ['base', 'mid', 'outer', 'one_piece', 'bottom', 'footwear', 'accessory'] as const;

export const ClothingAttributesSchema = z.strictObject({
  is_clothing: z
    .boolean()
    .describe('False if the photo does not show a wearable clothing item, shoe or accessory.'),
  item_type: z.string().describe('Specific garment type, e.g. "crew-neck t-shirt", "chelsea boots".'),
  description: z
    .string()
    .describe('Short catalogue-style name with colour and key detail, e.g. "Rust cotton crew-neck tee".'),
  colors: z.array(z.string()).describe('Main colours, most prominent first.'),
  pattern: z.string().describe('"solid", "striped", "plaid", "floral", etc.'),
  material: z.string().describe('Best guess at the fabric, e.g. "cotton jersey", "wool", "denim", "leather".'),
  role: z.enum(ROLES).describe('Where it goes in an outfit.'),
  layer: z
    .enum(LAYERS)
    .describe(
      'For tops and outerwear: "base" is worn against the body (t-shirt, tank, shirt, blouse, turtleneck); ' +
        '"mid" goes over a base (sweater, hoodie, cardigan, fleece, vest, overshirt); ' +
        '"outer" is the outermost layer (jacket, coat, parka, blazer, trench). "none" for everything else.',
    ),
  bulk: z.enum(BULK).describe('How much room it takes up under another layer. A chunky knit or puffer is "bulky".'),
  hooded: z.boolean().describe('True if it has a hood.'),
  warmth: z.enum(WARMTH).describe('How warm it is to wear.'),
  formality: z.enum(FORMALITY),
  water_resistant: z.boolean(),
  seasons: z.array(z.enum(SEASONS)).describe('Seasons it suits.'),
  style_tags: z.array(z.string()).describe('A few style words, e.g. "minimal", "preppy", "streetwear".'),
});
export type ClothingAttributes = z.infer<typeof ClothingAttributesSchema>;

export const OutfitPlanSchema = z.strictObject({
  outfits: z.array(
    z.strictObject({
      title: z.string().describe('A short, evocative name for the outfit.'),
      pieces: z
        .array(
          z.strictObject({
            item_id: z.string().describe('A closet item id, exactly as given.'),
            slot: z.enum(SLOTS).describe('Where the item is worn in this outfit.'),
          }),
        )
        .describe('Every item in the outfit with its slot. At most one item per slot, except accessories.'),
      why_it_works: z.string().describe('One or two sentences tying the outfit to the weather and occasion.'),
      trend_connection: z
        .string()
        .describe('How it reflects a current trend, or an empty string if it does not.'),
      styling_tip: z.string().describe('One practical styling tip, e.g. how to tuck, roll or layer.'),
    }),
  ),
  missing_pieces: z
    .array(z.string())
    .describe('Pieces the closet lacks for this weather or occasion. Empty if nothing important is missing.'),
  trend_matches: z
    .array(
      z.strictObject({
        trend: z.string().describe('A trend name exactly as given in the trend report.'),
        item_ids: z.array(z.string()).describe('Closet items that already fit this trend.'),
      }),
    )
    .describe('For each current trend, the closet items that fit it. Leave out trends nothing fits.'),
});
export type OutfitPlan = z.infer<typeof OutfitPlanSchema>;

export const TrendReportSchema = z.strictObject({
  season_label: z.string().describe('e.g. "Winter 2026–27"'),
  summary: z.string().describe('Two or three sentences on the overall direction this season.'),
  trends: z.array(
    z.strictObject({
      name: z.string(),
      description: z.string().describe('What the trend is and why it matters now.'),
      how_to_wear: z.string().describe('How someone could wear it with everyday pieces.'),
      key_pieces: z.array(z.string()).describe('Garments that express the trend.'),
      source_urls: z.array(z.string()).describe('URLs from your search results that support this trend.'),
    }),
  ),
});
export type TrendReport = z.infer<typeof TrendReportSchema>;

export const ShoppingPlanSchema = z.strictObject({
  suggestions: z.array(
    z.strictObject({
      name: z.string().describe('The piece to look for, e.g. "Camel wool overcoat".'),
      category_id: z.string().describe('One of the closet category ids given to you.'),
      why: z.string().describe('How this piece elevates the closet: gaps it fills, outfits it unlocks, trends it brings in.'),
      pairs_with_item_ids: z.array(z.string()).describe('IDs of closet items it works with, exactly as given.'),
      price_range: z.string().describe('Typical price range, e.g. "$80–150".'),
      links: z.array(
        z.strictObject({
          title: z.string(),
          url: z.string().describe('A product or category page URL taken from your search results.'),
          retailer: z.string(),
          price: z.string().describe('Price as shown, or an empty string if unknown.'),
        }),
      ),
    }),
  ),
});
export type ShoppingPlan = z.infer<typeof ShoppingPlanSchema>;

/** A box around one item, as fractions (0 to 1) of the image's width and height. */
export const ItemBoxSchema = z.strictObject({
  left: z.number(),
  top: z.number(),
  right: z.number(),
  bottom: z.number(),
});
export type ItemBox = z.infer<typeof ItemBoxSchema>;

export const DetectedItemsSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      box: ItemBoxSchema.describe(
        'Tight box around the whole item, as fractions of the image: left/right of its width, top/bottom of its height.',
      ),
      attributes: ClothingAttributesSchema,
    }),
  ),
});
export type DetectedItems = z.infer<typeof DetectedItemsSchema>;
