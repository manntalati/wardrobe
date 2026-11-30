import type { LayerPlan } from '../stylist/layering.js';
import { celsiusToFahrenheit, type WeatherReport } from '../weather/open-meteo.js';
import type { TrendReport } from './schemas.js';
import type { ClosetItem, OutfitRequest, ShoppingRequest, TrendRequest } from './types.js';

export const TAGGING_SYSTEM_PROMPT = `You catalogue clothing for a personal wardrobe app.
Describe the single main item in the photo; if several are visible, describe the most prominent one.
Base everything on what you can see. When you can't be sure of the material, give your best guess.
If the photo doesn't show clothing, shoes or a wearable accessory, set is_clothing to false and fill the other fields as best you can.
Set layer, bulk and hooded carefully, because the app uses them to layer pieces: a t-shirt is a thin base layer, a hoodie a medium or bulky hooded mid layer, a denim jacket a medium outer layer.`;

export const DETECTION_SYSTEM_PROMPT = `You catalogue clothing for a personal wardrobe app. The photos are often taken with camera glasses, so the framing varies: clothes laid on a bed or floor, hanging in a closet, held up, or worn in a mirror.
Find every distinct wearable item that is clearly visible: garments, shoes, bags, hats, belts, scarves and jewellery. Give a pair of shoes one box around both.
Skip items that are mostly hidden, cut off by the edge of the photo, or too small to see well, and skip anything that isn't wearable.
For each item, give a tight box around the whole item as fractions of the image (0 is the left or top edge, 1 the right or bottom edge), and describe it.
Set layer, bulk and hooded carefully, because the app uses them to layer pieces: a t-shirt is a thin base layer, a hoodie a medium or bulky hooded mid layer, a denim jacket a medium outer layer.
If nothing wearable is visible, return an empty list.`;

export const OUTFIT_SYSTEM_PROMPT = `You are a personal stylist putting together outfits for today from the user's own closet.

- Use only items from the closet list, referenced by their exact id. Never invent items.
- Build each outfit in layers and give every piece a slot: base (worn against the body), mid (over the base), outer (the outermost layer), one_piece, bottom, footwear or accessory.
- Respect each item's own layer: a base item can be the base, or a mid layer worn open over another top; a mid item can be the mid or, on a milder day, the outer layer; an outer item is always outer. At most one item per slot, apart from accessories.
- Follow today's layer plan for how many layers to wear on top. Layer so it works: don't put a bulky piece under a thin, fitted one, and when two hooded pieces are layered, say which hood goes out.
- Make each outfit complete: a top and a bottom, or a one-piece, plus footwear when the closet has any. Add accessories when they add something, especially the ones the layer plan suggests.
- Dress for the whole day: the outfit should work from the low to the high temperature, and handle rain or snow if it's likely.
- Fit the occasion.
- Make the outfits clearly different from one another, and choose combinations whose colours and styles work together.
- Where it fits naturally, draw on the current trends provided. Don't force a trend onto an outfit. If the user asks for a trend focus, build at least one outfit around that trend.
- In trend_matches, list for each current trend the closet items that already fit it.
- If the closet can't complete an outfit for this weather (for example, no warm coat in freezing weather), build the closest outfit you can and list what's missing in missing_pieces.

Suggest three outfits, or fewer if the closet can't support three distinct ones.`;

export const TREND_SYSTEM_PROMPT = `You research fashion trends for a wardrobe app.
Use web search to find what is trending in everyday fashion for the season you're given: what fashion editors, major retailers and street-style coverage are highlighting now. Prefer sources from the last few months.
Focus on trends people can wear with everyday clothes, not only runway looks.
When you have enough, call submit_trend_report once with five to seven trends. In source_urls, use only URLs that appeared in your search results.`;

export const SHOPPING_SYSTEM_PROMPT = `You are a personal shopper helping someone get more out of the closet they already have.
Recommend four to six pieces that would add the most to this closet, such as:
- filling a gap (for example, nothing waterproof for a rainy climate, or no shoes that suit the dressier items),
- unlocking many new outfits with things they already own,
- bringing in a current trend that suits their existing style.
Don't recommend something they already own in a similar form. Respect the budget if one is given.

Use web search to find real products currently for sale from established retailers. For each suggestion, give up to three links, using only URLs that appeared in your search results; never build or guess a URL. Prefer product pages; a retailer's category page is fine when no single product fits.
When you're done, call submit_shopping_suggestions once.`;

export function trendUserPrompt(request: TrendRequest): string {
  return `Season: ${request.seasonLabel} (${request.hemisphere} hemisphere).\nToday's date: ${request.today}.`;
}

export function outfitUserPrompt(request: OutfitRequest): string {
  return [
    section('Closet', closetLines(request.items)),
    section('Current trends', request.trends ? trendLines(request.trends) : 'No trend report available.'),
    section('Weather today', weatherLines(request.weather)),
    section('Layer plan for today', layerPlanLines(request.layerPlan)),
    section('Occasion', request.occasion),
    request.focusTrend ? section('Trend focus', `Build at least one outfit around "${request.focusTrend}".`) : null,
    request.notes ? section('Notes from the user', request.notes) : null,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function layerPlanLines(plan: LayerPlan): string {
  const t = (c: number) => `${Math.round(c)}°C / ${celsiusToFahrenheit(c)}°F`;
  const layers =
    plan.layerCount === 1
      ? '1 layer on top (base)'
      : plan.layerCount === 2
        ? `2 layers on top (base plus a ${plan.wet ? 'water-resistant outer layer' : 'mid or light outer layer'})`
        : '3 layers on top (base, mid and outer)';
  return [
    `Wear ${layers}. Coldest it will feel today: ${t(plan.coldestC)}; warmest: ${t(plan.warmestC)}.`,
    plan.carryLayer ? 'Bring a light layer that can come off if it cools down.' : null,
    plan.wet ? 'Rain or snow is likely: the outermost layer should be water-resistant.' : null,
    plan.accessories.length ? `Suggested accessories if the closet has them: ${plan.accessories.join(', ')}.` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export function shoppingUserPrompt(request: ShoppingRequest): string {
  return [
    section('Closet', closetLines(request.items)),
    section('Category ids', request.categories.map((c) => `${c.id} (${c.name})`).join(', ')),
    section('Current trends', request.trends ? trendLines(request.trends) : 'No trend report available.'),
    section('Season', request.seasonLabel),
    request.weather ? section('Weather today', weatherLines(request.weather)) : null,
    section('Budget per piece', request.budget ?? 'No budget given'),
    request.country ? section('Shopper is in', `${request.country}; prefer retailers that ship there.`) : null,
    request.notes ? section('Notes from the user', request.notes) : null,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function section(title: string, body: string): string {
  return `## ${title}\n${body}`;
}

function closetLines(items: ClosetItem[]): string {
  if (items.length === 0) return 'The closet is empty.';
  return items
    .map(({ id, categoryId, attributes: a }) =>
      [
        `- id=${id}`,
        `category=${categoryId}`,
        `"${a.description}"`,
        `type=${a.item_type}`,
        `role=${a.role}`,
        a.layer && a.layer !== 'none' ? `layer=${a.layer}` : null,
        a.bulk ? `bulk=${a.bulk}` : null,
        a.hooded ? 'hooded' : null,
        `colors=${a.colors.join('/')}`,
        `pattern=${a.pattern}`,
        `material=${a.material}`,
        `warmth=${a.warmth}`,
        `formality=${a.formality}`,
        a.water_resistant ? 'water-resistant' : null,
        `seasons=${a.seasons.join('/')}`,
        `style=${a.style_tags.join('/')}`,
      ]
        .filter(Boolean)
        .join(' | '),
    )
    .join('\n');
}

function trendLines(trends: TrendReport): string {
  return [
    `${trends.season_label}: ${trends.summary}`,
    ...trends.trends.map((t) => `- ${t.name}: ${t.description} How to wear: ${t.how_to_wear}`),
  ].join('\n');
}

function weatherLines(weather: WeatherReport): string {
  const t = (c: number) => `${Math.round(c)}°C / ${celsiusToFahrenheit(c)}°F`;
  return [
    `Now (${weather.localTime} local): ${weather.current.conditions}, ${t(weather.current.temperatureC)}, feels like ${t(weather.current.feelsLikeC)}, wind ${Math.round(weather.current.windKph)} km/h, humidity ${weather.current.humidityPct}%.`,
    `Today: ${weather.today.conditions}, high ${t(weather.today.highC)}, low ${t(weather.today.lowC)}, ${weather.today.precipitationChancePct}% chance of precipitation, max UV index ${weather.today.uvIndexMax}.`,
  ].join('\n');
}
