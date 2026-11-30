const MAX_EDGE = 2048;
const JPEG_QUALITY = 0.85;
/** JPEGs this small and within MAX_EDGE are uploaded as they are. */
const SMALL_ENOUGH_BYTES = 1_500_000;

/**
 * Shrinks a photo on the device before upload: glasses and phone photos are often
 * 3–5 MB at 12 MP, which is slow on mobile data and far more than the gallery needs.
 * Also bakes in EXIF rotation. Anything the browser can't decode is returned unchanged.
 */
export async function prepareForUpload(file: File): Promise<File> {
  // HEIC is included for browsers that can decode it (Safari); the server can't store it.
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) return file;
  if (typeof createImageBitmap !== 'function') return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return file;
  }

  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.type === 'image/jpeg' && file.size <= SMALL_ENOUGH_BYTES) return file;

    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.fillStyle = '#ffffff'; // transparent PNGs would otherwise turn black as JPEG
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (!blob || (scale === 1 && blob.size >= file.size)) return file;
    const name = `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.jpg`;
    return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    bitmap.close();
  }
}
