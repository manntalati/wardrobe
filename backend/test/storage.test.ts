import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalFileStorage } from '../src/storage/local.storage.js';
import { S3FileStorage } from '../src/storage/s3.storage.js';
import { PNG_1X1 } from './support/images.js';

describe('S3FileStorage', () => {
  it('uploads with the content type and returns the public URL', async () => {
    const send = vi.fn().mockResolvedValue({});
    const storage = new S3FileStorage({ send } as never, {
      bucket: 'closet',
      publicBaseUrl: 'https://cdn.example.com',
    });

    const result = await storage.put({ key: 'photos/photo_1.png', body: PNG_1X1, contentType: 'image/png' });

    expect(result).toEqual({ url: 'https://cdn.example.com/photos/photo_1.png' });
    const command = send.mock.calls[0]?.[0];
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: 'closet',
      Key: 'photos/photo_1.png',
      Body: PNG_1X1,
      ContentType: 'image/png',
    });
  });

  it('deletes by key', async () => {
    const send = vi.fn().mockResolvedValue({});
    const storage = new S3FileStorage({ send } as never, { bucket: 'closet', publicBaseUrl: 'https://x' });

    await storage.delete('photos/photo_1.png');

    const command = send.mock.calls[0]?.[0];
    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input).toEqual({ Bucket: 'closet', Key: 'photos/photo_1.png' });
  });
});

describe('LocalFileStorage', () => {
  let dir: string | undefined;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('writes files under the upload dir and returns an /uploads URL', async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'wardrobe-uploads-'));
    const storage = new LocalFileStorage(dir, 'http://localhost:4000');

    const { url } = await storage.put({ key: 'photos/photo_1.png', body: PNG_1X1, contentType: 'image/png' });

    expect(url).toBe('http://localhost:4000/uploads/photos/photo_1.png');
    expect(await readFile(path.join(dir, 'photos/photo_1.png'))).toEqual(PNG_1X1);

    await storage.delete('photos/photo_1.png');
    await expect(readFile(path.join(dir, 'photos/photo_1.png'))).rejects.toThrow();
  });

  it('refuses keys that could escape the upload dir', async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'wardrobe-uploads-'));
    const storage = new LocalFileStorage(dir, 'http://localhost:4000');

    await expect(
      storage.put({ key: '../escape.png', body: PNG_1X1, contentType: 'image/png' }),
    ).rejects.toThrow(/unsafe/);
  });
});
