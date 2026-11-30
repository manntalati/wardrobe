import { useEffect, useState } from 'react';
import type { ApiClient, Weather } from '../api/client';
import { errorMessage, isAbort, type AsyncState } from '../async-state';
import type { SavedLocation, TemperatureUnit } from '../preferences';

interface Props {
  client: ApiClient;
  location: SavedLocation;
  unit: TemperatureUnit;
  onUnitChange: (unit: TemperatureUnit) => void;
}

export function WeatherCard({ client, location, unit, onUnitChange }: Props) {
  const key = `${location.latitude},${location.longitude}`;
  const [weather, setWeather] = useState<{ key: string; state: AsyncState<Weather> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const state: AsyncState<Weather> = weather?.key === key ? weather.state : { status: 'loading' };

  useEffect(() => {
    const controller = new AbortController();
    client
      .getWeather({ latitude: location.latitude, longitude: location.longitude }, controller.signal)
      .then((data) => setWeather({ key, state: { status: 'ready', data } }))
      .catch((err: unknown) => {
        if (!isAbort(err)) setWeather({ key, state: { status: 'error', error: errorMessage(err) } });
      });
    return () => controller.abort();
  }, [client, key, location.latitude, location.longitude, attempt]);

  if (state.status === 'loading') {
    return <section className="weather-card weather-card--loading" aria-label="Loading weather" aria-busy="true" />;
  }

  if (state.status === 'error') {
    return (
      <section className="weather-card" aria-label="Weather">
        <p className="muted">Couldn’t load the weather. {state.error}</p>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => {
            setWeather(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </section>
    );
  }

  return <WeatherSummary weather={state.data} unit={unit} onUnitChange={onUnitChange} />;
}

export function WeatherSummary({
  weather,
  unit,
  onUnitChange,
}: {
  weather: Weather;
  unit: TemperatureUnit;
  onUnitChange: (unit: TemperatureUnit) => void;
}) {
  const { current, today } = weather;
  const deg = (c: number, f: number) => `${unit === 'f' ? f : c}°`;
  const wind = unit === 'f' ? `${current.wind_mph} mph` : `${current.wind_kph} km/h`;

  return (
    <section className="weather-card" aria-label="Weather">
      <div className="weather-card__now">
        <span className="weather-card__icon" aria-hidden="true">
          {weatherEmoji(current.weather_code, current.is_day)}
        </span>
        <div>
          <p className="weather-card__temp">{deg(current.temperature_c, current.temperature_f)}</p>
          <p className="weather-card__conditions">{current.conditions}</p>
        </div>
        <div className="unit-toggle" role="group" aria-label="Temperature unit">
          {(['f', 'c'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={unit === value}
              onClick={() => onUnitChange(value)}
            >
              °{value.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <dl className="weather-card__details">
        <div>
          <dt>Feels like</dt>
          <dd>{deg(current.feels_like_c, current.feels_like_f)}</dd>
        </div>
        <div>
          <dt>High / low</dt>
          <dd>
            {deg(today.high_c, today.high_f)} / {deg(today.low_c, today.low_f)}
          </dd>
        </div>
        <div>
          <dt>Rain or snow</dt>
          <dd>{today.precipitation_chance_pct}%</dd>
        </div>
        <div>
          <dt>Wind</dt>
          <dd>{wind}</dd>
        </div>
      </dl>
    </section>
  );
}

function weatherEmoji(code: number, isDay: boolean): string {
  if (code === 0) return isDay ? '☀️' : '🌙';
  if (code <= 2) return isDay ? '🌤️' : '☁️';
  if (code === 3) return '☁️';
  if (code === 45 || code === 48) return '🌫️';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '❄️';
  if (code >= 95) return '⛈️';
  return '🌧️';
}
