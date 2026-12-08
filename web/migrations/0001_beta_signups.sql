-- whenboat.com's private-beta list (D1 database whenboat-beta, binding
-- BETA_DB in wrangler.site.jsonc). The one place WhenBoat keeps personal
-- data on a server, and it is about the beta sign-up, never about using the
-- apps. It holds only what the form asks for: no IP, user agent, referrer
-- or location. Runbook: docs/marketing/beta-signup.md.
CREATE TABLE signups (
  -- Trimmed, lowercased and checked by the Worker; at most 254 characters.
  email TEXT PRIMARY KEY CHECK (length(email) <= 254 AND email = lower(trim(email))),
  -- ISO 8601, UTC. The first sign-up; a repeat sign-up never changes it.
  created_at TEXT NOT NULL,
  -- The platforms ticked, a comma-separated subset of iphone,mac,android.
  platforms TEXT NOT NULL DEFAULT '',
  -- 1 if the person ticked "Email me occasional updates" (unticked by default).
  updates INTEGER NOT NULL DEFAULT 0 CHECK (updates IN (0, 1)),
  -- 128 random bits as 32 hex digits: this person's unsubscribe link.
  unsubscribe_token TEXT NOT NULL UNIQUE,
  -- When the welcome (TestFlight links) was sent; NULL until it is.
  welcome_sent_at TEXT,
  -- When the person unsubscribed; no email of any kind is sent after it.
  unsubscribed_at TEXT
);
