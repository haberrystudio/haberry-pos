-- Returns and exchanges.
--
-- An exchange is not a third kind of transaction: it is a return plus a fresh
-- sale, settled against the same account. Modelling it that way keeps the
-- reports honest — the new items count as a real sale with real profit, and
-- the returned ones reverse cleanly — and the drawer moves by exactly the
-- difference.

CREATE TABLE returns (
  id             INTEGER PRIMARY KEY,
  invoice_id     INTEGER NOT NULL REFERENCES invoices(id),
  kind           TEXT    NOT NULL DEFAULT 'return' CHECK (kind IN ('return','exchange')),
  refund_amount  INTEGER NOT NULL,
  refund_profit  INTEGER NOT NULL DEFAULT 0,   -- profit reversed, kept negative
  account_id     INTEGER REFERENCES accounts(id),
  new_invoice_id INTEGER REFERENCES invoices(id),
  reason         TEXT,
  day_id         INTEGER,
  user_id        INTEGER REFERENCES users(id),
  at             TEXT    NOT NULL
);

CREATE TABLE return_items (
  id              INTEGER PRIMARY KEY,
  return_id       INTEGER NOT NULL REFERENCES returns(id),
  invoice_item_id INTEGER REFERENCES invoice_items(id),
  product_id      INTEGER REFERENCES products(id),
  name_snapshot   TEXT    NOT NULL,
  qty             INTEGER NOT NULL,
  unit_price      INTEGER NOT NULL,
  line_total      INTEGER NOT NULL,
  cost_snapshot   INTEGER NOT NULL DEFAULT 0
);

-- How much of each sold line has come back, so a line can never be returned
-- twice.
ALTER TABLE invoice_items ADD COLUMN returned_qty INTEGER NOT NULL DEFAULT 0;

CREATE INDEX idx_returns_invoice ON returns (invoice_id);
CREATE INDEX idx_return_items ON return_items (return_id);
