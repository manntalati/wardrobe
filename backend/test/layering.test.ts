import { describe, expect, it } from 'vitest';
import type { ClothingAttributes } from '../src/ai/schemas.js';
import { assembleOutfit, planLayers, slotsFor, type LayerPlan } from '../src/stylist/layering.js';
import type { WeatherReport } from '../src/weather/open-meteo.js';
import { SAMPLE_WEATHER, attributes } from './support/fakes.js';

function weather(overrides: { lowC: number; feelsLikeC?: number; highC?: number; rainChance?: number; code?: number }): WeatherReport {
  return {
    ...SAMPLE_WEATHER,
    current: { ...SAMPLE_WEATHER.current, feelsLikeC: overrides.feelsLikeC ?? overrides.lowC + 2, weatherCode: overrides.code ?? 3 },
    today: {
      ...SAMPLE_WEATHER.today,
      lowC: overrides.lowC,
      highC: overrides.highC ?? overrides.lowC + 6,
      precipitationChancePct: overrides.rainChance ?? 0,
    },
  };
}

const item = (id: string, overrides: Partial<ClothingAttributes>) => ({
  id,
  attributes: attributes({ description: id, ...overrides }),
});

const TEE = item('tee', { role: 'top', layer: 'base', bulk: 'thin', warmth: 'light' });
const SHIRT = item('shirt', { role: 'top', layer: 'base', bulk: 'thin', warmth: 'light' });
const HOODIE = item('hoodie', { role: 'top', layer: 'mid', bulk: 'bulky', hooded: true, warmth: 'warm' });
const DENIM_JACKET = item('denim jacket', { role: 'outerwear', layer: 'outer', bulk: 'thin', warmth: 'medium' });
const PARKA = item('parka', { role: 'outerwear', layer: 'outer', bulk: 'bulky', warmth: 'very_warm', water_resistant: true });
const JEANS = item('jeans', { role: 'bottom', layer: 'none', warmth: 'medium' });
const DRESS = item('dress', { role: 'one_piece', layer: 'none', warmth: 'light' });
const BOOTS = item('boots', { role: 'footwear', layer: 'none' });
const SCARF = item('scarf', { role: 'accessory', layer: 'none' });
const CLOSET = new Map([TEE, SHIRT, HOODIE, DENIM_JACKET, PARKA, JEANS, DRESS, BOOTS, SCARF].map((i) => [i.id, i]));

const COLD: LayerPlan = planLayers(weather({ lowC: -3 }));
const MILD: LayerPlan = planLayers(weather({ lowC: 12, highC: 18 }));
const HOT: LayerPlan = planLayers(weather({ lowC: 24, highC: 32 }));

describe('planLayers', () => {
  it.each([
    [26, 1, ['base'], false],
    [18, 1, ['base'], true],
    [12, 2, ['base', 'mid'], false],
    [5, 3, ['base', 'mid', 'outer'], false],
    [-5, 3, ['base', 'mid', 'outer'], false],
  ])('at %d°C at the coldest wears %d layer(s)', (lowC, count, layers, carry) => {
    const plan = planLayers(weather({ lowC, feelsLikeC: lowC + 1 }));
    expect(plan).toMatchObject({ layerCount: count, layers, carryLayer: carry, wet: false });
  });

  it('uses the colder of the low and the current feels-like temperature', () => {
    expect(planLayers(weather({ lowC: 15, feelsLikeC: 7 })).coldestC).toBe(7);
  });

  it('adds a water-resistant outer layer on a wet day', () => {
    expect(planLayers(weather({ lowC: 24, rainChance: 70 }))).toMatchObject({ layerCount: 2, layers: ['base', 'outer'], wet: true });
    expect(planLayers(weather({ lowC: 12, code: 63 }))).toMatchObject({ layers: ['base', 'outer'], wet: true });
  });

  it('suggests cold-weather accessories when it is freezing', () => {
    expect(planLayers(weather({ lowC: -4 })).accessories).toEqual(['beanie', 'scarf', 'gloves']);
  });
});

describe('slotsFor', () => {
  it('lets a base top go over another top, and a mid layer be worn as the outer layer', () => {
    expect(slotsFor(TEE.attributes)).toEqual(['base', 'mid']);
    expect(slotsFor(HOODIE.attributes)).toEqual(['mid', 'outer']);
    expect(slotsFor(PARKA.attributes)).toEqual(['outer']);
    expect(slotsFor(JEANS.attributes)).toEqual(['bottom']);
  });
});

describe('assembleOutfit', () => {
  const pieces = (...entries: [string, string][]) => entries.map(([itemId, slot]) => ({ itemId, slot: slot as never }));

  it('orders top layers inner to outer and keeps the rest in their slots', () => {
    const outfit = assembleOutfit(
      pieces(['parka', 'outer'], ['tee', 'base'], ['hoodie', 'mid'], ['jeans', 'bottom'], ['boots', 'footwear'], ['scarf', 'accessory']),
      CLOSET,
      COLD,
      { closetHasFootwear: true },
    );

    expect(outfit.layers.map((l) => [l.slot, l.item.id])).toEqual([
      ['base', 'tee'],
      ['mid', 'hoodie'],
      ['outer', 'parka'],
    ]);
    expect(outfit.bottom?.id).toBe('jeans');
    expect(outfit.footwear?.id).toBe('boots');
    expect(outfit.accessories.map((a) => a.id)).toEqual(['scarf']);
    expect(outfit.warmth).toEqual({ score: 8, target: 7, fit: 'right' });
    expect(outfit.warnings).toEqual([]);
  });

  it('moves items to a slot they can fill and drops what does not fit', () => {
    const outfit = assembleOutfit(
      // The parka can't be a base layer; a second base top becomes the mid layer; a second outer is dropped.
      pieces(['parka', 'base'], ['tee', 'base'], ['shirt', 'base'], ['denim jacket', 'outer'], ['jeans', 'bottom'], ['nope', 'bottom']),
      CLOSET,
      MILD,
      { closetHasFootwear: false },
    );

    expect(outfit.layers.map((l) => [l.slot, l.item.id])).toEqual([
      ['base', 'tee'],
      ['mid', 'shirt'],
      ['outer', 'parka'],
    ]);
  });

  it('lets a dress replace the bottom, and a jacket go over it', () => {
    const outfit = assembleOutfit(
      pieces(['jeans', 'bottom'], ['dress', 'one_piece'], ['denim jacket', 'outer'], ['boots', 'footwear']),
      CLOSET,
      MILD,
      { closetHasFootwear: true },
    );

    expect(outfit.onePiece?.id).toBe('dress');
    expect(outfit.bottom).toBeNull();
    expect(outfit.layers.map((l) => l.item.id)).toEqual(['denim jacket']);
    expect(outfit.warnings).toEqual([]);
  });

  it('warns about a bulky layer under a thin one', () => {
    const outfit = assembleOutfit(
      pieces(['tee', 'base'], ['hoodie', 'mid'], ['denim jacket', 'outer'], ['jeans', 'bottom'], ['boots', 'footwear']),
      CLOSET,
      MILD,
      { closetHasFootwear: true },
    );

    expect(outfit.warnings).toContain('The hoodie may be too bulky to fit under the denim jacket.');
  });

  it('flags rain without a water-resistant outer layer', () => {
    const wet = planLayers(weather({ lowC: 12, rainChance: 80 }));
    const noShell = assembleOutfit(pieces(['tee', 'base'], ['denim jacket', 'outer'], ['jeans', 'bottom']), CLOSET, wet, {
      closetHasFootwear: false,
    });
    const shell = assembleOutfit(pieces(['tee', 'base'], ['parka', 'outer'], ['jeans', 'bottom']), CLOSET, wet, {
      closetHasFootwear: false,
    });

    expect(noShell.warnings).toContain('Rain or snow is likely and the denim jacket isn’t water-resistant.');
    expect(shell.warnings.some((w) => w.includes('Rain'))).toBe(false);
  });

  it('checks warmth against the day and completeness', () => {
    const cold = assembleOutfit(pieces(['tee', 'base']), CLOSET, COLD, { closetHasFootwear: true });
    const hot = assembleOutfit(pieces(['tee', 'base'], ['hoodie', 'mid'], ['parka', 'outer'], ['jeans', 'bottom']), CLOSET, HOT, {
      closetHasFootwear: false,
    });

    expect(cold.warmth.fit).toBe('too_cool');
    expect(cold.warnings).toEqual([
      'No bottom in this outfit.',
      'No shoes picked.',
      'Probably not warm enough for the coldest part of the day.',
    ]);
    expect(hot.warmth.fit).toBe('too_warm');
  });
});
