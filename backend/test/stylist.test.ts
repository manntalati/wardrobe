import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AiError } from '../src/ai/types.js';
import { buildTestApp } from './support/build-app.js';
import { FakeAiClient, attributes } from './support/fakes.js';
import { PNG_1X1 } from './support/images.js';

const CHICAGO = { latitude: 41.88, longitude: -87.63 };

/** Uploads photos through the API and waits for their background tagging. */
async function seedCloset(ctx: ReturnType<typeof buildTestApp>, categoryIds: string[]) {
  for (const categoryId of categoryIds) {
    await request(ctx.app)
      .post('/api/photos')
      .field('category_id', categoryId)
      .attach('file', PNG_1X1, { filename: 'x.png', contentType: 'image/png' })
      .expect(201);
  }
  await ctx.settle();
}

describe('tagging on upload', () => {
  it('describes each uploaded photo and shows the description in listings', async () => {
    const ctx = buildTestApp();
    ctx.ai!.describe = () => attributes({ description: 'Rust cotton crew-neck tee' });

    await seedCloset(ctx, ['tops']);
    const res = await request(ctx.app).get('/api/categories/tops/photos').expect(200);

    expect(res.body.photos[0].description).toBe('Rust cotton crew-neck tee');
    expect(ctx.photos.all[0]?.attributes?.item_type).toBe('t-shirt');
  });

  it('still accepts the upload when tagging fails', async () => {
    const ctx = buildTestApp();
    ctx.ai!.describe = () => new AiError('ai_failed', 'boom');

    await seedCloset(ctx, ['tops']);

    expect(ctx.photos.all).toHaveLength(1);
    expect(ctx.photos.all[0]?.attributes).toBeNull();
  });
});

describe('POST /api/outfits/suggestions', () => {
  it('builds outfits from tagged closet items for the weather', async () => {
    const ctx = buildTestApp();
    await seedCloset(ctx, ['tops', 'bottoms']);

    const res = await request(ctx.app)
      .post('/api/outfits/suggestions')
      .send({ ...CHICAGO, occasion: 'work', notes: 'Lots of walking' })
      .expect(200);

    expect(res.body.outfits).toEqual([
      {
        title: 'Easy layers',
        layers: [
          {
            slot: 'base',
            item: expect.objectContaining({ id: 'photo_124', category_id: 'bottoms', description: 'White cotton tee', layer: 'base' }),
          },
          { slot: 'mid', item: expect.objectContaining({ id: 'photo_123', category_id: 'tops' }) },
        ],
        one_piece: null,
        bottom: null,
        footwear: null,
        accessories: [],
        warmth: { score: 2, target: 7, fit: 'too_cool' },
        warnings: ['No bottom in this outfit.', 'Probably not warm enough for the coldest part of the day.'],
        why_it_works: 'Light layers for a mild day.',
        trend_connection: '',
        styling_tip: 'Half-tuck the tee.',
      },
    ]);
    // Chicago: feels like -1°C at the coldest, dry.
    expect(res.body.layer_plan).toEqual({
      layer_count: 3,
      layers: ['base', 'mid', 'outer'],
      carry_layer: false,
      wet: false,
      coldest_c: -1,
      coldest_f: 31,
      warmest_c: 4,
      warmest_f: 39,
      accessories: ['beanie', 'scarf', 'gloves'],
    });
    expect(res.body.trend_matches).toEqual([]);
    expect(res.body.weather.current).toMatchObject({ temperature_c: 3, temperature_f: 38, conditions: 'Overcast' });
    expect(res.body.weather.today).toMatchObject({ high_f: 39, low_f: 31 });
    expect(res.body.trends).toMatchObject({ season: 'Winter 2026–27', summary: 'Soft tailoring and warm neutrals.' });

    const [call] = ctx.ai!.outfitCalls;
    expect(call?.occasion).toBe('Work in an office');
    expect(call?.notes).toBe('Lots of walking');
    expect(call?.layerPlan.layerCount).toBe(3);
    expect(call?.focusTrend).toBeNull();
    expect(call?.items.map((item) => item.id).sort()).toEqual(['photo_123', 'photo_124']);
    expect(ctx.ai!.trendCalls).toEqual([
      { seasonLabel: 'Fall 2026', hemisphere: 'northern', today: '2026-11-30' },
    ]);
  });

  it('keeps only trend sources that came from search results', async () => {
    const ctx = buildTestApp();
    await seedCloset(ctx, ['tops', 'bottoms']);

    const res = await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(200);

    expect(res.body.trends.trends[0].source_urls).toEqual(['https://vogue.example.com/trends']);
  });

  it('researches trends once per season and reuses them', async () => {
    const ctx = buildTestApp();
    await seedCloset(ctx, ['tops', 'bottoms']);

    await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(200);
    await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(200);

    expect(ctx.ai!.trendCalls).toHaveLength(1);
    expect(ctx.ai!.outfitCalls).toHaveLength(2);
  });

  it('carries on without trends when trend research fails', async () => {
    const ctx = buildTestApp();
    ctx.ai!.trends = () => new AiError('ai_failed', 'search failed');
    await seedCloset(ctx, ['tops', 'bottoms']);

    const res = await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(200);

    expect(res.body.trends).toBeNull();
    expect(ctx.ai!.outfitCalls[0]?.trends).toBeNull();
  });

  it('drops item ids Claude made up, and outfits left with no real items', async () => {
    const ctx = buildTestApp();
    ctx.ai!.outfits = () => ({
      outfits: [
        {
          title: 'Real',
          pieces: [
            { item_id: 'photo_123', slot: 'base' },
            { item_id: 'photo_999', slot: 'bottom' },
            { item_id: 'photo_123', slot: 'mid' },
          ],
          why_it_works: '',
          trend_connection: '',
          styling_tip: '',
        },
        { title: 'Imaginary', pieces: [{ item_id: 'photo_999', slot: 'base' }], why_it_works: '', trend_connection: '', styling_tip: '' },
      ],
      missing_pieces: ['A warm coat'],
      trend_matches: [],
    });
    await seedCloset(ctx, ['tops', 'bottoms']);

    const res = await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(200);

    expect(res.body.outfits.map((o: { title: string }) => o.title)).toEqual(['Real']);
    expect(res.body.outfits[0].layers.map((l: { item: { id: string } }) => l.item.id)).toEqual(['photo_123']);
    expect(res.body.missing_pieces).toEqual(['A warm coat']);
  });

  it('tags photos that were never tagged before suggesting', async () => {
    const ctx = buildTestApp({ ai: null });
    await seedCloset(ctx, ['tops', 'bottoms']); // uploaded while AI was off

    const ai = new FakeAiClient();
    const withAi = buildTestApp({ ai, fetchImage: async () => PNG_1X1 });
    withAi.photos.all.push(...ctx.photos.all);

    const res = await request(withAi.app).post('/api/outfits/suggestions').send(CHICAGO).expect(200);

    expect(ai.describeCalls).toBe(2);
    expect(res.body.skipped_items).toBe(0);
    expect(withAi.photos.all.every((photo) => photo.attributes !== null)).toBe(true);
  });

  it('leaves out photos that are not clothing', async () => {
    const ctx = buildTestApp();
    ctx.ai!.describe = (i) => attributes({ is_clothing: i !== 2 });
    await seedCloset(ctx, ['tops', 'bottoms', 'shoes']);

    const res = await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(200);

    expect(ctx.ai!.outfitCalls[0]?.items).toHaveLength(2);
    expect(res.body.skipped_items).toBe(1);
  });

  it('returns 422 when the closet has too few items', async () => {
    const ctx = buildTestApp();
    await seedCloset(ctx, ['tops']);

    const res = await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(422);

    expect(res.body.error.code).toBe('not_enough_items');
  });

  it('returns 503 when no Anthropic key is configured', async () => {
    const ctx = buildTestApp({ ai: null });

    const res = await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(503);

    expect(res.body.error.code).toBe('ai_not_configured');
  });

  it('returns 502 when Claude declines', async () => {
    const ctx = buildTestApp();
    ctx.ai!.outfits = () => new AiError('ai_refused', 'Claude declined this request');
    await seedCloset(ctx, ['tops', 'bottoms']);

    const res = await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(502);

    expect(res.body.error).toEqual({ code: 'ai_refused', message: 'Claude declined this request' });
  });

  it.each([
    [{ latitude: 91, longitude: 0 }, 'latitude'],
    [{ longitude: 0 }, 'latitude'],
    [{ ...CHICAGO, occasion: 'brunch' }, 'occasion'],
    [{ ...CHICAGO, notes: 'x'.repeat(301) }, 'notes'],
  ])('rejects %j with 400', async (body, field) => {
    const ctx = buildTestApp();

    const res = await request(ctx.app).post('/api/outfits/suggestions').send(body).expect(400);

    expect(res.body.error.code).toBe('invalid_request');
    expect(res.body.error.message).toMatch(new RegExp(`^${field}:`));
  });

  it('rate-limits suggestion requests per client', async () => {
    const ctx = buildTestApp({ aiRequestsPerHour: 1 });
    await seedCloset(ctx, ['tops', 'bottoms']);

    await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(200);
    const res = await request(ctx.app).post('/api/outfits/suggestions').send(CHICAGO).expect(429);

    expect(res.body.error.code).toBe('rate_limited');
  });
});

describe('POST /api/shopping/suggestions', () => {
  it('suggests pieces, keeping only links found by web search', async () => {
    const ctx = buildTestApp();
    ctx.ai!.shopping = () => ({
      plan: {
        suggestions: [
          {
            name: 'Camel wool overcoat',
            category_id: 'outerwear',
            why: 'Nothing warm enough for Chicago winters.',
            pairs_with_item_ids: ['photo_123', 'photo_404'],
            price_range: '$150–300',
            links: [
              { title: 'Wool coat', url: 'https://shop.example.com/coat#reviews', retailer: 'Shop', price: '$199' },
              { title: 'Guessed', url: 'https://shop.example.com/made-up-coat', retailer: 'Shop', price: '' },
            ],
          },
        ],
      },
      sourceUrls: ['https://shop.example.com/coat'],
    });
    await seedCloset(ctx, ['tops']);

    const res = await request(ctx.app)
      .post('/api/shopping/suggestions')
      .send({ ...CHICAGO, budget: '150_300', country: 'United States' })
      .expect(200);

    expect(res.body.suggestions).toEqual([
      {
        name: 'Camel wool overcoat',
        category_id: null, // "outerwear" isn't one of this closet's categories
        why: 'Nothing warm enough for Chicago winters.',
        price_range: '$150–300',
        pairs_with: [expect.objectContaining({ id: 'photo_123' })],
        links: [
          { title: 'Wool coat', url: 'https://shop.example.com/coat#reviews', retailer: 'Shop', price: '$199' },
        ],
        search_url: 'https://www.google.com/search?tbm=shop&q=Camel%20wool%20overcoat',
      },
    ]);
    const [call] = ctx.ai!.shoppingCalls;
    expect(call?.budget).toBe('$150–300 (or the local equivalent)');
    expect(call?.country).toBe('United States');
    expect(call?.weather?.current.conditions).toBe('Overcast');
    expect(call?.seasonLabel).toBe('Fall 2026');
  });

  it('works without a location', async () => {
    const ctx = buildTestApp();
    await seedCloset(ctx, ['tops']);

    const res = await request(ctx.app).post('/api/shopping/suggestions').send({}).expect(200);

    expect(res.body.weather).toBeNull();
    expect(ctx.weather.calls).toBe(0);
    expect(ctx.ai!.shoppingCalls[0]?.budget).toBeNull();
  });

  it('requires latitude and longitude together', async () => {
    const ctx = buildTestApp();

    const res = await request(ctx.app).post('/api/shopping/suggestions').send({ latitude: 40 }).expect(400);

    expect(res.body.error.message).toMatch(/both latitude and longitude/);
  });
});

describe('weather and places', () => {
  it('returns the weather in both units', async () => {
    const ctx = buildTestApp();

    const res = await request(ctx.app).get('/api/weather').query(CHICAGO).expect(200);

    expect(res.body).toMatchObject({
      timezone: 'America/Chicago',
      current: { temperature_c: 3, temperature_f: 38, feels_like_f: 31, wind_kph: 9, wind_mph: 6 },
      today: { conditions: 'Overcast', high_c: 4, low_c: -1, precipitation_chance_pct: 10 },
    });
  });

  it('validates coordinates', async () => {
    const ctx = buildTestApp();

    await request(ctx.app).get('/api/weather').query({ latitude: 'abc', longitude: 0 }).expect(400);
  });

  it('searches places', async () => {
    const ctx = buildTestApp();

    const res = await request(ctx.app).get('/api/locations').query({ query: 'Chicago' }).expect(200);

    expect(res.body.locations).toEqual([
      {
        name: 'Chicago',
        region: 'Illinois',
        country: 'United States',
        country_code: 'US',
        latitude: 41.85,
        longitude: -87.65,
      },
    ]);
  });
});

describe('automatic categories (category_id=auto)', () => {
  const upload = (ctx: ReturnType<typeof buildTestApp>) =>
    request(ctx.app)
      .post('/api/photos')
      .field('category_id', 'auto')
      .attach('file', PNG_1X1, { filename: 'glasses.jpg', contentType: 'image/png' });

  it('files the photo under the category Claude recognises, already tagged', async () => {
    const ctx = buildTestApp();
    ctx.ai!.describe = () => attributes({ role: 'footwear', item_type: 'sneakers', description: 'White leather sneakers' });

    const res = await upload(ctx).expect(201);

    expect(res.body).toMatchObject({ category_id: 'shoes', description: 'White leather sneakers' });
    expect(ctx.photos.all[0]).toMatchObject({ categoryId: 'shoes', description: 'White leather sneakers' });
    await ctx.settle();
    expect(ctx.ai!.describeCalls).toBe(1); // no second, background tagging run
  });

  it('rejects photos that are not clothing without storing them', async () => {
    const ctx = buildTestApp();
    ctx.ai!.describe = () => attributes({ is_clothing: false });

    const res = await upload(ctx).expect(422);

    expect(res.body.error.code).toBe('not_clothing');
    expect(ctx.storage.files.size).toBe(0);
    expect(ctx.photos.all).toHaveLength(0);
  });

  it('asks for a category when the item has no matching one', async () => {
    const ctx = buildTestApp(); // the test closet has no "outerwear" category
    ctx.ai!.describe = () => attributes({ role: 'outerwear', item_type: 'parka' });

    const res = await upload(ctx).expect(422);

    expect(res.body.error).toEqual({
      code: 'category_undetected',
      message: 'Couldn’t match this parka to a category. Choose one instead.',
    });
    expect(ctx.storage.files.size).toBe(0);
  });

  it('needs AI to be configured', async () => {
    const ctx = buildTestApp({ ai: null });

    const res = await upload(ctx).expect(503);

    expect(res.body.error.code).toBe('ai_not_configured');
  });

  it('reports Claude failures without storing anything', async () => {
    const ctx = buildTestApp();
    ctx.ai!.describe = () => new AiError('ai_failed', 'Claude API error 500');

    await upload(ctx).expect(502);

    expect(ctx.storage.files.size).toBe(0);
  });
});

describe('GET /api/config', () => {
  it('tells the app whether AI features are on', async () => {
    await request(buildTestApp().app).get('/api/config').expect(200, { ai_enabled: true, max_upload_bytes: 1048576 });
    await request(buildTestApp({ ai: null }).app).get('/api/config').expect(200, { ai_enabled: false, max_upload_bytes: 1048576 });
  });
});
