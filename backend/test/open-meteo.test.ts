import { describe, expect, it, vi } from 'vitest';
import { OpenMeteoClient } from '../src/weather/open-meteo.js';

/** Trimmed real response from api.open-meteo.com for Chicago. */
const FORECAST = {
  latitude: 41.879498,
  longitude: -87.64974,
  timezone: 'America/Chicago',
  current: {
    time: '2026-11-30T15:15',
    temperature_2m: 3.4,
    apparent_temperature: -0.3,
    relative_humidity_2m: 72,
    precipitation: 0,
    weather_code: 3,
    wind_speed_10m: 9.2,
    is_day: 1,
  },
  daily: {
    time: ['2026-11-30'],
    weather_code: [61],
    temperature_2m_max: [4.1],
    temperature_2m_min: [-0.7],
    precipitation_probability_max: [40],
    uv_index_max: [2.5],
  },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('OpenMeteoClient', () => {
  it('requests the forecast and maps it to a weather report', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json(FORECAST));
    const client = new OpenMeteoClient({ fetch: fetchFn });

    const report = await client.getWeather(41.8781, -87.6298);

    const url = new URL(fetchFn.mock.calls[0]?.[0]);
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(url.searchParams.get('latitude')).toBe('41.8781');
    expect(url.searchParams.get('timezone')).toBe('auto');
    expect(report).toEqual({
      latitude: 41.879498,
      longitude: -87.64974,
      timezone: 'America/Chicago',
      localTime: '2026-11-30T15:15',
      current: {
        temperatureC: 3.4,
        feelsLikeC: -0.3,
        humidityPct: 72,
        precipitationMm: 0,
        windKph: 9.2,
        weatherCode: 3,
        conditions: 'Overcast',
        isDay: true,
      },
      today: {
        highC: 4.1,
        lowC: -0.7,
        precipitationChancePct: 40,
        uvIndexMax: 2.5,
        weatherCode: 61,
        conditions: 'Light rain',
      },
    });
  });

  it('caches forecasts for nearby points for ten minutes', async () => {
    const fetchFn = vi.fn().mockImplementation(async () => json(FORECAST));
    let now = 0;
    const client = new OpenMeteoClient({ fetch: fetchFn, now: () => now });

    await client.getWeather(41.8781, -87.6298);
    await client.getWeather(41.8799, -87.6301); // same 0.01° cell
    now += 11 * 60 * 1000;
    await client.getWeather(41.8781, -87.6298);

    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('turns failures into a weather_unavailable error', async () => {
    const down = new OpenMeteoClient({ fetch: vi.fn().mockResolvedValue(json({ reason: 'oops' }, 500)) });
    const unreachable = new OpenMeteoClient({ fetch: vi.fn().mockRejectedValue(new TypeError('fetch failed')) });

    await expect(down.getWeather(0, 0)).rejects.toMatchObject({ status: 502, code: 'weather_unavailable' });
    await expect(unreachable.getWeather(0, 0)).rejects.toMatchObject({ status: 502, code: 'weather_unavailable' });
  });

  it('uses the customer hosts and key when an API key is set', async () => {
    const fetchFn = vi.fn().mockImplementation(async () => json(FORECAST));
    const client = new OpenMeteoClient({ fetch: fetchFn, apiKey: 'k123' });

    await client.getWeather(1, 2);
    await client.searchPlaces('Paris').catch(() => {});

    const forecast = new URL(fetchFn.mock.calls[0]?.[0]);
    expect(forecast.host).toBe('customer-api.open-meteo.com');
    expect(forecast.searchParams.get('apikey')).toBe('k123');
    expect(new URL(fetchFn.mock.calls[1]?.[0]).host).toBe('customer-geocoding-api.open-meteo.com');
  });

  it('explains when the daily quota is used up', async () => {
    const client = new OpenMeteoClient({
      fetch: vi.fn().mockResolvedValue(json({ error: true, reason: 'Daily API request limit exceeded.' }, 429)),
    });

    await expect(client.getWeather(0, 0)).rejects.toMatchObject({
      status: 502,
      message: 'The weather service is over its request limit. Try again later.',
    });
  });

  it('searches places', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      json({
        results: [
          { name: 'Champaign', latitude: 40.11642, longitude: -88.24338, country: 'United States', country_code: 'US', admin1: 'Illinois' },
        ],
      }),
    );
    const client = new OpenMeteoClient({ fetch: fetchFn });

    expect(await client.searchPlaces('Champaign')).toEqual([
      { name: 'Champaign', region: 'Illinois', country: 'United States', countryCode: 'US', latitude: 40.11642, longitude: -88.24338 },
    ]);
    expect(new URL(fetchFn.mock.calls[0]?.[0]).searchParams.get('name')).toBe('Champaign');
  });

  it('returns no places when nothing matches', async () => {
    const client = new OpenMeteoClient({ fetch: vi.fn().mockResolvedValue(json({ generationtime_ms: 0.1 })) });
    expect(await client.searchPlaces('zzzz')).toEqual([]);
  });
});
