import type { Place, WeatherReport } from './open-meteo.js';

export interface WeatherProvider {
  getWeather(latitude: number, longitude: number): Promise<WeatherReport>;
  searchPlaces(query: string): Promise<Place[]>;
}
