import sharp from 'sharp';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp } from './support/build-app.js';
import { PNG_1X1 } from './support/images.js';

const UPLOADED_AT = new Date('2026-11-30T18:32:00Z');

describe('POST /api/photos', () => {
  it('stores the file and returns 201 with the photo', async () => {
    const { app, storage, photos } = buildTestApp({ now: () => UPLOADED_AT, ai: null });

    const res = await request(app)
      .post('/api/photos')
      .field('category_id', 'tops')
      .attach('file', PNG_1X1, { filename: 'shirt.png', contentType: 'image/png' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: 'photo_123',
      category_id: 'tops',
      url: 'https://storage.example.com/photos/photo_123.webp',
      uploaded_at: '2026-11-30T18:32:00.000Z',
      description: null,
    });
    expect(storage.files.get('photos/photo_123.webp')?.contentType).toBe('image/webp');
    expect(photos.all[0]).toMatchObject({ id: 'photo_123', storageKey: 'photos/photo_123.webp' });
  });

  it('stores every photo in the same square item format', async () => {
    const { app, storage } = buildTestApp({ ai: null });
    const wide = await sharp({ create: { width: 600, height: 200, channels: 3, background: '#335577' } }).jpeg().toBuffer();

    await request(app)
      .post('/api/photos')
      .field('category_id', 'tops')
      .attach('file', wide, { filename: 'scarf.png', contentType: 'image/png' })
      .expect(201);

    const stored = [...storage.files.values()][0]!;
    expect(stored.contentType).toBe('image/webp');
    expect(await sharp(stored.body).metadata()).toMatchObject({ format: 'webp', width: 1024, height: 1024 });
  });

  it('returns 400 when the file is missing', async () => {
    const { app } = buildTestApp();

    const res = await request(app).post('/api/photos').field('category_id', 'tops');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'file_missing', message: 'file is required' } });
  });

  it('returns 400 when the body is not multipart at all', async () => {
    const { app } = buildTestApp();

    const res = await request(app).post('/api/photos').send({ category_id: 'tops' });

    expect(res.status).toBe(400);
  });

  it('returns 400 when category_id is missing', async () => {
    const { app, storage } = buildTestApp();

    const res = await request(app)
      .post('/api/photos')
      .attach('file', PNG_1X1, { filename: 'shirt.png', contentType: 'image/png' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('category_id_missing');
    expect(storage.files.size).toBe(0);
  });

  it('returns 404 when the category does not exist, without storing anything', async () => {
    const { app, storage } = buildTestApp();

    const res = await request(app)
      .post('/api/photos')
      .field('category_id', 'hats')
      .attach('file', PNG_1X1, { filename: 'hat.png', contentType: 'image/png' });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'category_not_found', message: 'Category "hats" not found' } });
    expect(storage.files.size).toBe(0);
  });

  it('returns 400 for files that are not images', async () => {
    const { app } = buildTestApp();

    const res = await request(app)
      .post('/api/photos')
      .field('category_id', 'tops')
      .attach('file', Buffer.from('<html>not an image</html>'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('unsupported_file_type');
  });

  it('explains that HEIC photos need converting', async () => {
    const { app } = buildTestApp({ ai: null });
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic', 'latin1'), Buffer.alloc(16)]);

    const res = await request(app)
      .post('/api/photos')
      .field('category_id', 'tops')
      .attach('file', heic, { filename: 'IMG_0001.HEIC', contentType: 'image/heic' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('heic_not_supported');
  });

  it('returns 400 for an empty file', async () => {
    const { app } = buildTestApp();

    const res = await request(app)
      .post('/api/photos')
      .field('category_id', 'tops')
      .attach('file', Buffer.alloc(0), { filename: 'empty.png', contentType: 'image/png' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('file_missing');
  });

  it('returns 413 when the file exceeds the size limit', async () => {
    const { app } = buildTestApp({ maxUploadBytes: 50 });

    const res = await request(app)
      .post('/api/photos')
      .field('category_id', 'tops')
      .attach('file', Buffer.concat([PNG_1X1, Buffer.alloc(100)]), {
        filename: 'big.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: { code: 'file_too_large', message: 'file must be at most 50 bytes' } });
  });

  it('returns 400 when the file is sent under another field name', async () => {
    const { app } = buildTestApp();

    const res = await request(app)
      .post('/api/photos')
      .field('category_id', 'tops')
      .attach('photo', PNG_1X1, { filename: 'shirt.png', contentType: 'image/png' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('unexpected_file_field');
  });

  it('returns 400 when more than one file is sent', async () => {
    const { app, storage } = buildTestApp();

    const res = await request(app)
      .post('/api/photos')
      .field('category_id', 'tops')
      .attach('file', PNG_1X1, { filename: 'a.png', contentType: 'image/png' })
      .attach('file', PNG_1X1, { filename: 'b.png', contentType: 'image/png' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('unexpected_file_field');
    expect(storage.files.size).toBe(0);
  });

  it('deletes the stored file if saving the row fails', async () => {
    const { app, storage, photos } = buildTestApp();
    photos.failNextCreate = new Error('connection reset');

    const res = await request(app)
      .post('/api/photos')
      .field('category_id', 'tops')
      .attach('file', PNG_1X1, { filename: 'shirt.png', contentType: 'image/png' });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'internal_error', message: 'Something went wrong' } });
    expect(storage.files.size).toBe(0);
  });
});

describe('GET /api/categories/:id/photos', () => {
  it('returns an empty list for a category with no photos', async () => {
    const { app } = buildTestApp();

    const res = await request(app).get('/api/categories/tops/photos');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ category: 'tops', photos: [] });
  });

  it('returns the category photos newest first', async () => {
    let clock = Date.parse('2026-11-30T18:00:00Z');
    const { app } = buildTestApp({ now: () => new Date((clock += 60_000)), ai: null });
    const upload = (categoryId: string) =>
      request(app)
        .post('/api/photos')
        .field('category_id', categoryId)
        .attach('file', PNG_1X1, { filename: 'x.png', contentType: 'image/png' })
        .expect(201);
    await upload('tops');
    await upload('shoes');
    await upload('tops');

    const res = await request(app).get('/api/categories/tops/photos');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      category: 'tops',
      photos: [
        {
          id: 'photo_125',
          url: 'https://storage.example.com/photos/photo_125.webp',
          uploaded_at: '2026-11-30T18:03:00.000Z',
          description: null,
        },
        {
          id: 'photo_123',
          url: 'https://storage.example.com/photos/photo_123.webp',
          uploaded_at: '2026-11-30T18:01:00.000Z',
          description: null,
        },
      ],
    });
  });

  it('returns 404 for an unknown category', async () => {
    const { app } = buildTestApp();

    const res = await request(app).get('/api/categories/hats/photos');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('category_not_found');
  });
});

describe('GET /api/categories', () => {
  it('lists categories with photo counts', async () => {
    const { app } = buildTestApp();
    await request(app)
      .post('/api/photos')
      .field('category_id', 'shoes')
      .attach('file', PNG_1X1, { filename: 'x.png', contentType: 'image/png' })
      .expect(201);

    const res = await request(app).get('/api/categories');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      categories: [
        { id: 'bottoms', name: 'Bottoms', photo_count: 0 },
        { id: 'shoes', name: 'Shoes', photo_count: 1 },
        { id: 'tops', name: 'Tops', photo_count: 0 },
      ],
    });
  });
});

describe('misc', () => {
  it('returns JSON 404 for unknown routes', async () => {
    const { app } = buildTestApp();

    const res = await request(app).get('/api/nope');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('route_not_found');
  });

  it('allows the configured frontend origin', async () => {
    const { app } = buildTestApp();

    const res = await request(app).get('/api/categories').set('Origin', 'http://localhost:5173');

    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('reports health', async () => {
    const { app } = buildTestApp();

    await request(app).get('/healthz').expect(200, { status: 'ok' });
  });
});
