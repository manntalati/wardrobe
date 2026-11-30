import type { Logger } from 'pino';
import type { AiClient } from '../ai/types.js';
import type { StoredTrendReport } from '../domain.js';
import { newTrendReportId } from '../lib/ids.js';
import { seasonAt } from '../lib/season.js';
import { filterToKnownUrls } from '../lib/urls.js';
import type { TrendReportRepository } from '../repositories/types.js';

const DEFAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface TrendServiceDeps {
  reports: TrendReportRepository;
  ai: AiClient;
  logger: Logger;
  now?: () => Date;
  maxAgeMs?: number;
}

/**
 * Current fashion trends for a season, researched by Claude with web search and
 * cached in the database for a week, since trends move slowly and research is
 * the slowest, most expensive call the app makes.
 */
export class TrendService {
  private readonly inFlight = new Map<string, Promise<StoredTrendReport>>();
  private readonly now: () => Date;
  private readonly maxAgeMs: number;

  constructor(private readonly deps: TrendServiceDeps) {
    this.now = deps.now ?? (() => new Date());
    this.maxAgeMs = deps.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  }

  async current(latitude: number): Promise<StoredTrendReport> {
    const now = this.now();
    const season = seasonAt(now, latitude);
    const cached = await this.deps.reports.findLatest(season.key, new Date(now.getTime() - this.maxAgeMs));
    if (cached) return cached;

    const running = this.inFlight.get(season.key);
    if (running) return running;

    const research = (async () => {
      const { report, sourceUrls } = await this.deps.ai.researchTrends({
        seasonLabel: season.label,
        hemisphere: season.hemisphere,
        today: now.toISOString().slice(0, 10),
      });
      const stored: StoredTrendReport = {
        id: newTrendReportId(),
        seasonKey: season.key,
        report: {
          ...report,
          trends: report.trends.map((trend) => ({
            ...trend,
            source_urls: filterToKnownUrls(trend.source_urls, sourceUrls),
          })),
        },
        sourceUrls,
        createdAt: this.now(),
      };
      await this.deps.reports.create(stored);
      this.deps.logger.info({ seasonKey: season.key, trends: report.trends.length }, 'researched trends');
      return stored;
    })().finally(() => this.inFlight.delete(season.key));

    this.inFlight.set(season.key, research);
    return research;
  }

  /** Like current(), but a failed research run degrades to "no trends" instead of failing the caller. */
  async currentOrNull(latitude: number): Promise<StoredTrendReport | null> {
    try {
      return await this.current(latitude);
    } catch (err) {
      this.deps.logger.warn({ err }, 'trend research failed; continuing without trends');
      return null;
    }
  }
}
