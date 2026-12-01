import { pino } from 'pino';
import { createApp } from '../../src/app.js';
import type { Category } from '../../src/domain.js';
import { CaptureService } from '../../src/services/capture.service.js';
import { CategoryService } from '../../src/services/category.service.js';
import { OutfitService } from '../../src/services/outfit.service.js';
import { PhotoService } from '../../src/services/photo.service.js';
import { ShoppingService } from '../../src/services/shopping.service.js';
import { TaggingService } from '../../src/services/tagging.service.js';
import { TrendService } from '../../src/services/trend.service.js';
import {
  FakeAiClient,
  FakeWeather,
  InMemoryCaptureRepository,
  InMemoryCategoryRepository,
  InMemoryFileStorage,
  InMemoryPhotoRepository,
  InMemoryTrendReportRepository,
} from './fakes.js';

export const SEED_CATEGORIES: Category[] = [
  { id: 'tops', name: 'Tops', createdAt: new Date('2026-01-01T00:00:00Z') },
  { id: 'bottoms', name: 'Bottoms', createdAt: new Date('2026-01-01T00:00:00Z') },
  { id: 'shoes', name: 'Shoes', createdAt: new Date('2026-01-01T00:00:00Z') },
];
// Deliberately no "outerwear" category, to cover auto-categorisation that finds no match.

export interface TestAppOptions {
  maxUploadBytes?: number;
  now?: () => Date;
  /** Pass null to run with AI features off, as when ANTHROPIC_API_KEY is unset. */
  ai?: FakeAiClient | null;
  aiRequestsPerHour?: number;
  /** Image bytes returned when tagging needs to fetch a stored photo. */
  fetchImage?: (url: string) => Promise<Buffer>;
}

export function buildTestApp(options: TestAppOptions = {}) {
  const logger = pino({ level: 'silent' });
  const photos = new InMemoryPhotoRepository();
  const categories = new InMemoryCategoryRepository(SEED_CATEGORIES, photos);
  const storage = new InMemoryFileStorage();
  const trendReports = new InMemoryTrendReportRepository();
  const captures = new InMemoryCaptureRepository();
  const weather = new FakeWeather();
  const ai = options.ai === undefined ? new FakeAiClient() : options.ai;
  const fixedNow = () => new Date('2026-11-30T18:32:00Z');
  const now = options.now ?? fixedNow;
  const backgroundTagging: Promise<void>[] = [];
  let nextId = 123;

  const tagging = new TaggingService({
    photos,
    ai,
    logger,
    now: fixedNow,
    fetchImage: options.fetchImage ?? (() => Promise.reject(new Error('no image in test'))),
  });
  const trends = ai ? new TrendService({ reports: trendReports, ai, logger, now: fixedNow }) : null;

  const app = createApp({
    categoryService: new CategoryService(categories),
    photoService: new PhotoService({
      categories,
      photos,
      storage,
      logger,
      now,
      generateId: () => `photo_${nextId++}`,
      onPhotoCreated: (photo, image) => {
        backgroundTagging.push(tagging.tagInBackground(photo, image));
      },
      describeImage: ai ? (image) => tagging.describe(image) : null,
    }),
    captureService: new CaptureService({
      captures,
      photos,
      categories,
      storage,
      ai,
      logger,
      now,
      generatePhotoId: () => `photo_${nextId++}`,
      generateCaptureId: () => 'capture_1',
    }),
    outfitService: new OutfitService({ photos, tagging, trends, weather, ai }),
    shoppingService: new ShoppingService({ photos, categories, tagging, trends, weather, ai, now: fixedNow }),
    weather,
    logger,
    corsOrigins: ['http://localhost:5173'],
    maxUploadBytes: options.maxUploadBytes ?? 1024 * 1024,
    aiRequestsPerHour: options.aiRequestsPerHour ?? 1000,
    healthCheck: async () => {},
  });

  return {
    app,
    photos,
    storage,
    ai,
    weather,
    trendReports,
    captures,
    /** Waits for tagging started by uploads. */
    settle: () => Promise.all(backgroundTagging),
  };
}
