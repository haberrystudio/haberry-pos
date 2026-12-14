-- Phase 1: foundation, users and accounts.
-- Money is stored as INTEGER paisa everywhere. Never a float.
-- Timestamps are ISO-8601 UTC strings; the renderer formats them in PKT.

CREATE TABLE business (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  name           TEXT    NOT NULL,
  logo_path      TEXT,
  address        TEXT,
  phone1         TEXT,
  phone2         TEXT,
  receipt_footer TEXT,
  currency       TEXT    NOT NULL DEFAULT 'INR',
  created_at     TEXT    NOT NULL
);

CREATE TABLE roles (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  permissions TEXT NOT NULL          -- JSON object of permission -> bool
);

CREATE TABLE users (
  id         INTEGER PRIMARY KEY,
  name       TEXT    NOT NULL,
  pin_hash   TEXT    NOT NULL,
  pin_salt   TEXT    NOT NULL,
  role_id    INTEGER NOT NULL REFERENCES roles(id),
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT    NOT NULL
);

-- The cash drawer and every wallet live here. Mobile load does NOT:
-- that balance belongs to the load provider and is deliberately untracked.
CREATE TABLE accounts (
  id              INTEGER PRIMARY KEY,
  name            TEXT    NOT NULL,
  kind            TEXT    NOT NULL CHECK (kind IN ('cash','wallet','bank')),
  provider        TEXT,
  opening_balance INTEGER NOT NULL DEFAULT 0,
  opening_date    TEXT    NOT NULL,
  current_balance INTEGER NOT NULL DEFAULT 0,
  is_default_cash INTEGER NOT NULL DEFAULT 0,
  active          INTEGER NOT NULL DEFAULT 1,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT    NOT NULL
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER REFERENCES users(id),
  entity      TEXT    NOT NULL,
  entity_id   INTEGER,
  action      TEXT    NOT NULL,
  before_json TEXT,
  after_json  TEXT,
  at          TEXT    NOT NULL
);

CREATE INDEX idx_audit_entity ON audit_log (entity, entity_id);
CREATE INDEX idx_accounts_active ON accounts (active, sort_order);

INSERT INTO roles (id, name, permissions) VALUES
  (1, 'admin', '{"all":true}'),
  (2, 'cashier', '{"sell":true,"give_udhaar":true,"price_override":true,"day_close":true,"view_reports":false,"edit_bill":false,"manage_products":true,"admin":false}');

INSERT INTO settings (key, value) VALUES
  ('blind_close', 'true'),
  ('sound_feedback', 'true'),
  ('credit_block_enabled', 'false'),
  ('receipt_width_mm', '80');
