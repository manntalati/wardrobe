import type { Logger } from 'pino';
import { ROLES, type ClothingAttributes } from '../ai/schemas.js';
import type { Category, Photo } from '../domain.js';
import {
  BadRequestError,
  CategoryNotFoundError,
  NotFoundError,
  ServiceUnavailableError,
  UnprocessableError,
} from '../errors.js';
import { newPhotoId } from '../lib/ids.js';
import { ITEM_IMAGE_TYPE, normalizeItemImage } from '../lib/item-image.js';
import { validateImageUpload } from '../lib/upload-validation.js';
import type { CategoryRepository, PhotoRepository } from '../repositories/types.js';
import type { FileStorage } from '../storage/types.js';

/** category_id value that asks the server to pick the category from the photo. */
export const AUTO_CATEGORY = 'auto';

/** Which seeded category each kind of item belongs in when the category is picked automatically. */
export const CATEGORY_FOR_ROLE: Record<(typeof ROLES)[number], string> = {
  top: 'tops',
  bottom: 'bottoms',
  one_piece: 'dresses',
  outerwear: 'outerwear',
  footwear: 'shoes',
  accessory: 'accessories',
};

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
  /** Describes a photo with AI; null when AI is off. Needed for category_id=auto. */
  describeImage?: ((image: Buffer) => Promise<ClothingAttributes>) | null;
}

export class PhotoService {
  private readonly now: () => Date;
  private readonly generateId: () => string;

  constructor(private readonly deps: PhotoServiceDeps) {
    this.now = deps.now ?? (() => new Date());
    this.generateId = deps.generateId ?? newPhotoId;
  }

  get canAutoCategorize(): boolean {
    return Boolean(this.deps.describeImage);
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
    const upload = validateImageUpload(file);

    // Work out the category before touching storage so a bad request never leaves an orphaned file.
    const { category, attributes } =
      categoryId === AUTO_CATEGORY
        ? await this.detectCategory(upload.buffer)
        : { category: await this.findCategory(categoryId), attributes: null };

    // Every item image is stored in the same square format, whatever the source photo looked like.
    const image = await normalizeItemImage(upload.buffer);
    const id = this.generateId();
    const key = `photos/${id}.${ITEM_IMAGE_TYPE.extension}`;
    const { url } = await this.deps.storage.put({ key, body: image, contentType: ITEM_IMAGE_TYPE.mime });

    let photo: Photo;
    try {
      photo = await this.deps.photos.create({
        id,
        categoryId: category.id,
        url,
        uploadedAt: this.now(),
        storageKey: key,
      });
    } catch (err) {
      // The file is useless without its row; remove it rather than leak storage.
      await this.deps.storage.delete(key).catch((cleanupErr: unknown) => {
        this.deps.logger.error({ err: cleanupErr, key }, 'failed to delete orphaned upload');
      });
      throw err;
    }

    if (!attributes) {
      this.deps.onPhotoCreated?.(photo, image);
      return photo;
    }
    try {
      await this.deps.photos.saveAttributes(photo.id, {
        description: attributes.description,
        attributes,
        taggedAt: this.now(),
      });
      return { ...photo, description: attributes.description, attributes };
    } catch (err) {
      // The photo is saved; it will be tagged again the next time it's needed.
      this.deps.logger.warn({ err, photoId: photo.id }, 'failed to save attributes for auto-categorised photo');
      return photo;
    }
  }

  /** Removes an item from the closet and deletes its image. */
  async delete(id: string): Promise<void> {
    const photo = await this.deps.photos.findById(id);
    if (!photo || !(await this.deps.photos.delete(id))) {
      throw new NotFoundError('photo_not_found', `Photo "${id}" not found`);
    }
    if (photo.storageKey) {
      await this.deps.storage.delete(photo.storageKey).catch((err: unknown) => {
        this.deps.logger.warn({ err, key: photo.storageKey }, 'failed to delete image of removed photo');
      });
    }
  }

  private async findCategory(categoryId: string): Promise<Category> {
    const category = await this.deps.categories.findById(categoryId);
    if (!category) throw new CategoryNotFoundError(categoryId);
    return category;
  }

  private async detectCategory(image: Buffer): Promise<{ category: Category; attributes: ClothingAttributes }> {
    const describe = this.deps.describeImage;
    if (!describe) {
      throw new ServiceUnavailableError(
        'ai_not_configured',
        'Automatic categories need ANTHROPIC_API_KEY on the backend. Choose a category instead.',
      );
    }
    const attributes = await describe(image);
    if (!attributes.is_clothing) {
      throw new UnprocessableError('not_clothing', 'This photo doesn’t look like clothing, shoes or an accessory.');
    }
    const category = await this.deps.categories.findById(CATEGORY_FOR_ROLE[attributes.role]);
    if (!category) {
      throw new UnprocessableError(
        'category_undetected',
        `Couldn’t match this ${attributes.item_type} to a category. Choose one instead.`,
      );
    }
    return { category, attributes };
  }
}
