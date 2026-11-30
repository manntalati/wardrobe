/**
 * Runs the migrations and Postgres repositories against a real database.
 * Skipped unless TEST_DATABASE_URL is set. Each run works in a throwaway schema,
 * so it is safe to point at a development database.
 */
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/db/migrate.js';
import { PgCategoryRepository } from '../src/repositories/postgres/category.repository.js';
import { PgPhotoRepository } from '../src/repositories/postgres/photo.repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('Postgres repositories', () => {
  const schema = `test_${randomBytes(4).toString('hex')}`;
  let admin: pg.Pool;
  let pool: pg.Pool;
  let categories: PgCategoryRepository;
  let photos: PgPhotoRepository;

  beforeAll(async () => {
    admin = new pg.Pool({ connectionString: databaseUrl });
    await admin.query(`CREATE SCHEMA ${schema}`);
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrate(pool);
    categories = new PgCategoryRepository(pool);
    photos = new PgPhotoRepository(pool);
  });

  afterAll(async () => {
    await pool?.end();
    await admin?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin?.end();
  });

  it('is idempotent', async () => {
    expect(await migrate(pool)).toEqual([]);
  });

  it('seeds the default categories', async () => {
    const all = await categories.listWithPhotoCounts();
    expect(all.map((category) => category.id)).toEqual([
      'accessories',
      'bottoms',
      'dresses',
      'outerwear',
      'shoes',
      'tops',
    ]);
    expect(all.every((category) => category.photoCount === 0)).toBe(true);
  });

  it('finds a category by id', async () => {
    expect(await categories.findById('tops')).toMatchObject({ id: 'tops', name: 'Tops' });
    expect(await categories.findById('hats')).toBeNull();
  });

  it('creates photos and lists them newest first with counts', async () => {
    const older = { id: 'photo_a', categoryId: 'tops', url: 'https://x/a.png', uploadedAt: new Date('2026-11-30T10:00:00Z') };
    const newer = { id: 'photo_b', categoryId: 'tops', url: 'https://x/b.png', uploadedAt: new Date('2026-11-30T11:00:00Z') };
    const shoe = { id: 'photo_c', categoryId: 'shoes', url: 'https://x/c.png', uploadedAt: new Date('2026-11-30T12:00:00Z') };

    expect(await photos.create(older)).toEqual(older);
    await photos.create(newer);
    await photos.create(shoe);

    expect(await photos.listByCategoryId('tops')).toEqual([newer, older]);
    const counts = Object.fromEntries(
      (await categories.listWithPhotoCounts()).map((category) => [category.id, category.photoCount]),
    );
    expect(counts).toMatchObject({ tops: 2, shoes: 1, dresses: 0 });
  });

  it('rejects photos for a category that does not exist', async () => {
    await expect(
      photos.create({ id: 'photo_z', categoryId: 'hats', url: 'https://x/z.png', uploadedAt: new Date() }),
    ).rejects.toThrow(/foreign key/);
  });
});
