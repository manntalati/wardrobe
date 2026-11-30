import type { StoredTrendReport, TrendReport } from '../../domain.js';
import type { TrendReportRepository } from '../types.js';
import type { Queryable } from './queryable.js';

interface TrendReportRow {
  trend_report_id: string;
  season_key: string;
  report: TrendReport;
  source_urls: string[];
  created_at: Date;
}

export class PgTrendReportRepository implements TrendReportRepository {
  constructor(private readonly db: Queryable) {}

  async findLatest(seasonKey: string, since: Date): Promise<StoredTrendReport | null> {
    const { rows } = await this.db.query<TrendReportRow>(
      `SELECT trend_report_id, season_key, report, source_urls, created_at
         FROM trend_reports
        WHERE season_key = $1 AND created_at >= $2
        ORDER BY created_at DESC
        LIMIT 1`,
      [seasonKey, since],
    );
    const row = rows[0];
    return row
      ? {
          id: row.trend_report_id,
          seasonKey: row.season_key,
          report: row.report,
          sourceUrls: row.source_urls,
          createdAt: row.created_at,
        }
      : null;
  }

  async create(report: StoredTrendReport): Promise<void> {
    await this.db.query(
      `INSERT INTO trend_reports (trend_report_id, season_key, report, source_urls, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [report.id, report.seasonKey, JSON.stringify(report.report), JSON.stringify(report.sourceUrls), report.createdAt],
    );
  }
}
