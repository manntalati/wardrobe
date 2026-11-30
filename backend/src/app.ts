import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { categoriesRouter } from './routes/categories.routes.js';
import { photosRouter } from './routes/photos.routes.js';
import type { CategoryService } from './services/category.service.js';
import type { PhotoService } from './services/photo.service.js';
import { LOCAL_UPLOADS_ROUTE } from './storage/local.storage.js';

export interface AppDeps {
  categoryService: CategoryService;
  photoService: PhotoService;
  logger: Logger;
  corsOrigins: string[] | '*';
  maxUploadBytes: number;
  /** Resolves if the app's dependencies (the database) are reachable. */
  healthCheck: () => Promise<void>;
  /** When set, files in this directory are served at /uploads (local storage driver). */
  localUploadsDir?: string;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(pinoHttp({ logger: deps.logger, autoLogging: { ignore: (req) => req.url === '/healthz' } }));
  // Photos (local driver) are embedded by the frontend from another origin.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: deps.corsOrigins }));

  app.get('/healthz', async (req, res) => {
    try {
      await deps.healthCheck();
      res.json({ status: 'ok' });
    } catch (err) {
      req.log.error({ err }, 'health check failed');
      res.status(503).json({ status: 'unavailable' });
    }
  });

  if (deps.localUploadsDir) {
    app.use(LOCAL_UPLOADS_ROUTE, express.static(deps.localUploadsDir, { fallthrough: true, index: false }));
  }

  app.use('/api/categories', categoriesRouter(deps));
  app.use('/api/photos', photosRouter(deps));

  app.use(notFoundHandler);
  app.use(errorHandler({ maxUploadBytes: deps.maxUploadBytes }));

  return app;
}
