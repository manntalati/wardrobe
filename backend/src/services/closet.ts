import type { ClosetItem } from '../ai/types.js';
import type { ClothingAttributes, Photo } from '../domain.js';
import { ServiceUnavailableError, UnprocessableError } from '../errors.js';
import type { PhotoRepository } from '../repositories/types.js';
import type { TaggingService } from './tagging.service.js';

export type TaggedPhoto = Photo & { attributes: ClothingAttributes };

export interface TaggedCloset {
  items: ClosetItem[];
  photosById: Map<string, TaggedPhoto>;
  /** Photos that couldn't be tagged or aren't clothing, and were left out. */
  skipped: number;
}

export function assertAiEnabled(tagging: TaggingService): void {
  if (!tagging.enabled) {
    throw new ServiceUnavailableError(
      'ai_not_configured',
      'Outfit and shopping suggestions need ANTHROPIC_API_KEY to be set on the backend',
    );
  }
}

/** Loads the whole closet, tagging anything not tagged yet, and returns the wearable items. */
export async function loadTaggedCloset(
  photos: PhotoRepository,
  tagging: TaggingService,
  options: { minItems: number },
): Promise<TaggedCloset> {
  const all = await photos.listAll();
  const { tagged, failed } = await tagging.ensureTagged(all);
  const wearable = tagged.filter((photo): photo is TaggedPhoto => Boolean(photo.attributes?.is_clothing));

  if (wearable.length < options.minItems) {
    throw new UnprocessableError(
      'not_enough_items',
      all.length === 0
        ? 'Your closet is empty. Add some photos first.'
        : `Add a few more clothing photos first (found ${wearable.length} usable of ${all.length}).`,
    );
  }

  return {
    items: wearable.map((photo) => ({ id: photo.id, categoryId: photo.categoryId, attributes: photo.attributes })),
    photosById: new Map(wearable.map((photo) => [photo.id, photo])),
    skipped: failed + (tagged.length - wearable.length),
  };
}

/** Resolves ids Claude returned to photos, dropping unknown and repeated ids. */
export function resolveItems<T extends Photo>(ids: string[], photosById: Map<string, T>): T[] {
  const seen = new Set<string>();
  const resolved: T[] = [];
  for (const id of ids) {
    const photo = photosById.get(id.trim());
    if (photo && !seen.has(photo.id)) {
      seen.add(photo.id);
      resolved.push(photo);
    }
  }
  return resolved;
}
