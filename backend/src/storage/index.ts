import { S3Client } from '@aws-sdk/client-s3';
import type { StorageConfig } from '../config.js';
import { LocalFileStorage } from './local.storage.js';
import { S3FileStorage } from './s3.storage.js';
import type { FileStorage } from './types.js';

export function createFileStorage(config: StorageConfig): FileStorage {
  if (config.driver === 's3') {
    const client = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: config.forcePathStyle,
    });
    return new S3FileStorage(client, { bucket: config.bucket, publicBaseUrl: config.publicBaseUrl });
  }
  return new LocalFileStorage(config.uploadDir, config.publicBaseUrl);
}
