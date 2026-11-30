import type { Photo } from '../../domain.js';
import type { PhotoRepository } from '../types.js';
import type { Queryable } from './queryable.js';

interface PhotoRow {
  photo_id: string;
  category_id: string;
  url: string;
  uploaded_at: Date;
}

const COLUMNS = 'photo_id, category_id, url, uploaded_at';

export class PgPhotoRepository implements PhotoRepository {
  constructor(private readonly db: Queryable) {}

  async create(photo: Photo): Promise<Photo> {
    const { rows } = await this.db.query<PhotoRow>(
      `INSERT INTO photos (photo_id, category_id, url, uploaded_at)
       VALUES ($1, $2, $3, $4)
       RETURNING ${COLUMNS}`,
      [photo.id, photo.categoryId, photo.url, photo.uploadedAt],
    );
    return toPhoto(rows[0]!);
  }

  async listByCategoryId(categoryId: string): Promise<Photo[]> {
    const { rows } = await this.db.query<PhotoRow>(
      `SELECT ${COLUMNS} FROM photos
        WHERE category_id = $1
        ORDER BY uploaded_at DESC, photo_id DESC`,
      [categoryId],
    );
    return rows.map(toPhoto);
  }
}

function toPhoto(row: PhotoRow): Photo {
  return {
    id: row.photo_id,
    categoryId: row.category_id,
    url: row.url,
    uploadedAt: row.uploaded_at,
  };
}
