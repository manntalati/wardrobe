import type { Logger } from 'pino';
import type { AiClient } from '../ai/types.js';
import type { ClothingAttributes, Photo } from '../domain.js';
import { mapWithConcurrency } from '../lib/concurrency.js';
import { prepareImageForAi } from '../lib/images.js';
import type { PhotoRepository } from '../repositories/types.js';

export interface TaggingServiceDeps {
  photos: PhotoRepository;
  /** null when no Anthropic API key is configured; tagging is then skipped. */
  ai: AiClient | null;
  logger: Logger;
  /** Loads a stored photo's bytes for photos tagged after upload. */
  fetchImage?: (url: string) => Promise<Buffer>;
  now?: () => Date;
}

const BACKFILL_CONCURRENCY = 3;

/** Asks Claude what each photo shows and stores the answer on the photo. */
export class TaggingService {
  private readonly inFlight = new Map<string, Promise<Photo>>();
  private readonly fetchImage: (url: string) => Promise<Buffer>;
  private readonly now: () => Date;

  constructor(private readonly deps: TaggingServiceDeps) {
    this.fetchImage = deps.fetchImage ?? fetchImageOverHttp;
    this.now = deps.now ?? (() => new Date());
  }

  get enabled(): boolean {
    return this.deps.ai !== null;
  }

  /** Asks Claude what a photo shows, without saving anything. */
  async describe(image: Buffer): Promise<ClothingAttributes> {
    const ai = this.deps.ai;
    if (!ai) throw new Error('AI tagging is not configured');
    return ai.describeClothing({ data: await prepareImageForAi(image), mediaType: 'image/jpeg' });
  }

  /** Tags a photo, reusing a tagging run already in progress for it. */
  tag(photo: Photo, image?: Buffer): Promise<Photo> {
    const running = this.inFlight.get(photo.id);
    if (running) return running;
    const run = this.run(photo, image).finally(() => this.inFlight.delete(photo.id));
    this.inFlight.set(photo.id, run);
    return run;
  }

  /** Starts tagging without waiting for it; failures are logged and retried on next use. */
  tagInBackground(photo: Photo, image: Buffer): Promise<void> {
    if (!this.enabled) return Promise.resolve();
    return this.tag(photo, image).then(
      () => {},
      (err: unknown) => this.deps.logger.warn({ err, photoId: photo.id }, 'background tagging failed'),
    );
  }

  /** Returns every photo with attributes, tagging untagged ones first. Photos that fail are left out. */
  async ensureTagged(photos: Photo[]): Promise<{ tagged: Photo[]; failed: number }> {
    if (!this.enabled) return { tagged: photos.filter((p) => p.attributes), failed: 0 };
    let failed = 0;
    const results = await mapWithConcurrency(photos, BACKFILL_CONCURRENCY, async (photo) => {
      if (!needsTagging(photo)) return photo;
      try {
        return await this.tag(photo);
      } catch (err) {
        failed++;
        this.deps.logger.warn({ err, photoId: photo.id }, 'tagging failed');
        return null;
      }
    });
    return { tagged: results.filter((p): p is Photo => p !== null), failed };
  }

  private async run(photo: Photo, image?: Buffer): Promise<Photo> {
    const attributes = await this.describe(image ?? (await this.fetchImage(photo.url)));
    await this.deps.photos.saveAttributes(photo.id, {
      description: attributes.description,
      attributes,
      taggedAt: this.now(),
    });
    return { ...photo, description: attributes.description, attributes };
  }
}

async function fetchImageOverHttp(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Fetching ${url} failed with ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Untagged, or tagged before layering attributes existed. */
export function needsTagging(photo: Photo): boolean {
  return !photo.attributes || photo.attributes.layer === undefined;
}
