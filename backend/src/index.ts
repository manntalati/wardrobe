import { pino } from 'pino';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';
import { PgCategoryRepository } from './repositories/postgres/category.repository.js';
import { PgPhotoRepository } from './repositories/postgres/photo.repository.js';
import { CategoryService } from './services/category.service.js';
import { PhotoService } from './services/photo.service.js';
import { createFileStorage } from './storage/index.js';
import { LocalFileStorage } from './storage/local.storage.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const config = loadConfig();

const pool = createPool(config.databaseUrl);
pool.on('error', (err) => logger.error({ err }, 'idle database client error'));

const categories = new PgCategoryRepository(pool);
const photos = new PgPhotoRepository(pool);
const storage = createFileStorage(config.storage);

const app = createApp({
  categoryService: new CategoryService(categories),
  photoService: new PhotoService({ categories, photos, storage, logger }),
  logger,
  corsOrigins: config.corsOrigins,
  maxUploadBytes: config.maxUploadBytes,
  healthCheck: async () => {
    await pool.query('SELECT 1');
  },
  localUploadsDir: storage instanceof LocalFileStorage ? storage.directory : undefined,
});

const server = app.listen(config.port, () => {
  logger.info({ port: config.port, storage: config.storage.driver }, 'wardrobe API listening');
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
