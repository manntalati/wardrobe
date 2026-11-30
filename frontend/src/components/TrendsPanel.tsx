import type { ClosetItem, Trends } from '../api/client';
import { ItemThumbs } from './ItemThumbs';
import { hostname, isWebUrl } from '../preferences';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function TrendsPanel({
  trends,
  matches = [],
  onBuildAround,
}: {
  trends: Trends;
  /** Closet items that already fit each trend. */
  matches?: { trend: string; items: ClosetItem[] }[];
  onBuildAround?: (trend: string) => void;
}) {
  const matchesByTrend = new Map(matches.map((m) => [m.trend, m.items]));
  return (
    <details className="trends-panel" open={matches.length > 0}>
      <summary>
        <span className="trends-panel__title">What’s trending: {trends.season}</span>
        <span className="muted">Researched {dateFormat.format(new Date(trends.researched_at))}</span>
      </summary>
      <p>{trends.summary}</p>
      <ul className="trends-panel__list">
        {trends.trends.map((trend) => {
          const sources = trend.source_urls.filter(isWebUrl);
          const owned = matchesByTrend.get(trend.name) ?? [];
          return (
            <li key={trend.name}>
              <h3>{trend.name}</h3>
              <p>{trend.description}</p>
              <p>
                <strong>How to wear it:</strong> {trend.how_to_wear}
              </p>
              {owned.length > 0 && (
                <div className="trends-panel__owned">
                  <span className="field-label">In your closet</span>
                  <ItemThumbs items={owned} size="small" />
                </div>
              )}
              {onBuildAround && (
                <button
                  type="button"
                  className="button button--secondary button--small"
                  onClick={() => onBuildAround(trend.name)}
                >
                  Build an outfit around this
                </button>
              )}
              {sources.length > 0 && (
                <p className="trends-panel__sources">
                  Sources:{' '}
                  {sources.map((url, i) => (
                    <span key={url}>
                      {i > 0 && ', '}
                      <a href={url} target="_blank" rel="noopener noreferrer">
                        {hostname(url)}
                      </a>
                    </span>
                  ))}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
