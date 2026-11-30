export type Hemisphere = 'northern' | 'southern';
export type Season = 'winter' | 'spring' | 'summer' | 'fall';

export interface SeasonInfo {
  /** Stable cache key, e.g. "2026-winter-northern" (the year the season starts). */
  key: string;
  /** e.g. "Winter 2026–27", "Summer 2026" */
  label: string;
  season: Season;
  hemisphere: Hemisphere;
}

const NORTHERN_BY_MONTH: Season[] = [
  'winter', 'winter', 'spring', 'spring', 'spring', 'summer',
  'summer', 'summer', 'fall', 'fall', 'fall', 'winter',
];
const OPPOSITE: Record<Season, Season> = { winter: 'summer', summer: 'winter', spring: 'fall', fall: 'spring' };

/** Meteorological season at a date and latitude (Dec–Feb is northern winter). */
export function seasonAt(date: Date, latitude: number): SeasonInfo {
  const hemisphere: Hemisphere = latitude < 0 ? 'southern' : 'northern';
  const month = date.getUTCMonth();
  const year = date.getUTCFullYear();
  const northern = NORTHERN_BY_MONTH[month]!;
  const season = hemisphere === 'northern' ? northern : OPPOSITE[northern];

  // A season that spans New Year (Dec–Feb) starts in December.
  const spansNewYear = month === 0 || month === 1 || month === 11;
  const startYear = spansNewYear && month !== 11 ? year - 1 : year;
  const name = season[0]!.toUpperCase() + season.slice(1);
  const label = spansNewYear ? `${name} ${startYear}–${String((startYear + 1) % 100).padStart(2, '0')}` : `${name} ${year}`;

  return { key: `${startYear}-${season}-${hemisphere}`, label, season, hemisphere };
}
