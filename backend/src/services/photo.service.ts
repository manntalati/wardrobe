import type { Logger } from 'pino';
import type { Category, Photo } from '../domain.js';
import { BadRequestError, CategoryNotFoundError } from '../errors.js';
import { newPhotoId } from '../lib/ids.js';
import { SUPPORTED_IMAGE_FORMATS, detectImageType } from '../lib/image-type.js';
import type { CategoryRepository, PhotoRepository } from '../repositories/types.js';
import type { FileStorage } from '../storage/types.js';

export interface UploadPhotoInput {
  categoryId: string | undefined;
  file: { buffer: Buffer } | undefined;
}

export interface PhotoServiceDeps {
  categories: CategoryRepository;
  photos: PhotoRepository;
  storage: FileStorage;
  logger: Logger;
  now?: () => Date;
  generateId?: () => string;
  /** Called after a photo is saved, with the uploaded bytes (used to start AI tagging). */
  onPhotoCreated?: (photo: Photo, image: Buffer) => void;
}

export class PhotoService {
  private readonly now: () => Date;
  private readonly generateId: () => string;

  constructor(private readonly deps: PhotoServiceDeps) {
    this.now = deps.now ?? (() => new Date());
    this.generateId = deps.generateId ?? newPhotoId;
  }

  async listByCategory(categoryId: string): Promise<{ category: Category; photos: Photo[] }> {
    const category = await this.deps.categories.findById(categoryId);
    if (!category) throw new CategoryNotFoundError(categoryId);
    const photos = await this.deps.photos.listByCategoryId(category.id);
    return { category, photos };
  }

  async upload({ categoryId: rawCategoryId, file }: UploadPhotoInput): Promise<Photo> {
    const categoryId = rawCategoryId?.trim();
    if (!categoryId) {
      throw new BadRequestError('category_id_missing', 'category_id is required');
    }
    if (!file || file.buffer.length === 0) {
      throw new BadRequestError('file_missing', 'file is required');
    }
    const imageType = detectImageType(file.buffer);
    if (!imageType) {
      throw new BadRequestError(
        'unsupported_file_type',
        `file must be a ${SUPPORTED_IMAGE_FORMATS} image`,
      );
    }

    // Check the category before touching storage so a bad request never leaves an orphaned file.
    const category = await this.deps.categories.findById(categoryId);
    if (!category) throw new CategoryNotFoundError(categoryId);

    const id = this.generateId();
    const key = `photos/${id}.${imageType.extension}`;
    const { url } = await this.deps.storage.put({
      key,
      body: file.buffer,
      contentType: imageType.mime,
    });

    let photo: Photo;
    try {
      photo = await this.deps.photos.create({
        id,
        categoryId: category.id,
        url,
        uploadedAt: this.now(),
      });
    } catch (err) {
      // The file is useless without its row; remove it rather than leak storage.
      await this.deps.storage.delete(key).catch((cleanupErr: unknown) => {
        this.deps.logger.error({ err: cleanupErr, key }, 'failed to delete orphaned upload');
      });
      throw err;
    }
    this.deps.onPhotoCreated?.(photo, file.buffer);
    return photo;
  }
}
