import Anthropic from '@anthropic-ai/sdk';
import { pino } from 'pino';
import { ClaudeAiClient } from './ai/claude-client.js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';
import { PgCaptureRepository } from './repositories/postgres/capture.repository.js';
import { PgCategoryRepository } from './repositories/postgres/category.repository.js';
import { PgPhotoRepository } from './repositories/postgres/photo.repository.js';
import { PgTrendReportRepository } from './repositories/postgres/trend-report.repository.js';
import { CaptureService } from './services/capture.service.js';
import { CategoryService } from './services/category.service.js';
import { OutfitService } from './services/outfit.service.js';
import { PhotoService } from './services/photo.service.js';
import { ShoppingService } from './services/shopping.service.js';
import { TaggingService } from './services/tagging.service.js';
import { TrendService } from './services/trend.service.js';
import { createFileStorage } from './storage/index.js';
import { LocalFileStorage } from './storage/local.storage.js';
import { OpenMeteoClient } from './weather/open-meteo.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const config = loadConfig();

const pool = createPool(config.databaseUrl);
pool.on('error', (err) => logger.error({ err }, 'idle database client error'));

const categories = new PgCategoryRepository(pool);
const photos = new PgPhotoRepository(pool);
const storage = createFileStorage(config.storage);
const weather = new OpenMeteoClient({ apiKey: process.env.OPEN_METEO_API_KEY?.trim() || undefined });

const ai = config.ai.enabled ? new ClaudeAiClient(new Anthropic(), config.ai.model) : null;
if (!ai) logger.warn('ANTHROPIC_API_KEY is not set: photo tagging, outfit and shopping suggestions are off');
const tagging = new TaggingService({ photos, ai, logger });
const trends = ai ? new TrendService({ reports: new PgTrendReportRepository(pool), ai, logger }) : null;

const app = createApp({
  categoryService: new CategoryService(categories),
  photoService: new PhotoService({
    categories,
    photos,
    storage,
    logger,
    onPhotoCreated: (photo, image) => void tagging.tagInBackground(photo, image),
    describeImage: ai ? (image) => tagging.describe(image) : null,
  }),
  captureService: new CaptureService({
    captures: new PgCaptureRepository(pool),
    photos,
    categories,
    storage,
    ai,
    logger,
  }),
  outfitService: new OutfitService({ photos, tagging, trends, weather, ai }),
  shoppingService: new ShoppingService({ photos, categories, tagging, trends, weather, ai }),
  weather,
  logger,
  corsOrigins: config.corsOrigins,
  maxUploadBytes: config.maxUploadBytes,
  aiRequestsPerHour: config.ai.requestsPerHour,
  healthCheck: async () => {
    await pool.query('SELECT 1');
  },
  localUploadsDir: storage instanceof LocalFileStorage ? storage.directory : undefined,
});

const server = app.listen(config.port, () => {
  logger.info(
    { port: config.port, storage: config.storage.driver, ai: config.ai.enabled ? config.ai.model : 'off' },
    'wardrobe API listening',
  );
});

function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
