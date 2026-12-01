import type { Capture } from '../../domain.js';
import type { CaptureRepository } from '../types.js';
import type { Queryable } from './queryable.js';

export class PgCaptureRepository implements CaptureRepository {
  constructor(private readonly db: Queryable) {}

  async create(capture: Capture): Promise<void> {
    await this.db.query(
      'INSERT INTO captures (capture_id, url, storage_key, uploaded_at) VALUES ($1, $2, $3, $4)',
      [capture.id, capture.url, capture.storageKey, capture.uploadedAt],
    );
  }
}
