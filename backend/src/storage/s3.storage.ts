import { DeleteObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import type { FileStorage, PutFileInput } from './types.js';

export interface S3FileStorageOptions {
  bucket: string;
  /** Base URL the bucket's objects are publicly readable from (bucket URL, CloudFront, R2 public URL...). */
  publicBaseUrl: string;
}

export class S3FileStorage implements FileStorage {
  constructor(
    private readonly client: Pick<S3Client, 'send'>,
    private readonly options: S3FileStorageOptions,
  ) {}

  async put({ key, body, contentType }: PutFileInput): Promise<{ url: string }> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        // Keys contain a random id and are never overwritten, so they can be cached forever.
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
    return { url: `${this.options.publicBaseUrl}/${encodeKey(key)}` };
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.options.bucket, Key: key }));
  }
}

function encodeKey(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/');
}
