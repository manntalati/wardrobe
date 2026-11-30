import { pino } from 'pino';
import { createApp } from '../../src/app.js';
import type { Category } from '../../src/domain.js';
import { CategoryService } from '../../src/services/category.service.js';
import { PhotoService } from '../../src/services/photo.service.js';
import { InMemoryCategoryRepository, InMemoryFileStorage, InMemoryPhotoRepository } from './fakes.js';

export const SEED_CATEGORIES: Category[] = [
  { id: 'tops', name: 'Tops', createdAt: new Date('2026-01-01T00:00:00Z') },
  { id: 'shoes', name: 'Shoes', createdAt: new Date('2026-01-01T00:00:00Z') },
];

export function buildTestApp(options: { maxUploadBytes?: number; now?: () => Date } = {}) {
  const logger = pino({ level: 'silent' });
  const photos = new InMemoryPhotoRepository();
  const categories = new InMemoryCategoryRepository(SEED_CATEGORIES, photos);
  const storage = new InMemoryFileStorage();
  let nextId = 123;

  const app = createApp({
    categoryService: new CategoryService(categories),
    photoService: new PhotoService({
      categories,
      photos,
      storage,
      logger,
      now: options.now,
      generateId: () => `photo_${nextId++}`,
    }),
    logger,
    corsOrigins: ['http://localhost:5173'],
    maxUploadBytes: options.maxUploadBytes ?? 1024 * 1024,
    healthCheck: async () => {},
  });

  return { app, photos, storage };
}
