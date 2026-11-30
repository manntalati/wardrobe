import type { Trends } from '../api/client';
import { hostname, isWebUrl } from '../preferences';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function TrendsPanel({ trends }: { trends: Trends }) {
  return (
    <details className="trends-panel">
      <summary>
        <span className="trends-panel__title">What’s trending: {trends.season}</span>
        <span className="muted">Researched {dateFormat.format(new Date(trends.researched_at))}</span>
      </summary>
      <p>{trends.summary}</p>
      <ul className="trends-panel__list">
        {trends.trends.map((trend) => {
          const sources = trend.source_urls.filter(isWebUrl);
          return (
            <li key={trend.name}>
              <h3>{trend.name}</h3>
              <p>{trend.description}</p>
              <p>
                <strong>How to wear it:</strong> {trend.how_to_wear}
              </p>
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
