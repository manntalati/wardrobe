import type { ClothingAttributes, TrendReport } from './ai/schemas.js';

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
}

export interface StoredTrendReport {
  id: string;
  seasonKey: string;
  report: TrendReport;
  sourceUrls: string[];
  createdAt: Date;
}

export type { ClothingAttributes, TrendReport };
