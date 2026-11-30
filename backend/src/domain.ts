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
}
