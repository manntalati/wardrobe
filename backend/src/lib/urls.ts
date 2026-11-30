/** Canonical form used to compare URLs: lowercase host, no fragment, no trailing slash. */
export function normalizeUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  url.hash = '';
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  return `${url.protocol}//${url.host.toLowerCase()}${path}${url.search}`;
}

/** Keeps only the candidates that match a known URL (e.g. one that appeared in search results). */
export function filterToKnownUrls(candidates: string[], known: Iterable<string>): string[] {
  const allowed = new Set<string>();
  for (const url of known) {
    const normalized = normalizeUrl(url);
    if (normalized) allowed.add(normalized);
  }
  return candidates.filter((candidate) => {
    const normalized = normalizeUrl(candidate);
    return normalized !== null && allowed.has(normalized);
  });
}
