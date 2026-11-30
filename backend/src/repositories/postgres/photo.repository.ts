import type { ClothingAttributes, Photo } from '../../domain.js';
import type { NewPhoto, PhotoRepository } from '../types.js';
import type { Queryable } from './queryable.js';

interface PhotoRow {
  photo_id: string;
  category_id: string;
  url: string;
  uploaded_at: Date;
  description: string | null;
  attributes: ClothingAttributes | null;
}

const COLUMNS = 'photo_id, category_id, url, uploaded_at, description, attributes';

export class PgPhotoRepository implements PhotoRepository {
  constructor(private readonly db: Queryable) {}

  async create(photo: NewPhoto): Promise<Photo> {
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

  async listAll(): Promise<Photo[]> {
    const { rows } = await this.db.query<PhotoRow>(
      `SELECT ${COLUMNS} FROM photos ORDER BY uploaded_at DESC, photo_id DESC`,
    );
    return rows.map(toPhoto);
  }

  async saveAttributes(
    id: string,
    tagging: { description: string; attributes: ClothingAttributes; taggedAt: Date },
  ): Promise<void> {
    await this.db.query(
      'UPDATE photos SET description = $2, attributes = $3, tagged_at = $4 WHERE photo_id = $1',
      [id, tagging.description, JSON.stringify(tagging.attributes), tagging.taggedAt],
    );
  }
}

function toPhoto(row: PhotoRow): Photo {
  return {
    id: row.photo_id,
    categoryId: row.category_id,
    url: row.url,
    uploadedAt: row.uploaded_at,
    description: row.description,
    attributes: row.attributes,
  };
}
