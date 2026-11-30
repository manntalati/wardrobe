/* Per-browser conveniences. Storage can be unavailable (private mode, blocked site data),
   so every read and write tolerates failure and the app works without it. */

export interface SavedLocation {
  label: string;
  latitude: number;
  longitude: number;
  /** Country name when known (from city search); used to pick retailers. */
  country: string | null;
}

export type TemperatureUnit = 'f' | 'c';

const LOCATION_KEY = 'wardrobe.location';
const UNIT_KEY = 'wardrobe.temperatureUnit';
const FAHRENHEIT_REGIONS = new Set(['US', 'LR', 'MM', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH']);

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Not persisted; fine.
  }
}

export function loadSavedLocation(): SavedLocation | null {
  try {
    const parsed = JSON.parse(read(LOCATION_KEY) ?? 'null') as SavedLocation | null;
    return parsed && Number.isFinite(parsed.latitude) && Number.isFinite(parsed.longitude) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLocation(location: SavedLocation | null): void {
  write(LOCATION_KEY, location ? JSON.stringify(location) : null);
}

function browserRegion(): string | null {
  try {
    return new Intl.Locale(navigator.language).maximize().region ?? null;
  } catch {
    return null;
  }
}

export function loadTemperatureUnit(): TemperatureUnit {
  const saved = read(UNIT_KEY);
  if (saved === 'f' || saved === 'c') return saved;
  return FAHRENHEIT_REGIONS.has(browserRegion() ?? '') ? 'f' : 'c';
}

export function saveTemperatureUnit(unit: TemperatureUnit): void {
  write(UNIT_KEY, unit);
}

/** The browser's country as a name, e.g. "United States", for when no city was searched. */
export function browserCountry(): string | null {
  const region = browserRegion();
  if (!region) return null;
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(region) ?? null;
  } catch {
    return null;
  }
}

/** Links from AI suggestions are only rendered if they are plain web URLs. */
export function isWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function hostname(value: string): string {
  try {
    return new URL(value).hostname.replace(/^www\./, '');
  } catch {
    return value;
  }
}
