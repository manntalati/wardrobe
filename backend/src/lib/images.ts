import sharp from 'sharp';

/** Claude gains nothing from images larger than ~1568px on the long edge; smaller is faster and cheaper. */
const MAX_EDGE = 1568;

/** Normalises any supported upload to an upright JPEG no larger than MAX_EDGE. */
export async function prepareImageForAi(image: Buffer): Promise<Buffer> {
  return sharp(image, { animated: false })
    .rotate() // apply EXIF orientation
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' }) // transparent PNGs would otherwise turn black
    .jpeg({ quality: 85 })
    .toBuffer();
}
