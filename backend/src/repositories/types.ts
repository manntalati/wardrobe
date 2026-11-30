import type { Category, CategorySummary, Photo } from '../domain.js';

export interface CategoryRepository {
  findById(id: string): Promise<Category | null>;
  /** All categories with the number of photos in each, ordered by name. */
  listWithPhotoCounts(): Promise<CategorySummary[]>;
}

export interface PhotoRepository {
  create(photo: Photo): Promise<Photo>;
  /** Photos in a category, newest first. */
  listByCategoryId(categoryId: string): Promise<Photo[]>;
}
