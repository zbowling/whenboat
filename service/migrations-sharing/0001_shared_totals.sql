-- What riders chose to share (docs/flows/sharing.md), D1 binding SHARING in
-- wrangler.api.jsonc. Totals only: no row is about one rider, device or tap.
CREATE TABLE shared_totals (
  -- UTC, YYYY-MM.
  month TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('feature', 'distance')),
  -- The feature, or {region}/{terminal}.
  subject TEXT NOT NULL,
  -- Miles, for a distance; the last two are for a feature. Empty otherwise.
  distance TEXT NOT NULL,
  platform TEXT NOT NULL,
  app_version TEXT NOT NULL,
  total INTEGER NOT NULL,
  PRIMARY KEY (month, kind, subject, distance, platform, app_version)
) WITHOUT ROWID;
