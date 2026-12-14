-- Phase 4 (part 1): credit.
--
-- One receivable holds the debt. A schedule is optional and attached later,
-- which is what stops everyday udhaar and a phone on qist from double-counting
-- the same money.

CREATE TABLE receivables (
  id                INTEGER PRIMARY KEY,
  customer_id       INTEGER NOT NULL REFERENCES customers(id),
  -- Who gave the credit. There is no limit and no approval step, so this is
  -- the only way to answer: of the udhaar given out, how much came back?
  given_by_user_id  INTEGER REFERENCES users(id),
  origin_invoice_id INTEGER REFERENCES invoices(id),
  principal         INTEGER NOT NULL,
  markup            INTEGER NOT NULL DEFAULT 0,
  total_due         INTEGER NOT NULL,
  paid_amount       INTEGER NOT NULL DEFAULT 0,
  balance           INTEGER NOT NULL,
  mode              TEXT    NOT NULL DEFAULT 'open' CHECK (mode IN ('open','scheduled')),
  status            TEXT    NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open','settled','written_off','defaulted')),
  opened_at         TEXT    NOT NULL,
  settled_at        TEXT
);

CREATE TABLE credit_payments (
  id             INTEGER PRIMARY KEY,
  receivable_id  INTEGER NOT NULL REFERENCES receivables(id),
  amount         INTEGER NOT NULL,
  discount       INTEGER NOT NULL DEFAULT 0,
  account_id     INTEGER NOT NULL REFERENCES accounts(id),
  day_id         INTEGER,
  user_id        INTEGER REFERENCES users(id),
  at             TEXT    NOT NULL
);

CREATE INDEX idx_receivables_customer ON receivables (customer_id, status);
CREATE INDEX idx_credit_payments ON credit_payments (receivable_id);
