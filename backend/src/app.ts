import cors from 'cors';
import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { TooManyRequestsError } from './errors.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { capturesRouter } from './routes/captures.routes.js';
import { categoriesRouter } from './routes/categories.routes.js';
import { photosRouter } from './routes/photos.routes.js';
import { stylistRouter } from './routes/stylist.routes.js';
import { weatherRouter } from './routes/weather.routes.js';
import type { CaptureService } from './services/capture.service.js';
import type { CategoryService } from './services/category.service.js';
import type { OutfitService } from './services/outfit.service.js';
import type { PhotoService } from './services/photo.service.js';
import type { ShoppingService } from './services/shopping.service.js';
import { LOCAL_UPLOADS_ROUTE } from './storage/local.storage.js';
import type { WeatherProvider } from './weather/types.js';

export interface AppDeps {
  categoryService: CategoryService;
  photoService: PhotoService;
  captureService: CaptureService;
  outfitService: OutfitService;
  shoppingService: ShoppingService;
  weather: WeatherProvider;
  logger: Logger;
  corsOrigins: string[] | '*';
  maxUploadBytes: number;
  /** Capture, outfit and shopping requests allowed per client IP per hour (each is a paid Claude call). */
  aiRequestsPerHour: number;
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

  const aiRateLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: deps.aiRequestsPerHour,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new TooManyRequestsError('Too many suggestion requests. Try again later.')),
  });

  // What the frontend needs to know about this server's setup.
  app.get('/api/config', (_req, res) => {
    res.json({ ai_enabled: deps.photoService.canAutoCategorize, max_upload_bytes: deps.maxUploadBytes });
  });

  app.use('/api/categories', categoriesRouter(deps));
  app.use('/api/photos', photosRouter(deps));
  app.use('/api/captures', capturesRouter({ ...deps, aiRateLimit }));
  app.use('/api', weatherRouter(deps));
  app.use('/api', stylistRouter({ ...deps, aiRateLimit }));

  app.use(notFoundHandler);
  app.use(errorHandler({ maxUploadBytes: deps.maxUploadBytes }));

  return app;
}
