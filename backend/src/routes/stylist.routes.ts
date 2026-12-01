import express, { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { OCCASIONS, type Occasion, type OutfitService } from '../services/outfit.service.js';
import { BUDGETS, type Budget, type ShoppingService } from '../services/shopping.service.js';
import { serializeOutfitSuggestions, serializeShoppingSuggestions } from './serializers.js';
import { parseInput } from './validation.js';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null);

const OutfitRequest = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  occasion: z.enum(Object.keys(OCCASIONS) as [Occasion, ...Occasion[]]).default('everyday'),
  notes: optionalText(300),
  /** A trend name to build at least one outfit around. */
  trend: optionalText(120),
});

const ShoppingRequest = z
  .object({
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    budget: z.enum(Object.keys(BUDGETS) as [Budget, ...Budget[]]).default('any'),
    country: optionalText(60),
    notes: optionalText(300),
  })
  .refine((body) => (body.latitude === undefined) === (body.longitude === undefined), {
    message: 'send both latitude and longitude, or neither',
    path: ['latitude'],
  });

export function stylistRouter(deps: {
  outfitService: OutfitService;
  shoppingService: ShoppingService;
  /** Applied to these routes only: each request makes paid Claude API calls. */
  aiRateLimit: RequestHandler;
}) {
  const router = Router();
  router.use(express.json({ limit: '16kb' }));

  router.post('/outfits/suggestions', deps.aiRateLimit, async (req, res) => {
    const body = parseInput(OutfitRequest, req.body);
    res.json(serializeOutfitSuggestions(await deps.outfitService.suggest(body)));
  });

  router.post('/shopping/suggestions', deps.aiRateLimit, async (req, res) => {
    const body = parseInput(ShoppingRequest, req.body);
    const result = await deps.shoppingService.suggest({
      latitude: body.latitude ?? null,
      longitude: body.longitude ?? null,
      budget: body.budget,
      country: body.country,
      notes: body.notes,
    });
    res.json(serializeShoppingSuggestions(result));
  });

  return router;
}
