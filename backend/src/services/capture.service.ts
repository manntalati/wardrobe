import type { Logger } from 'pino';
import type { AiClient } from '../ai/types.js';
import type { Capture, Photo } from '../domain.js';
import { ServiceUnavailableError, UnprocessableError } from '../errors.js';
import { newCaptureId, newPhotoId } from '../lib/ids.js';
import { prepareImageForAi } from '../lib/images.js';
import { ITEM_IMAGE_TYPE, extractItemImages, sanitizeBox } from '../lib/item-image.js';
import { validateImageUpload } from '../lib/upload-validation.js';
import type { CaptureRepository, CategoryRepository, PhotoRepository } from '../repositories/types.js';
import type { FileStorage } from '../storage/types.js';
import { CATEGORY_FOR_ROLE } from './photo.service.js';

export interface CaptureResult {
  capture: Capture;
  items: Photo[];
  /** Items Claude saw but that weren't added (not clothing, no matching category, or failed to save). */
  skipped: number;
}

export interface CaptureServiceDeps {
  captures: CaptureRepository;
  photos: PhotoRepository;
  categories: CategoryRepository;
  storage: FileStorage;
  ai: AiClient | null;
  logger: Logger;
  now?: () => Date;
  generatePhotoId?: () => string;
  generateCaptureId?: () => string;
}

/**
 * Turns one photo (often from camera glasses, framed any which way) into closet items:
 * Claude finds each item and describes it, and each item is cropped out into the
 * standard square item image. The original photo is kept alongside.
 */
export class CaptureService {
  constructor(private readonly deps: CaptureServiceDeps) {}

  async addCapture(file: { buffer: Buffer } | undefined): Promise<CaptureResult> {
    const upload = validateImageUpload(file);
    const ai = this.deps.ai;
    if (!ai) {
      throw new ServiceUnavailableError(
        'ai_not_configured',
        'Finding items in photos needs ANTHROPIC_API_KEY on the backend. Upload single items with a category instead.',
      );
    }
    const now = this.deps.now ?? (() => new Date());

    const detected = await ai.detectItems({ data: await prepareImageForAi(upload.buffer), mediaType: 'image/jpeg' });
    const categoryIds = new Set((await this.deps.categories.listWithPhotoCounts()).map((c) => c.id));
    const usable = detected.items.flatMap((item) => {
      const categoryId = CATEGORY_FOR_ROLE[item.attributes.role];
      return item.attributes.is_clothing && categoryIds.has(categoryId) ? [{ ...item, categoryId }] : [];
    });
    if (usable.length === 0) {
      throw new UnprocessableError('no_items_found', 'Couldn’t find any clothing, shoes or accessories in this photo.');
    }

    const capture: Capture = {
      id: (this.deps.generateCaptureId ?? newCaptureId)(),
      url: '',
      storageKey: '',
      uploadedAt: now(),
    };
    capture.storageKey = `captures/${capture.id}.${upload.type.extension}`;
    capture.url = (
      await this.deps.storage.put({ key: capture.storageKey, body: upload.buffer, contentType: upload.type.mime })
    ).url;
    await this.deps.captures.create(capture);

    const boxes = usable.map((item) => sanitizeBox(item.box));
    const images = await extractItemImages(upload.buffer, boxes);
    const items: Photo[] = [];
    let failed = 0;
    let firstError: unknown = null;

    for (const [index, item] of usable.entries()) {
      const id = (this.deps.generatePhotoId ?? newPhotoId)();
      const key = `photos/${id}.${ITEM_IMAGE_TYPE.extension}`;
      try {
        const { url } = await this.deps.storage.put({ key, body: images[index]!, contentType: ITEM_IMAGE_TYPE.mime });
        const photo = await this.deps.photos.create({
          id,
          categoryId: item.categoryId,
          url,
          uploadedAt: now(),
          storageKey: key,
          captureId: capture.id,
          cropBox: boxes[index],
        });
        await this.deps.photos.saveAttributes(id, {
          description: item.attributes.description,
          attributes: item.attributes,
          taggedAt: now(),
        });
        items.push({ ...photo, description: item.attributes.description, attributes: item.attributes });
      } catch (err) {
        failed++;
        firstError ??= err;
        this.deps.logger.error({ err, captureId: capture.id }, 'failed to save an item from a capture');
        await this.deps.storage.delete(key).catch(() => {});
      }
    }
    if (items.length === 0) throw firstError;

    return { capture, items, skipped: detected.items.length - usable.length + failed };
  }
}
