-- Every switch of a feature flag through the admin API
-- (docs/operations.md "Admin API").
CREATE TABLE flag_changes (
  id INTEGER PRIMARY KEY,
  -- Epoch ms.
  at INTEGER NOT NULL,
  name TEXT NOT NULL,
  -- JSON values; null is no switch.
  before TEXT NOT NULL,
  after TEXT NOT NULL,
  -- The name of the key that made the change.
  by TEXT NOT NULL
);
