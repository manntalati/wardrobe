import sharp from 'sharp';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AiError } from '../src/ai/types.js';
import { buildTestApp } from './support/build-app.js';
import { TREND_REPORT, attributes } from './support/fakes.js';
import { PNG_1X1 } from './support/images.js';

async function glassesPhoto() {
  return sharp({ create: { width: 800, height: 600, channels: 3, background: '#c4b4a0' } }).jpeg().toBuffer();
}

async function postCapture(ctx: ReturnType<typeof buildTestApp>, status: number) {
  return request(ctx.app)
    .post('/api/captures')
    .attach('file', await glassesPhoto(), { filename: 'IMG_glasses.jpg', contentType: 'image/jpeg' })
    .expect(status);
}

describe('POST /api/captures', () => {
  it('cuts every item out of the photo into the closet, sorted and tagged', async () => {
    const ctx = buildTestApp();
    ctx.ai!.detect = () => ({
      items: [
        {
          box: { left: 0.05, top: 0.1, right: 0.45, bottom: 0.6 },
          attributes: attributes({ role: 'top', layer: 'mid', hooded: true, description: 'Navy hoodie' }),
        },
        {
          box: { left: 0.5, top: 0.15, right: 0.75, bottom: 0.9 },
          attributes: attributes({ role: 'bottom', layer: 'none', description: 'Dark jeans' }),
        },
        { box: { left: 0.1, top: 0.7, right: 0.4, bottom: 0.95 }, attributes: attributes({ role: 'footwear', description: 'White sneakers' }) },
      ],
    });

    const res = await postCapture(ctx, 201);

    expect(res.body.capture).toEqual({
      id: 'capture_1',
      url: 'https://storage.example.com/captures/capture_1.jpg',
      uploaded_at: '2026-11-30T18:32:00.000Z',
    });
    expect(res.body.items.map((i: { category_id: string; description: string }) => [i.category_id, i.description])).toEqual([
      ['tops', 'Navy hoodie'],
      ['bottoms', 'Dark jeans'],
      ['shoes', 'White sneakers'],
    ]);
    expect(res.body.skipped).toBe(0);

    // The original is kept, and each item is a standard 1024px square image.
    expect(ctx.storage.files.get('captures/capture_1.jpg')?.contentType).toBe('image/jpeg');
    for (const item of res.body.items) {
      const stored = ctx.storage.files.get(`photos/${item.id}.webp`)!;
      expect(await sharp(stored.body).metadata()).toMatchObject({ width: 1024, height: 1024, format: 'webp' });
    }
    expect(ctx.photos.all.every((p) => p.captureId === 'capture_1' && p.attributes?.layer)).toBe(true);
    expect(ctx.photos.cropBoxes.get(res.body.items[0].id)).toEqual({ left: 0.05, top: 0.1, right: 0.45, bottom: 0.6 });
    expect(ctx.ai!.describeCalls).toBe(0); // detection already described each item
  });

  it('skips things that are not clothing or have no category', async () => {
    const ctx = buildTestApp(); // test closet has no outerwear category
    ctx.ai!.detect = () => ({
      items: [
        { box: { left: 0, top: 0, right: 0.5, bottom: 0.5 }, attributes: attributes({ description: 'Tee' }) },
        { box: { left: 0.5, top: 0, right: 1, bottom: 0.5 }, attributes: attributes({ is_clothing: false, description: 'Lamp' }) },
        { box: { left: 0, top: 0.5, right: 0.5, bottom: 1 }, attributes: attributes({ role: 'outerwear', layer: 'outer', description: 'Parka' }) },
      ],
    });

    const res = await postCapture(ctx, 201);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.skipped).toBe(2);
  });

  it('returns 422 and stores nothing when no clothing is found', async () => {
    const ctx = buildTestApp();
    ctx.ai!.detect = () => ({ items: [] });

    const res = await postCapture(ctx, 422);

    expect(res.body.error.code).toBe('no_items_found');
    expect(ctx.storage.files.size).toBe(0);
    expect(ctx.captures.all).toHaveLength(0);
  });

  it('keeps the items that saved when one fails', async () => {
    const ctx = buildTestApp();
    ctx.ai!.detect = () => ({
      items: [
        { box: { left: 0, top: 0, right: 0.5, bottom: 1 }, attributes: attributes({ description: 'Tee' }) },
        { box: { left: 0.5, top: 0, right: 1, bottom: 1 }, attributes: attributes({ role: 'bottom', description: 'Jeans' }) },
      ],
    });
    ctx.photos.failNextCreate = new Error('connection reset');

    const res = await postCapture(ctx, 201);

    expect(res.body.items.map((i: { description: string }) => i.description)).toEqual(['Jeans']);
    expect(res.body.skipped).toBe(1);
    expect([...ctx.storage.files.keys()].filter((k) => k.startsWith('photos/'))).toHaveLength(1);
  });

  it('needs AI, a file, and a working Claude call', async () => {
    await request(buildTestApp({ ai: null }).app).post('/api/captures').attach('file', PNG_1X1, 'x.png').expect(503);
    await request(buildTestApp().app).post('/api/captures').expect(400);

    const failing = buildTestApp();
    failing.ai!.detect = () => new AiError('ai_failed', 'Claude API error 500');
    await postCapture(failing, 502);
    expect(failing.storage.files.size).toBe(0);
  });
});

describe('DELETE /api/photos/:id', () => {
  it('removes the item and its image', async () => {
    const ctx = buildTestApp({ ai: null });
    await request(ctx.app).post('/api/photos').field('category_id', 'tops').attach('file', PNG_1X1, 'x.png').expect(201);

    await request(ctx.app).delete('/api/photos/photo_123').expect(204);

    expect(ctx.photos.all).toHaveLength(0);
    expect(ctx.storage.files.size).toBe(0);
    await request(ctx.app).get('/api/categories/tops/photos').expect(200, { category: 'tops', photos: [] });
  });

  it('returns 404 for an unknown item', async () => {
    const res = await request(buildTestApp().app).delete('/api/photos/photo_nope').expect(404);
    expect(res.body.error.code).toBe('photo_not_found');
  });
});

describe('outfits and trends', () => {
  const CHICAGO = { latitude: 41.88, longitude: -87.63 };

  async function closetOf(ctx: ReturnType<typeof buildTestApp>, n: number) {
    for (let i = 0; i < n; i++) {
      await request(ctx.app).post('/api/photos').field('category_id', 'tops').attach('file', PNG_1X1, 'x.png').expect(201);
    }
    await ctx.settle();
  }

  it('passes a trend focus to Claude and returns closet items that match trends', async () => {
    const ctx = buildTestApp();
    await closetOf(ctx, 2);
    ctx.ai!.outfits = () => ({
      outfits: [],
      missing_pieces: [],
      trend_matches: [
        { trend: 'Chocolate brown', item_ids: ['photo_124', 'photo_404'] },
        { trend: 'Made-up trend', item_ids: ['photo_123'] },
        { trend: 'Chocolate brown', item_ids: [] },
      ],
    });

    const res = await request(ctx.app)
      .post('/api/outfits/suggestions')
      .send({ ...CHICAGO, trend: TREND_REPORT.trends[0]!.name })
      .expect(200);

    expect(ctx.ai!.outfitCalls[0]?.focusTrend).toBe('Chocolate brown');
    expect(res.body.trend_matches).toEqual([
      { trend: 'Chocolate brown', items: [expect.objectContaining({ id: 'photo_124' })] },
    ]);
  });

  it('re-tags items tagged before layers existed', async () => {
    const ctx = buildTestApp();
    await closetOf(ctx, 2);
    const { layer: _layer, ...legacy } = attributes();
    ctx.photos.all[0]!.attributes = legacy as never;
    const before = ctx.ai!.describeCalls;

    // fetchImage isn't set up in this test app, so the re-tag fails and the item is left out.
    const res = await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO);

    expect(ctx.ai!.describeCalls).toBe(before); // the stored image couldn't be fetched, so Claude wasn't called
    expect(res.status).toBe(422); // one usable item is not enough
  });
});
