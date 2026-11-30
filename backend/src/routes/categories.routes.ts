import { Router } from 'express';
import type { CategoryService } from '../services/category.service.js';
import type { PhotoService } from '../services/photo.service.js';
import { serializeCategory, serializePhotoSummary } from './serializers.js';

export function categoriesRouter(deps: { categoryService: CategoryService; photoService: PhotoService }) {
  const router = Router();

  router.get('/', async (_req, res) => {
    const categories = await deps.categoryService.list();
    res.json({ categories: categories.map(serializeCategory) });
  });

  router.get('/:id/photos', async (req, res) => {
    const { category, photos } = await deps.photoService.listByCategory(req.params.id);
    res.json({ category: category.id, photos: photos.map(serializePhotoSummary) });
  });

  return router;
}
