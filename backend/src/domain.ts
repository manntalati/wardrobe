import type { ClothingAttributes, ItemBox, TrendReport } from './ai/schemas.js';

export interface Category {
  id: string;
  name: string;
  createdAt: Date;
}

export interface CategorySummary extends Category {
  photoCount: number;
}

export interface Photo {
  id: string;
  categoryId: string;
  url: string;
  uploadedAt: Date;
  /** Filled in by AI tagging; null until the photo has been tagged. */
  description: string | null;
  attributes: ClothingAttributes | null;
  /** Storage key of the image; null for photos uploaded before keys were recorded. */
  storageKey: string | null;
  /** The capture this item was cut out of, if any. */
  captureId: string | null;
}

/** An original photo (e.g. from Meta glasses) that items are cut out of. */
export interface Capture {
  id: string;
  url: string;
  storageKey: string;
  uploadedAt: Date;
}

export interface StoredTrendReport {
  id: string;
  seasonKey: string;
  report: TrendReport;
  sourceUrls: string[];
  createdAt: Date;
}

export type { ClothingAttributes, ItemBox, TrendReport };
