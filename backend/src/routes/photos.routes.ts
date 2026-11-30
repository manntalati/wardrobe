import { Router } from 'express';
import multer from 'multer';
import type { PhotoService } from '../services/photo.service.js';
import { serializePhoto } from './serializers.js';

export function photosRouter(deps: { photoService: PhotoService; maxUploadBytes: number }) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: deps.maxUploadBytes, files: 1, fields: 10 },
  });

  router.post('/', upload.single('file'), async (req, res) => {
    const photo = await deps.photoService.upload({
      categoryId: typeof req.body?.category_id === 'string' ? req.body.category_id : undefined,
      file: req.file,
    });
    res.status(201).json(serializePhoto(photo));
  });

  router.delete('/:id', async (req, res) => {
    await deps.photoService.delete(req.params.id);
    res.status(204).end();
  });

  return router;
}
