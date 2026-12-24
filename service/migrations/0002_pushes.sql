-- Every push sent and what the providers answered, for the admin API. Counts
-- only: nothing here says which device got one. Kept 90 days.
CREATE TABLE pushes (
  region TEXT NOT NULL,
  source TEXT NOT NULL,
  id TEXT NOT NULL,
  -- When it was planned, epoch ms.
  at INTEGER NOT NULL,
  header TEXT NOT NULL,
  -- JSON array of route ids.
  routes TEXT NOT NULL,
  sound INTEGER NOT NULL,
  -- Devices.
  apple_accepted INTEGER NOT NULL DEFAULT 0,
  apple_gone INTEGER NOT NULL DEFAULT 0,
  apple_failed INTEGER NOT NULL DEFAULT 0,
  -- Route topics.
  android_accepted INTEGER NOT NULL DEFAULT 0,
  android_failed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (region, source, id, at)
) WITHOUT ROWID;
