import { Router } from 'express';
import { z } from 'zod';
import type { WeatherProvider } from '../weather/types.js';
import { serializePlace, serializeWeather } from './serializers.js';
import { parseInput } from './validation.js';

const WeatherQuery = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
});

const PlaceQuery = z.object({ query: z.string().trim().min(2).max(100) });

export function weatherRouter(deps: { weather: WeatherProvider }) {
  const router = Router();

  router.get('/weather', async (req, res) => {
    const { latitude, longitude } = parseInput(WeatherQuery, req.query);
    res.json(serializeWeather(await deps.weather.getWeather(latitude, longitude)));
  });

  router.get('/locations', async (req, res) => {
    const { query } = parseInput(PlaceQuery, req.query);
    const places = await deps.weather.searchPlaces(query);
    res.json({ locations: places.map(serializePlace) });
  });

  return router;
}
