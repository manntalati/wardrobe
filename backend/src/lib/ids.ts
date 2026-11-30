import { randomBytes } from 'node:crypto';

/** e.g. "photo_3f9a1c2b7d4e8f01" — 64 random bits. */
export function newPhotoId(): string {
  return `photo_${randomBytes(8).toString('hex')}`;
}

export function newTrendReportId(): string {
  return `trend_${randomBytes(8).toString('hex')}`;
}

export function newCaptureId(): string {
  return `capture_${randomBytes(8).toString('hex')}`;
}
