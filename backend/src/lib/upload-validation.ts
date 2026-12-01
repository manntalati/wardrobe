import { BadRequestError } from '../errors.js';
import { SUPPORTED_IMAGE_FORMATS, detectImageType, isHeic, type ImageType } from './image-type.js';

/** Checks an uploaded file is present and is a supported image, judged by its bytes. */
export function validateImageUpload(file: { buffer: Buffer } | undefined): { buffer: Buffer; type: ImageType } {
  if (!file || file.buffer.length === 0) {
    throw new BadRequestError('file_missing', 'file is required');
  }
  const type = detectImageType(file.buffer);
  if (!type) {
    if (isHeic(file.buffer)) {
      throw new BadRequestError(
        'heic_not_supported',
        'HEIC photos aren’t supported. Upload from the app (it converts them) or set the camera to “Most Compatible”.',
      );
    }
    throw new BadRequestError('unsupported_file_type', `file must be a ${SUPPORTED_IMAGE_FORMATS} image`);
  }
  return { buffer: file.buffer, type };
}
