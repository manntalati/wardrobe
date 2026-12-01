import { describe, expect, it, vi } from 'vitest';
import { prepareForUpload } from './prepare-upload';

describe('prepareForUpload', () => {
  it('leaves formats it does not re-encode untouched', async () => {
    const gif = new File(['gif'], 'a.gif', { type: 'image/gif' });
    expect(await prepareForUpload(gif)).toBe(gif);
  });

  it('uploads the original when the browser cannot decode the photo', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('unsupported')));
    const heic = new File(['heic'], 'IMG_1.HEIC', { type: 'image/heic' });

    expect(await prepareForUpload(heic)).toBe(heic);
  });

  it('keeps small JPEGs as they are', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 1200, height: 1600, close }));
    const jpeg = new File(['x'.repeat(1000)], 'small.jpg', { type: 'image/jpeg' });

    expect(await prepareForUpload(jpeg)).toBe(jpeg);
    expect(close).toHaveBeenCalled();
  });
});
