import { UpstreamError } from '../errors.js';

export interface WeatherReport {
  latitude: number;
  longitude: number;
  timezone: string;
  /** Local time at the location, ISO 8601 without offset, e.g. "2026-11-30T15:15". */
  localTime: string;
  current: {
    temperatureC: number;
    feelsLikeC: number;
    humidityPct: number;
    precipitationMm: number;
    windKph: number;
    weatherCode: number;
    conditions: string;
    isDay: boolean;
  };
  today: {
    highC: number;
    lowC: number;
    precipitationChancePct: number;
    uvIndexMax: number;
    weatherCode: number;
    conditions: string;
  };
}

export interface Place {
  name: string;
  region: string | null;
  country: string | null;
  countryCode: string | null;
  latitude: number;
  longitude: number;
}

type Fetch = typeof fetch;

// The free API allows non-commercial use with a daily quota per IP. With an API key
// (paid plan) requests go to the customer hosts instead.
const FREE_HOSTS = { forecast: 'api.open-meteo.com', geocoding: 'geocoding-api.open-meteo.com' };
const CUSTOMER_HOSTS = { forecast: 'customer-api.open-meteo.com', geocoding: 'customer-geocoding-api.open-meteo.com' };
const CACHE_TTL_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 10_000;

/**
 * Open-Meteo forecasts and place search. No API key; free for non-commercial use.
 * Forecasts are cached for 10 minutes per ~1 km grid cell.
 */
export interface OpenMeteoOptions {
  apiKey?: string;
  fetch?: Fetch;
  now?: () => number;
}

export class OpenMeteoClient {
  private readonly cache = new Map<string, { expires: number; report: WeatherReport }>();
  private readonly fetchFn: Fetch;
  private readonly now: () => number;
  private readonly apiKey: string | undefined;
  private readonly hosts: typeof FREE_HOSTS;

  constructor(options: OpenMeteoOptions = {}) {
    this.fetchFn = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
    this.apiKey = options.apiKey;
    this.hosts = options.apiKey ? CUSTOMER_HOSTS : FREE_HOSTS;
  }

  async getWeather(latitude: number, longitude: number): Promise<WeatherReport> {
    const cacheKey = `${latitude.toFixed(2)},${longitude.toFixed(2)}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expires > this.now()) return cached.report;

    const url = new URL(`https://${this.hosts.forecast}/v1/forecast`);
    url.search = new URLSearchParams({
      latitude: latitude.toFixed(4),
      longitude: longitude.toFixed(4),
      current:
        'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,is_day',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max',
      timezone: 'auto',
      forecast_days: '1',
    }).toString();

    const body = (await this.getJson(url)) as ForecastResponse;
    const report = toWeatherReport(body);
    this.cache.set(cacheKey, { expires: this.now() + CACHE_TTL_MS, report });
    return report;
  }

  async searchPlaces(query: string): Promise<Place[]> {
    const url = new URL(`https://${this.hosts.geocoding}/v1/search`);
    url.search = new URLSearchParams({ name: query, count: '5', language: 'en', format: 'json' }).toString();
    const body = (await this.getJson(url)) as GeocodingResponse;
    return (body.results ?? []).map((result) => ({
      name: result.name,
      region: result.admin1 ?? null,
      country: result.country ?? null,
      countryCode: result.country_code ?? null,
      latitude: result.latitude,
      longitude: result.longitude,
    }));
  }

  private async getJson(url: URL): Promise<unknown> {
    if (this.apiKey) url.searchParams.set('apikey', this.apiKey);
    let res: Response;
    try {
      res = await this.fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw new UpstreamError('weather_unavailable', `Weather service unreachable: ${(err as Error).message}`);
    }
    if (res.status === 429) {
      throw new UpstreamError('weather_unavailable', 'The weather service is over its request limit. Try again later.');
    }
    if (!res.ok) {
      throw new UpstreamError('weather_unavailable', `Weather service returned ${res.status}`);
    }
    return res.json();
  }
}

interface ForecastResponse {
  latitude: number;
  longitude: number;
  timezone: string;
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    precipitation: number;
    weather_code: number;
    wind_speed_10m: number;
    is_day: number;
  };
  daily: {
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: (number | null)[];
    uv_index_max: (number | null)[];
  };
}

interface GeocodingResponse {
  results?: {
    name: string;
    latitude: number;
    longitude: number;
    country?: string;
    country_code?: string;
    admin1?: string;
  }[];
}

function toWeatherReport(body: ForecastResponse): WeatherReport {
  const { current, daily } = body;
  if (!current || !daily) {
    throw new UpstreamError('weather_unavailable', 'Weather service returned an unexpected response');
  }
  const todayCode = daily.weather_code[0] ?? current.weather_code;
  return {
    latitude: body.latitude,
    longitude: body.longitude,
    timezone: body.timezone,
    localTime: current.time,
    current: {
      temperatureC: current.temperature_2m,
      feelsLikeC: current.apparent_temperature,
      humidityPct: current.relative_humidity_2m,
      precipitationMm: current.precipitation,
      windKph: current.wind_speed_10m,
      weatherCode: current.weather_code,
      conditions: describeWeatherCode(current.weather_code),
      isDay: current.is_day === 1,
    },
    today: {
      highC: daily.temperature_2m_max[0] ?? current.temperature_2m,
      lowC: daily.temperature_2m_min[0] ?? current.temperature_2m,
      precipitationChancePct: daily.precipitation_probability_max[0] ?? 0,
      uvIndexMax: daily.uv_index_max[0] ?? 0,
      weatherCode: todayCode,
      conditions: describeWeatherCode(todayCode),
    },
  };
}

/** WMO weather interpretation codes, as used by Open-Meteo. */
const WEATHER_CODES: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Freezing fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Light freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light showers',
  81: 'Showers',
  82: 'Violent showers',
  85: 'Light snow showers',
  86: 'Snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Thunderstorm with heavy hail',
};

export function describeWeatherCode(code: number): string {
  return WEATHER_CODES[code] ?? 'Unknown';
}

export function celsiusToFahrenheit(celsius: number): number {
  return Math.round((celsius * 9) / 5 + 32);
}
