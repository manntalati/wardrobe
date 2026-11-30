import type {
  Capture,
  Category,
  CategorySummary,
  ClothingAttributes,
  ItemBox,
  Photo,
  StoredTrendReport,
} from '../domain.js';

export interface CategoryRepository {
  findById(id: string): Promise<Category | null>;
  /** All categories with the number of photos in each, ordered by name. */
  listWithPhotoCounts(): Promise<CategorySummary[]>;
}

export type NewPhoto = Pick<Photo, 'id' | 'categoryId' | 'url' | 'uploadedAt'> & {
  storageKey: string;
  captureId?: string | null;
  cropBox?: ItemBox | null;
};

export interface PhotoRepository {
  create(photo: NewPhoto): Promise<Photo>;
  /** Photos in a category, newest first. */
  listByCategoryId(categoryId: string): Promise<Photo[]>;
  /** Every photo in the closet, newest first. */
  listAll(): Promise<Photo[]>;
  findById(id: string): Promise<Photo | null>;
  /** Returns false if there was no such photo. */
  delete(id: string): Promise<boolean>;
  saveAttributes(
    id: string,
    tagging: { description: string; attributes: ClothingAttributes; taggedAt: Date },
  ): Promise<void>;
}

export interface CaptureRepository {
  create(capture: Capture): Promise<void>;
}

export interface TrendReportRepository {
  /** The newest report for the season created at or after `since`, if any. */
  findLatest(seasonKey: string, since: Date): Promise<StoredTrendReport | null>;
  create(report: StoredTrendReport): Promise<void>;
}
