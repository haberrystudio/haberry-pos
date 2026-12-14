-- Phase 5 + 7: money services, the business day, and expenses.
--
-- Simplification worth noting: the plan had a `providers` table separate from
-- `accounts`. In practice "EasyPaisa" is one thing to the shopkeeper, not an
-- account plus a provider, so fee rules attach directly to the wallet account.
-- Mobile load keeps its own table because it has no balance to track.

CREATE TABLE load_networks (
  id         INTEGER PRIMARY KEY,
  name       TEXT    NOT NULL UNIQUE,
  active     INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- One slab per row. No effective-dating: the fee actually charged is frozen
-- onto each transaction, so editing a rate tomorrow cannot rewrite yesterday.
CREATE TABLE fee_rules (
  id          INTEGER PRIMARY KEY,
  account_id  INTEGER REFERENCES accounts(id),
  kind        TEXT    NOT NULL CHECK (kind IN ('cashout','sendmoney','billpay','load')),
  from_amount INTEGER NOT NULL DEFAULT 0,
  to_amount   INTEGER,                       -- null = no upper limit
  fee_mode    TEXT    NOT NULL DEFAULT 'per_thousand'
              CHECK (fee_mode IN ('per_thousand','flat','percent')),
  -- per_thousand: paisa per 1000 rupees. flat: paisa. percent: basis points.
  rate        INTEGER NOT NULL DEFAULT 0,
  rounding    TEXT    NOT NULL DEFAULT 'block_up'
              CHECK (rounding IN ('exact','block_up','block_down')),
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE service_txns (
  id                 INTEGER PRIMARY KEY,
  kind               TEXT    NOT NULL CHECK (kind IN ('cashout','sendmoney','billpay','load')),
  account_id         INTEGER REFERENCES accounts(id),      -- wallet leg; null for load
  network_id         INTEGER REFERENCES load_networks(id), -- load only
  cash_account_id    INTEGER NOT NULL REFERENCES accounts(id),
  principal          INTEGER NOT NULL,
  fee_charged        INTEGER NOT NULL DEFAULT 0,
  fee_overridden     INTEGER NOT NULL DEFAULT 0,
  fee_settlement     TEXT    NOT NULL DEFAULT 'wallet'
                     CHECK (fee_settlement IN ('wallet','cash','deducted')),
  provider_cost      INTEGER NOT NULL DEFAULT 0,
  margin             INTEGER NOT NULL DEFAULT 0,
  -- The posted legs, stored rather than recomputed, so a later rate change
  -- cannot alter what a past day's balances were.
  wallet_delta       INTEGER NOT NULL DEFAULT 0,
  cash_delta         INTEGER NOT NULL DEFAULT 0,
  counterparty_name  TEXT,
  counterparty_phone TEXT,
  cnic_last4         TEXT,
  reference          TEXT,
  day_id             INTEGER,
  user_id            INTEGER REFERENCES users(id),
  at                 TEXT    NOT NULL
);

CREATE TABLE account_transfers (
  id              INTEGER PRIMARY KEY,
  from_account_id INTEGER NOT NULL REFERENCES accounts(id),
  to_account_id   INTEGER NOT NULL REFERENCES accounts(id),
  amount          INTEGER NOT NULL,
  reason          TEXT    NOT NULL DEFAULT 'internal',
  note            TEXT,
  day_id          INTEGER,
  user_id         INTEGER REFERENCES users(id),
  at              TEXT    NOT NULL
);

-- The business day. Closing one sets the next day's opening balances.
CREATE TABLE business_days (
  id         INTEGER PRIMARY KEY,
  day        TEXT    NOT NULL UNIQUE,        -- YYYY-MM-DD, local
  opened_by  INTEGER REFERENCES users(id),
  opened_at  TEXT    NOT NULL,
  closed_by  INTEGER REFERENCES users(id),
  closed_at  TEXT,
  status     TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  note       TEXT
);

CREATE TABLE day_close_lines (
  id         INTEGER PRIMARY KEY,
  day_id     INTEGER NOT NULL REFERENCES business_days(id),
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  opening    INTEGER NOT NULL DEFAULT 0,
  total_in   INTEGER NOT NULL DEFAULT 0,
  total_out  INTEGER NOT NULL DEFAULT 0,
  expected   INTEGER NOT NULL DEFAULT 0,
  counted    INTEGER NOT NULL DEFAULT 0,
  variance   INTEGER NOT NULL DEFAULT 0,
  reason     TEXT,
  UNIQUE (day_id, account_id)
);

CREATE TABLE denominations (
  id                 INTEGER PRIMARY KEY,
  day_close_line_id  INTEGER NOT NULL REFERENCES day_close_lines(id),
  note_value         INTEGER NOT NULL,
  count              INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE cash_movements (
  id         INTEGER PRIMARY KEY,
  day_id     INTEGER REFERENCES business_days(id),
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  direction  TEXT    NOT NULL CHECK (direction IN ('in','out')),
  amount     INTEGER NOT NULL,
  category   TEXT    NOT NULL DEFAULT 'other',
  ref_type   TEXT,
  ref_id     INTEGER,
  note       TEXT,
  user_id    INTEGER REFERENCES users(id),
  at         TEXT    NOT NULL
);

CREATE TABLE balance_adjustments (
  id          INTEGER PRIMARY KEY,
  account_id  INTEGER NOT NULL REFERENCES accounts(id),
  amount      INTEGER NOT NULL,
  reason      TEXT    NOT NULL,
  approved_by INTEGER REFERENCES users(id),
  at          TEXT    NOT NULL
);

CREATE TABLE expense_categories (
  id                   INTEGER PRIMARY KEY,
  name                 TEXT    NOT NULL UNIQUE,
  is_owner_withdrawal  INTEGER NOT NULL DEFAULT 0,
  sort_order           INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE expenses (
  id          INTEGER PRIMARY KEY,
  category_id INTEGER REFERENCES expense_categories(id),
  amount      INTEGER NOT NULL,
  payee       TEXT,
  note        TEXT,
  account_id  INTEGER NOT NULL REFERENCES accounts(id),
  day_id      INTEGER REFERENCES business_days(id),
  user_id     INTEGER REFERENCES users(id),
  at          TEXT    NOT NULL
);

CREATE TABLE recurring_expenses (
  id                    INTEGER PRIMARY KEY,
  category_id           INTEGER REFERENCES expense_categories(id),
  label                 TEXT    NOT NULL,
  amount                INTEGER NOT NULL DEFAULT 0,
  day_of_month          INTEGER NOT NULL DEFAULT 1,
  active                INTEGER NOT NULL DEFAULT 1,
  last_generated_month  TEXT
);

CREATE INDEX idx_service_at ON service_txns (at);
CREATE INDEX idx_cash_day ON cash_movements (day_id, account_id);
CREATE INDEX idx_expenses_at ON expenses (at);

INSERT INTO load_networks (name, sort_order) VALUES
  ('Jazz', 1), ('Zong', 2), ('Telenor', 3), ('Ufone', 4), ('SCOM', 5);

INSERT INTO expense_categories (name, is_owner_withdrawal, sort_order) VALUES
  ('Bijli', 0, 1), ('Kiraya', 0, 2), ('Chai / Khana', 0, 3), ('Internet', 0, 4),
  ('Transport', 0, 5), ('Marammat', 0, 6), ('Doosra', 0, 7),
  -- Kept separate on purpose: counting the owner's own withdrawals as an
  -- expense is the most common way a shop miscalculates its profit.
  ('Malik ne liye', 1, 8);
