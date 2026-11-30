-- What Claude saw in each photo. NULL until the photo has been tagged.
ALTER TABLE photos
  ADD COLUMN description text,
  ADD COLUMN attributes  jsonb,
  ADD COLUMN tagged_at   timestamptz;

-- Researched fashion trends, cached per season so every outfit request doesn't
-- repeat the web research.
CREATE TABLE trend_reports (
  trend_report_id text        PRIMARY KEY,
  season_key      text        NOT NULL,
  report          jsonb       NOT NULL,
  source_urls     jsonb       NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX trend_reports_season_key_created_at_idx ON trend_reports (season_key, created_at DESC);
