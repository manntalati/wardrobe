import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import type { CaptureService } from '../services/capture.service.js';
import { serializeCaptureResult } from './serializers.js';

export function capturesRouter(deps: {
  captureService: CaptureService;
  maxUploadBytes: number;
  /** Each capture makes a paid Claude call. */
  aiRateLimit: RequestHandler;
}) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: deps.maxUploadBytes, files: 1, fields: 10 },
  });

  router.post('/', deps.aiRateLimit, upload.single('file'), async (req, res) => {
    const result = await deps.captureService.addCapture(req.file);
    res.status(201).json(serializeCaptureResult(result));
  });

  return router;
}
