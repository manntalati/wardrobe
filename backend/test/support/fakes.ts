import type { Category, CategorySummary, Photo } from '../../src/domain.js';
import type { CategoryRepository, PhotoRepository } from '../../src/repositories/types.js';
import type { FileStorage, PutFileInput } from '../../src/storage/types.js';

export class InMemoryCategoryRepository implements CategoryRepository {
  constructor(
    private readonly categories: Category[],
    private readonly photos: InMemoryPhotoRepository,
  ) {}

  async findById(id: string): Promise<Category | null> {
    return this.categories.find((category) => category.id === id) ?? null;
  }

  async listWithPhotoCounts(): Promise<CategorySummary[]> {
    return [...this.categories]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((category) => ({
        ...category,
        photoCount: this.photos.all.filter((photo) => photo.categoryId === category.id).length,
      }));
  }
}

export class InMemoryPhotoRepository implements PhotoRepository {
  readonly all: Photo[] = [];
  failNextCreate: Error | null = null;

  async create(photo: Photo): Promise<Photo> {
    if (this.failNextCreate) {
      const err = this.failNextCreate;
      this.failNextCreate = null;
      throw err;
    }
    this.all.push(photo);
    return photo;
  }

  async listByCategoryId(categoryId: string): Promise<Photo[]> {
    return this.all
      .filter((photo) => photo.categoryId === categoryId)
      .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime() || b.id.localeCompare(a.id));
  }
}

export class InMemoryFileStorage implements FileStorage {
  readonly files = new Map<string, Omit<PutFileInput, 'key'>>();

  async put({ key, body, contentType }: PutFileInput): Promise<{ url: string }> {
    this.files.set(key, { body, contentType });
    return { url: `https://storage.example.com/${key}` };
  }

  async delete(key: string): Promise<void> {
    this.files.delete(key);
  }
}
