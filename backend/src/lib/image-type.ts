export interface ImageType {
  mime: string;
  extension: string;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Identifies an image by its leading bytes rather than trusting the client's
 * Content-Type or filename. Returns null for anything that isn't a supported image.
 */
export function detectImageType(data: Buffer): ImageType | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return { mime: 'image/jpeg', extension: 'jpg' };
  }
  if (data.length >= 8 && data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { mime: 'image/png', extension: 'png' };
  }
  if (data.length >= 6) {
    const header = data.toString('latin1', 0, 6);
    if (header === 'GIF87a' || header === 'GIF89a') {
      return { mime: 'image/gif', extension: 'gif' };
    }
  }
  if (data.length >= 12) {
    if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') {
      return { mime: 'image/webp', extension: 'webp' };
    }
    if (data.toString('latin1', 4, 8) === 'ftyp') {
      const brand = data.toString('latin1', 8, 12);
      if (brand === 'avif' || brand === 'avis') {
        return { mime: 'image/avif', extension: 'avif' };
      }
    }
  }
  return null;
}

export const SUPPORTED_IMAGE_FORMATS = 'JPEG, PNG, GIF, WebP or AVIF';
