import { describe, expect, it } from 'vitest';
import { detectImageType } from '../src/lib/image-type.js';
import { AVIF_HEADER, GIF_HEADER, JPEG_HEADER, PNG_1X1, WEBP_HEADER } from './support/images.js';

describe('detectImageType', () => {
  it.each([
    ['jpeg', JPEG_HEADER, 'image/jpeg', 'jpg'],
    ['png', PNG_1X1, 'image/png', 'png'],
    ['gif', GIF_HEADER, 'image/gif', 'gif'],
    ['webp', WEBP_HEADER, 'image/webp', 'webp'],
    ['avif', AVIF_HEADER, 'image/avif', 'avif'],
  ])('recognises %s', (_name, data, mime, extension) => {
    expect(detectImageType(data)).toEqual({ mime, extension });
  });

  it.each([
    ['empty', Buffer.alloc(0)],
    ['html', Buffer.from('<!doctype html><script>alert(1)</script>')],
    ['pdf', Buffer.from('%PDF-1.7\n')],
    ['truncated png', PNG_1X1.subarray(0, 4)],
    ['mp4', Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42', 'latin1')])],
  ])('rejects %s', (_name, data) => {
    expect(detectImageType(data)).toBeNull();
  });
});
