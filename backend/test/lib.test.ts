import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { mapWithConcurrency } from '../src/lib/concurrency.js';
import { prepareImageForAi } from '../src/lib/images.js';
import { seasonAt } from '../src/lib/season.js';
import { filterToKnownUrls, normalizeUrl } from '../src/lib/urls.js';
import { PNG_1X1 } from './support/images.js';

describe('seasonAt', () => {
  it.each([
    ['2026-11-30', 41.9, '2026-fall-northern', 'Fall 2026'],
    ['2026-12-01', 41.9, '2026-winter-northern', 'Winter 2026–27'],
    ['2027-02-15', 41.9, '2026-winter-northern', 'Winter 2026–27'],
    ['2027-03-01', 41.9, '2027-spring-northern', 'Spring 2027'],
    ['2026-07-04', 41.9, '2026-summer-northern', 'Summer 2026'],
    ['2026-07-04', -33.9, '2026-winter-southern', 'Winter 2026'],
    ['2027-01-10', -33.9, '2026-summer-southern', 'Summer 2026–27'],
  ])('%s at latitude %d is %s', (date, latitude, key, label) => {
    expect(seasonAt(new Date(`${date}T12:00:00Z`), latitude)).toMatchObject({ key, label });
  });
});

describe('URL filtering', () => {
  it('normalises host case, fragments and trailing slashes', () => {
    expect(normalizeUrl('https://Shop.Example.com/coat/#size')).toBe('https://shop.example.com/coat');
    expect(normalizeUrl('https://shop.example.com/?q=coat')).toBe('https://shop.example.com/?q=coat');
  });

  it('rejects non-web URLs', () => {
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('not a url')).toBeNull();
  });

  it('keeps only candidates that match a known URL', () => {
    expect(
      filterToKnownUrls(
        ['https://a.example.com/x/', 'https://a.example.com/y', 'https://a.example.com/x?ref=1'],
        ['https://A.example.com/x'],
      ),
    ).toEqual(['https://a.example.com/x/']);
  });
});

describe('prepareImageForAi', () => {
  it('converts to JPEG and caps the long edge at 1568px', async () => {
    const big = await sharp({
      create: { width: 3000, height: 2000, channels: 4, background: { r: 200, g: 100, b: 50, alpha: 0.5 } },
    })
      .png()
      .toBuffer();

    const out = await sharp(await prepareImageForAi(big)).metadata();

    expect(out).toMatchObject({ format: 'jpeg', width: 1568, height: 1045 });
  });

  it('leaves small images at their size', async () => {
    const out = await sharp(await prepareImageForAi(PNG_1X1)).metadata();
    expect(out).toMatchObject({ format: 'jpeg', width: 1, height: 1 });
  });
});

describe('mapWithConcurrency', () => {
  it('keeps order and never exceeds the limit', async () => {
    let running = 0;
    let peak = 0;
    const results = await mapWithConcurrency([5, 1, 4, 2, 3], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, n));
      running--;
      return n * 10;
    });
    expect(results).toEqual([50, 10, 40, 20, 30]);
    expect(peak).toBe(2);
  });
});
