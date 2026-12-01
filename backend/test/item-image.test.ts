import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ITEM_IMAGE_SIZE, extractItemImages, normalizeItemImage, sanitizeBox } from '../src/lib/item-image.js';

/** A 400×300 photo: beige background, a red item on the left, a blue item on the right. */
async function twoItemPhoto() {
  return sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 230, g: 220, b: 200 } } })
    .composite([
      { input: await solid(100, 150, { r: 220, g: 30, b: 30 }), left: 40, top: 60 },
      { input: await solid(120, 120, { r: 30, g: 60, b: 200 }), left: 240, top: 100 },
    ])
    .jpeg({ quality: 95 })
    .toBuffer();
}

function solid(width: number, height: number, background: { r: number; g: number; b: number }) {
  return sharp({ create: { width, height, channels: 3, background } }).png().toBuffer();
}

async function pixel(image: Buffer, x: number, y: number) {
  const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return [data[i]!, data[i + 1]!, data[i + 2]!];
}

const near = (actual: number[], expected: number[], tolerance = 25) =>
  actual.every((value, i) => Math.abs(value - expected[i]!) <= tolerance);

describe('extractItemImages', () => {
  it('crops each item into its own square, centred on a matching background', async () => {
    const photo = await twoItemPhoto();

    const [red, blue] = await extractItemImages(photo, [
      { left: 0.1, top: 0.2, right: 0.35, bottom: 0.7 },
      { left: 0.6, top: 0.333, right: 0.9, bottom: 0.733 },
    ]);

    for (const image of [red!, blue!]) {
      expect(await sharp(image).metadata()).toMatchObject({ format: 'webp', width: ITEM_IMAGE_SIZE, height: ITEM_IMAGE_SIZE });
      expect(near(await pixel(image, 4, 4), [230, 220, 200])).toBe(true); // background from the photo's edges
    }
    const centre = ITEM_IMAGE_SIZE / 2;
    expect(near(await pixel(red!, centre, centre), [220, 30, 30])).toBe(true);
    expect(near(await pixel(blue!, centre, centre), [30, 60, 200])).toBe(true);
  });

  it('uses the whole photo when there is no usable box', async () => {
    const photo = await twoItemPhoto();

    const [image] = await extractItemImages(photo, [{ left: 0.5, top: 0.5, right: 0.505, bottom: 0.9 }]);

    // The whole 4:3 photo is fitted into the square, so both items are in it.
    expect(near(await pixel(image!, 300, 512), [220, 30, 30])).toBe(true);
    expect(near(await pixel(image!, 760, 512), [30, 60, 200])).toBe(true);
  });

  it('applies the camera orientation before cropping', async () => {
    // Stored sideways with an EXIF "rotate 90°" tag: upright, red is the top half.
    const sideways = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#ffffff' } })
      .composite([{ input: await solid(100, 100, { r: 220, g: 30, b: 30 }), left: 0, top: 0 }])
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const [top] = await extractItemImages(sideways, [{ left: 0, top: 0, right: 1, bottom: 0.5 }]);

    expect(near(await pixel(top!, ITEM_IMAGE_SIZE / 2, ITEM_IMAGE_SIZE / 2), [220, 30, 30])).toBe(true);
  });

  it('normalises a single-item photo of any shape', async () => {
    const tall = await sharp({ create: { width: 90, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .png()
      .toBuffer();

    expect(await sharp(await normalizeItemImage(tall)).metadata()).toMatchObject({ width: 1024, height: 1024, format: 'webp' });
  });
});

describe('sanitizeBox', () => {
  it('clamps to the image and fixes swapped edges', () => {
    expect(sanitizeBox({ left: 0.8, top: -0.1, right: 0.2, bottom: 1.4 })).toEqual({ left: 0.2, top: 0, right: 0.8, bottom: 1 });
  });

  it('rejects boxes too small or not numbers', () => {
    expect(sanitizeBox({ left: 0.5, top: 0.5, right: 0.51, bottom: 0.9 })).toBeNull();
    expect(sanitizeBox({ left: Number.NaN, top: 0, right: 1, bottom: 1 })).toBeNull();
    expect(sanitizeBox(null)).toBeNull();
  });
});
