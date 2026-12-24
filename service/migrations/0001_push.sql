-- Route alert push (docs/domain/route-alerts.md), D1 binding DB in
-- wrangler.push.jsonc. Apple only: Android's subscriptions are FCM topics and
-- never reach this database. No IP address, name, location or trip times.
CREATE TABLE devices (
  -- The APNs device token, lowercase hex.
  token TEXT PRIMARY KEY CHECK (length(token) BETWEEN 64 AND 200),
  app TEXT NOT NULL CHECK (app IN ('whenboat', 'woodstock')),
  environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'production')),
  -- UTC date of the last registration; 60 days without one deletes the row.
  refreshed_on TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX devices_refreshed ON devices (refreshed_on);

CREATE TABLE device_routes (
  region TEXT NOT NULL,
  route TEXT NOT NULL,
  token TEXT NOT NULL REFERENCES devices (token) ON DELETE CASCADE,
  PRIMARY KEY (region, route, token)
) WITHOUT ROWID;
CREATE INDEX device_routes_token ON device_routes (token);

-- What was already pushed, so nothing is pushed twice. Holds no rider data.
CREATE TABLE sent (
  region TEXT NOT NULL,
  source TEXT NOT NULL,
  id TEXT NOT NULL,
  -- FNV-1a of the header, the text a rider sees.
  hash TEXT NOT NULL,
  -- JSON array of the route ids it has gone to.
  routes TEXT NOT NULL,
  -- 1 once it has made a sound; an alert sounds at most once.
  sounded INTEGER NOT NULL,
  -- UTC date the alert was last in the feed; pruned 90 days later.
  last_seen TEXT NOT NULL,
  -- The push still to be queued (JSON), and how often that was tried.
  job TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (region, source, id)
) WITHOUT ROWID;

-- Small cached values: the signed provider tokens, each region's route list
-- and the marker of its first run.
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
