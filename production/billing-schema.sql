-- Apply ONLY to a NEW isolated production BILLING_LIVE_DB. Never apply to the events or test DB.
CREATE TABLE IF NOT EXISTS billing_environment(name TEXT PRIMARY KEY,value TEXT NOT NULL);
INSERT OR IGNORE INTO billing_environment(name,value) VALUES ('mode','prod');
CREATE TABLE IF NOT EXISTS billing_users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, display_name TEXT, created_ms INTEGER NOT NULL, updated_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS billing_oauth_states (
  state_hash TEXT PRIMARY KEY, verifier TEXT NOT NULL, nonce TEXT NOT NULL, return_to TEXT NOT NULL, expires_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS billing_sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES billing_users(id), expires_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS billing_sessions_user ON billing_sessions(user_id);
CREATE TABLE IF NOT EXISTS billing_checkouts (
  ref TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES billing_users(id), plan TEXT NOT NULL,
  product_id TEXT NOT NULL, created_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL,
  provider_session_id TEXT, provider_order_id TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS billing_checkout_user ON billing_checkouts(user_id, expires_ms);
CREATE TABLE IF NOT EXISTS billing_events (
  event_type TEXT NOT NULL, event_id TEXT NOT NULL, order_id TEXT NOT NULL,
  ref TEXT NOT NULL REFERENCES billing_checkouts(ref), occurred_ms INTEGER NOT NULL,
  status TEXT, period_end_ms INTEGER, period_number INTEGER, payment_id TEXT,
  refunded_minor INTEGER, original_minor INTEGER,
  PRIMARY KEY(event_type,event_id)
);
CREATE INDEX IF NOT EXISTS billing_events_order ON billing_events(order_id,occurred_ms);
CREATE TABLE IF NOT EXISTS billing_usage (
  user_id TEXT NOT NULL REFERENCES billing_users(id), month TEXT NOT NULL, jobs INTEGER NOT NULL,
  PRIMARY KEY(user_id,month)
);

CREATE TABLE IF NOT EXISTS billing_free_usage(subject TEXT NOT NULL, day TEXT NOT NULL, exports INTEGER NOT NULL, PRIMARY KEY(subject,day));
