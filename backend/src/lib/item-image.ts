import sharp, { type Sharp } from 'sharp';
import type { ItemBox } from '../ai/schemas.js';

/** Every closet item image is a square of this size, so items line up and can be composed into outfits. */
export const ITEM_IMAGE_SIZE = 1024;
export const ITEM_IMAGE_TYPE = { mime: 'image/webp', extension: 'webp' } as const;

/** The item fills at most this share of the square, leaving an even margin. */
const ITEM_FILL = 0.86;
/** Extra room around a detected box, as a share of the box, since detected boxes are approximate. */
const BOX_PADDING = 0.06;
/** Boxes narrower or shorter than this share of the photo are treated as unusable. */
const MIN_BOX_SIDE = 0.03;

interface Decoded {
  data: Buffer;
  width: number;
  height: number;
}

/** Clamps a detected box to the image and rejects degenerate ones. */
export function sanitizeBox(box: ItemBox | null | undefined): ItemBox | null {
  if (!box) return null;
  const values = [box.left, box.top, box.right, box.bottom];
  if (!values.every(Number.isFinite)) return null;
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const left = clamp(Math.min(box.left, box.right));
  const right = clamp(Math.max(box.left, box.right));
  const top = clamp(Math.min(box.top, box.bottom));
  const bottom = clamp(Math.max(box.top, box.bottom));
  if (right - left < MIN_BOX_SIDE || bottom - top < MIN_BOX_SIDE) return null;
  return { left, top, right, bottom };
}

/**
 * Cuts each item out of a photo and puts it on its own square canvas.
 * A null box uses the whole photo. The photo is decoded once for all items.
 */
export async function extractItemImages(photo: Buffer, boxes: (ItemBox | null)[]): Promise<Buffer[]> {
  const decoded = await decode(photo);
  const images: Buffer[] = [];
  for (const box of boxes) images.push(await normalize(decoded, sanitizeBox(box)));
  return images;
}

/** The whole photo as a normalised item image (for photos of a single item). */
export async function normalizeItemImage(photo: Buffer): Promise<Buffer> {
  const [image] = await extractItemImages(photo, [null]);
  return image!;
}

async function decode(photo: Buffer): Promise<Decoded> {
  const { data, info } = await sharp(photo, { animated: false })
    .rotate() // apply EXIF orientation so boxes match what Claude saw
    .flatten({ background: '#ffffff' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function normalize(decoded: Decoded, box: ItemBox | null): Promise<Buffer> {
  const region = box ? toPixels(box, decoded) : { left: 0, top: 0, width: decoded.width, height: decoded.height };
  const raw = { raw: { width: decoded.width, height: decoded.height, channels: 3 as const } };

  const inner = Math.round(ITEM_IMAGE_SIZE * ITEM_FILL);
  const [item, background] = await Promise.all([
    sharp(decoded.data, raw).extract(region).resize({ width: inner, height: inner, fit: 'inside' }).png().toBuffer(),
    edgeColor(sharp(decoded.data, raw).extract(region)),
  ]);

  return sharp({ create: { width: ITEM_IMAGE_SIZE, height: ITEM_IMAGE_SIZE, channels: 3, background } })
    .composite([{ input: item, gravity: 'center' }])
    .webp({ quality: 86 })
    .toBuffer();
}

function toPixels(box: ItemBox, { width, height }: Decoded) {
  const padX = (box.right - box.left) * BOX_PADDING;
  const padY = (box.bottom - box.top) * BOX_PADDING;
  const left = Math.max(0, Math.floor((box.left - padX) * width));
  const top = Math.max(0, Math.floor((box.top - padY) * height));
  const right = Math.min(width, Math.ceil((box.right + padX) * width));
  const bottom = Math.min(height, Math.ceil((box.bottom + padY) * height));
  return { left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
}

/** Average colour around the edge of a region, used as the canvas colour so the item sits on a seamless background. */
async function edgeColor(region: Sharp): Promise<{ r: number; g: number; b: number }> {
  const size = 24;
  const { data } = await region.resize(size, size, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (x > 0 && x < size - 1 && y > 0 && y < size - 1) continue;
      const i = (y * size + x) * 3;
      r += data[i]!;
      g += data[i + 1]!;
      b += data[i + 2]!;
      count++;
    }
  }
  return { r: Math.round(r / count), g: Math.round(g / count), b: Math.round(b / count) };
}
