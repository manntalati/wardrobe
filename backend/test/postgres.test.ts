/**
 * Runs the migrations and Postgres repositories against a real database.
 * Skipped unless TEST_DATABASE_URL is set. Each run works in a throwaway schema,
 * so it is safe to point at a development database.
 */
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/db/migrate.js';
import { PgCaptureRepository } from '../src/repositories/postgres/capture.repository.js';
import { PgCategoryRepository } from '../src/repositories/postgres/category.repository.js';
import { PgPhotoRepository } from '../src/repositories/postgres/photo.repository.js';
import { PgTrendReportRepository } from '../src/repositories/postgres/trend-report.repository.js';
import { TREND_REPORT, attributes } from './support/fakes.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('Postgres repositories', () => {
  const schema = `test_${randomBytes(4).toString('hex')}`;
  let admin: pg.Pool;
  let pool: pg.Pool;
  let categories: PgCategoryRepository;
  let photos: PgPhotoRepository;
  let trendReports: PgTrendReportRepository;

  beforeAll(async () => {
    admin = new pg.Pool({ connectionString: databaseUrl });
    await admin.query(`CREATE SCHEMA ${schema}`);
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrate(pool);
    categories = new PgCategoryRepository(pool);
    photos = new PgPhotoRepository(pool);
    trendReports = new PgTrendReportRepository(pool);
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
    const untagged = { description: null, attributes: null, captureId: null };
    const older = { id: 'photo_a', categoryId: 'tops', url: 'https://x/a.png', uploadedAt: new Date('2026-11-30T10:00:00Z'), storageKey: 'photos/a.webp', ...untagged };
    const newer = { id: 'photo_b', categoryId: 'tops', url: 'https://x/b.png', uploadedAt: new Date('2026-11-30T11:00:00Z'), storageKey: 'photos/b.webp', ...untagged };
    const shoe = { id: 'photo_c', categoryId: 'shoes', url: 'https://x/c.png', uploadedAt: new Date('2026-11-30T12:00:00Z'), storageKey: 'photos/c.webp', ...untagged };

    expect(await photos.create(older)).toEqual(older);
    await photos.create(newer);
    await photos.create(shoe);

    expect(await photos.listByCategoryId('tops')).toEqual([newer, older]);
    const counts = Object.fromEntries(
      (await categories.listWithPhotoCounts()).map((category) => [category.id, category.photoCount]),
    );
    expect(counts).toMatchObject({ tops: 2, shoes: 1, dresses: 0 });
  });

  it('stores and returns AI attributes, and lists the whole closet', async () => {
    const tee = attributes({ description: 'Rust tee', colors: ['rust'] });

    await photos.saveAttributes('photo_a', { description: 'Rust tee', attributes: tee, taggedAt: new Date() });

    const all = await photos.listAll();
    expect(all.map((photo) => photo.id)).toEqual(['photo_c', 'photo_b', 'photo_a']);
    expect(all.find((photo) => photo.id === 'photo_a')).toMatchObject({ description: 'Rust tee', attributes: tee });
    expect(all.find((photo) => photo.id === 'photo_b')).toMatchObject({ description: null, attributes: null });
  });

  it('caches trend reports per season and finds the newest recent one', async () => {
    const base = { seasonKey: '2026-winter-northern', report: TREND_REPORT, sourceUrls: ['https://a.example.com'] };
    await trendReports.create({ ...base, id: 'trend_old', createdAt: new Date('2026-11-01T00:00:00Z') });
    await trendReports.create({ ...base, id: 'trend_new', createdAt: new Date('2026-11-29T00:00:00Z') });

    const found = await trendReports.findLatest('2026-winter-northern', new Date('2026-11-20T00:00:00Z'));

    expect(found).toEqual({ ...base, id: 'trend_new', createdAt: new Date('2026-11-29T00:00:00Z') });
    expect(await trendReports.findLatest('2026-winter-northern', new Date('2026-11-30T00:00:00Z'))).toBeNull();
    expect(await trendReports.findLatest('2026-summer-southern', new Date(0))).toBeNull();
  });

  it('stores captures and the items cut from them, and deletes items', async () => {
    const captures = new PgCaptureRepository(pool);
    await captures.create({ id: 'capture_x', url: 'https://x/c.jpg', storageKey: 'captures/x.jpg', uploadedAt: new Date('2026-11-30T09:00:00Z') });
    const box = { left: 0.1, top: 0.2, right: 0.5, bottom: 0.9 };

    const item = await photos.create({
      id: 'photo_cut',
      categoryId: 'shoes',
      url: 'https://x/cut.webp',
      uploadedAt: new Date('2026-11-30T09:00:00Z'),
      storageKey: 'photos/cut.webp',
      captureId: 'capture_x',
      cropBox: box,
    });

    expect(item).toMatchObject({ captureId: 'capture_x', storageKey: 'photos/cut.webp' });
    expect(await photos.findById('photo_cut')).toEqual(item);
    const { rows } = await pool.query('SELECT crop_box FROM photos WHERE photo_id = $1', ['photo_cut']);
    expect(rows[0].crop_box).toEqual(box);
    expect(await photos.delete('photo_cut')).toBe(true);
    expect(await photos.delete('photo_cut')).toBe(false);
    expect(await photos.findById('photo_cut')).toBeNull();
  });

  it('rejects photos for a category that does not exist', async () => {
    await expect(
      photos.create({ id: 'photo_z', categoryId: 'hats', url: 'https://x/z.png', uploadedAt: new Date(), storageKey: 'photos/z.webp' }),
    ).rejects.toThrow(/foreign key/);
  });
});
