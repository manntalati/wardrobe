import type { CategorySummary, Photo } from '../domain.js';

export function serializeCategory(category: CategorySummary) {
  return { id: category.id, name: category.name, photo_count: category.photoCount };
}

/** Photo as listed under a category (the category is implied by the response). */
export function serializePhotoSummary(photo: Photo) {
  return { id: photo.id, url: photo.url, uploaded_at: photo.uploadedAt.toISOString() };
}

export function serializePhoto(photo: Photo) {
  return {
    id: photo.id,
    category_id: photo.categoryId,
    url: photo.url,
    uploaded_at: photo.uploadedAt.toISOString(),
  };
}
