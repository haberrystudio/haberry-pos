-- Phase 2: catalog, stock and selling.
-- Money is INTEGER paisa. Quantities are INTEGER (whole units for now).

CREATE TABLE categories (
  id         INTEGER PRIMARY KEY,
  name       TEXT    NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE brands (
  id   INTEGER PRIMARY KEY,
  name TEXT    NOT NULL UNIQUE
);

CREATE TABLE suppliers (
  id      INTEGER PRIMARY KEY,
  name    TEXT    NOT NULL,
  phone   TEXT,
  address TEXT,
  balance INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE products (
  id             INTEGER PRIMARY KEY,
  type           TEXT    NOT NULL DEFAULT 'stocked'
                 CHECK (type IN ('stocked','service','load','financial')),
  name           TEXT    NOT NULL,
  alt_name       TEXT,
  category_id    INTEGER REFERENCES categories(id),
  brand_id       INTEGER REFERENCES brands(id),
  unit           TEXT    NOT NULL DEFAULT 'piece',
  purchase_price INTEGER NOT NULL DEFAULT 0,
  sale_price     INTEGER NOT NULL DEFAULT 0,
  -- The negotiation floor. Selling below this needs the admin PIN.
  min_sale_price INTEGER NOT NULL DEFAULT 0,
  -- Moving average, recalculated on every purchase. Profit is measured
  -- against this, never against the last price paid.
  avg_cost       INTEGER NOT NULL DEFAULT 0,
  qty            INTEGER NOT NULL DEFAULT 0,
  low_stock_at   INTEGER NOT NULL DEFAULT 0,
  supplier_id    INTEGER REFERENCES suppliers(id),
  photo_path     TEXT,
  track_serial   INTEGER NOT NULL DEFAULT 0,
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT    NOT NULL
);

-- The same cable arrives in three packagings with three barcodes.
CREATE TABLE product_barcodes (
  id         INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  barcode    TEXT    NOT NULL UNIQUE,
  is_primary INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE stock_movements (
  id         INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  type       TEXT    NOT NULL CHECK (type IN ('purchase','sale','return','adjust','stocktake')),
  qty_delta  INTEGER NOT NULL,
  ref_type   TEXT,
  ref_id     INTEGER,
  reason     TEXT,
  user_id    INTEGER REFERENCES users(id),
  at         TEXT    NOT NULL
);

CREATE TABLE purchases (
  id         INTEGER PRIMARY KEY,
  supplier_id INTEGER REFERENCES suppliers(id),
  invoice_no TEXT,
  total      INTEGER NOT NULL DEFAULT 0,
  notes      TEXT,
  user_id    INTEGER REFERENCES users(id),
  at         TEXT    NOT NULL
);

CREATE TABLE purchase_items (
  id          INTEGER PRIMARY KEY,
  purchase_id INTEGER NOT NULL REFERENCES purchases(id),
  product_id  INTEGER NOT NULL REFERENCES products(id),
  qty         INTEGER NOT NULL,
  cost        INTEGER NOT NULL
);

CREATE TABLE customers (
  id           INTEGER PRIMARY KEY,
  name         TEXT    NOT NULL,
  phone        TEXT,
  cnic         TEXT,
  address      TEXT,
  credit_limit INTEGER,
  balance      INTEGER NOT NULL DEFAULT 0,
  rating       TEXT    NOT NULL DEFAULT 'ontime',
  notes        TEXT,
  created_at   TEXT    NOT NULL
);

CREATE TABLE invoices (
  id           INTEGER PRIMARY KEY,
  no           TEXT    NOT NULL UNIQUE,
  customer_id  INTEGER REFERENCES customers(id),
  subtotal     INTEGER NOT NULL,
  discount     INTEGER NOT NULL DEFAULT 0,
  round_off    INTEGER NOT NULL DEFAULT 0,
  total        INTEGER NOT NULL,
  cost_total   INTEGER NOT NULL DEFAULT 0,
  profit       INTEGER NOT NULL DEFAULT 0,
  status       TEXT    NOT NULL DEFAULT 'final' CHECK (status IN ('final','void')),
  edited_count INTEGER NOT NULL DEFAULT 0,
  user_id      INTEGER REFERENCES users(id),
  terminal_id  TEXT    NOT NULL DEFAULT 'main',
  at           TEXT    NOT NULL
);

-- Prices and costs are snapshotted: a reprint six months from now must show
-- what was actually charged, not today's price list.
CREATE TABLE invoice_items (
  id               INTEGER PRIMARY KEY,
  invoice_id       INTEGER NOT NULL REFERENCES invoices(id),
  product_id       INTEGER REFERENCES products(id),   -- null for an open item
  name_snapshot    TEXT    NOT NULL,
  qty              INTEGER NOT NULL,
  unit_price       INTEGER NOT NULL,
  original_price   INTEGER NOT NULL,
  price_overridden INTEGER NOT NULL DEFAULT 0,
  discount         INTEGER NOT NULL DEFAULT 0,
  line_total       INTEGER NOT NULL,
  cost_snapshot    INTEGER NOT NULL DEFAULT 0,
  line_profit      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE invoice_payments (
  id         INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  account_id INTEGER REFERENCES accounts(id),   -- null when it is credit
  is_credit  INTEGER NOT NULL DEFAULT 0,
  amount     INTEGER NOT NULL,
  reference  TEXT
);

-- A parked bill: the customer went to fetch money and the queue must move on.
CREATE TABLE held_bills (
  id         INTEGER PRIMARY KEY,
  label      TEXT    NOT NULL,
  payload    TEXT    NOT NULL,
  user_id    INTEGER REFERENCES users(id),
  created_at TEXT    NOT NULL
);

CREATE INDEX idx_products_active ON products (active, name);
CREATE INDEX idx_barcodes ON product_barcodes (barcode);
CREATE INDEX idx_stock_product ON stock_movements (product_id, at);
CREATE INDEX idx_invoices_at ON invoices (at);
CREATE INDEX idx_invoice_items ON invoice_items (invoice_id);

INSERT INTO categories (name, sort_order) VALUES
  ('Charger', 1), ('Handsfree', 2), ('Cable', 3), ('Cover', 4),
  ('Battery', 5), ('Sports', 6), ('Other', 99);

INSERT INTO settings (key, value) VALUES ('invoice_counter', '1000');
