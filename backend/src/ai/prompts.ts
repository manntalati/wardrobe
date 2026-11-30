import { celsiusToFahrenheit, type WeatherReport } from '../weather/open-meteo.js';
import type { TrendReport } from './schemas.js';
import type { ClosetItem, OutfitRequest, ShoppingRequest, TrendRequest } from './types.js';

export const TAGGING_SYSTEM_PROMPT = `You catalogue clothing for a personal wardrobe app.
Describe the single main item in the photo; if several are visible, describe the most prominent one.
Base everything on what you can see. When you can't be sure of the material, give your best guess.
If the photo doesn't show clothing, shoes or a wearable accessory, set is_clothing to false and fill the other fields as best you can.`;

export const OUTFIT_SYSTEM_PROMPT = `You are a personal stylist putting together outfits for today from the user's own closet.

- Use only items from the closet list, referenced by their exact id. Never invent items.
- Make each outfit complete and wearable: a top and a bottom, or a one-piece, plus footwear when the closet has any. Add outerwear when it will be cold, windy or wet, and accessories when they add something.
- Dress for the whole day: the outfit should work from the low to the high temperature, and handle rain or snow if it's likely.
- Fit the occasion.
- Make the outfits clearly different from one another, and choose combinations whose colours and styles work together.
- Where it fits naturally, draw on the current trends provided. Don't force a trend onto an outfit.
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
    section('Occasion', request.occasion),
    request.notes ? section('Notes from the user', request.notes) : null,
  ]
    .filter(Boolean)
    .join('\n\n');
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
