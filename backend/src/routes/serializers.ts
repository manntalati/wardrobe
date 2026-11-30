import type { CategorySummary, Photo, StoredTrendReport } from '../domain.js';
import type { OutfitSuggestions } from '../services/outfit.service.js';
import type { ShoppingSuggestions } from '../services/shopping.service.js';
import { celsiusToFahrenheit, type Place, type WeatherReport } from '../weather/open-meteo.js';

export function serializeCategory(category: CategorySummary) {
  return { id: category.id, name: category.name, photo_count: category.photoCount };
}

/** Photo as listed under a category (the category is implied by the response). */
export function serializePhotoSummary(photo: Photo) {
  return {
    id: photo.id,
    url: photo.url,
    uploaded_at: photo.uploadedAt.toISOString(),
    description: photo.description,
  };
}

export function serializePhoto(photo: Photo) {
  return {
    id: photo.id,
    category_id: photo.categoryId,
    url: photo.url,
    uploaded_at: photo.uploadedAt.toISOString(),
    description: photo.description,
  };
}

/** A closet item as shown inside an outfit or shopping suggestion. */
function serializeItem(photo: Photo) {
  return { id: photo.id, category_id: photo.categoryId, url: photo.url, description: photo.description };
}

const kphToMph = (kph: number) => Math.round(kph * 0.621371);

export function serializeWeather(weather: WeatherReport) {
  const { current, today } = weather;
  return {
    timezone: weather.timezone,
    local_time: weather.localTime,
    current: {
      conditions: current.conditions,
      weather_code: current.weatherCode,
      is_day: current.isDay,
      temperature_c: Math.round(current.temperatureC),
      temperature_f: celsiusToFahrenheit(current.temperatureC),
      feels_like_c: Math.round(current.feelsLikeC),
      feels_like_f: celsiusToFahrenheit(current.feelsLikeC),
      humidity_pct: current.humidityPct,
      wind_kph: Math.round(current.windKph),
      wind_mph: kphToMph(current.windKph),
    },
    today: {
      conditions: today.conditions,
      weather_code: today.weatherCode,
      high_c: Math.round(today.highC),
      high_f: celsiusToFahrenheit(today.highC),
      low_c: Math.round(today.lowC),
      low_f: celsiusToFahrenheit(today.lowC),
      precipitation_chance_pct: today.precipitationChancePct,
      uv_index_max: today.uvIndexMax,
    },
  };
}

export function serializePlace(place: Place) {
  return {
    name: place.name,
    region: place.region,
    country: place.country,
    country_code: place.countryCode,
    latitude: place.latitude,
    longitude: place.longitude,
  };
}

export function serializeTrends(stored: StoredTrendReport | null) {
  if (!stored) return null;
  const { report } = stored;
  return {
    season: report.season_label,
    summary: report.summary,
    researched_at: stored.createdAt.toISOString(),
    trends: report.trends.map((trend) => ({
      name: trend.name,
      description: trend.description,
      how_to_wear: trend.how_to_wear,
      key_pieces: trend.key_pieces,
      source_urls: trend.source_urls,
    })),
  };
}

export function serializeOutfitSuggestions(result: OutfitSuggestions) {
  return {
    weather: serializeWeather(result.weather),
    trends: serializeTrends(result.trends),
    outfits: result.outfits.map((outfit) => ({
      title: outfit.title,
      items: outfit.items.map(serializeItem),
      why_it_works: outfit.whyItWorks,
      trend_connection: outfit.trendConnection,
      styling_tip: outfit.stylingTip,
    })),
    missing_pieces: result.missingPieces,
    skipped_items: result.skippedItems,
  };
}

export function serializeShoppingSuggestions(result: ShoppingSuggestions) {
  return {
    suggestions: result.suggestions.map((suggestion) => ({
      name: suggestion.name,
      category_id: suggestion.categoryId,
      why: suggestion.why,
      price_range: suggestion.priceRange,
      pairs_with: suggestion.pairsWith.map(serializeItem),
      links: suggestion.links,
      search_url: suggestion.searchUrl,
    })),
    trends: serializeTrends(result.trends),
    weather: result.weather ? serializeWeather(result.weather) : null,
    skipped_items: result.skippedItems,
  };
}
