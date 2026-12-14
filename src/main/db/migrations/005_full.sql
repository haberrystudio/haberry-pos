-- Phases 3, 4 (rest), 8: handsets, installments, collections, payroll.

-- ---------- Handsets ----------
CREATE TABLE handset_units (
  id             INTEGER PRIMARY KEY,
  product_id     INTEGER REFERENCES products(id),
  model          TEXT    NOT NULL,
  imei1          TEXT    NOT NULL UNIQUE,
  imei2          TEXT,
  variant        TEXT,
  colour         TEXT,
  condition      TEXT    NOT NULL DEFAULT 'new' CHECK (condition IN ('new','used','open_box')),
  -- Materially changes the price and what the buyer can do with the phone,
  -- so it is a field, not a note.
  pta_approved   INTEGER NOT NULL DEFAULT 1,
  box_included   INTEGER NOT NULL DEFAULT 1,
  cost           INTEGER NOT NULL DEFAULT 0,
  sale_price     INTEGER NOT NULL DEFAULT 0,
  warranty_months INTEGER NOT NULL DEFAULT 0,
  status         TEXT    NOT NULL DEFAULT 'in_stock'
                 CHECK (status IN ('in_stock','sold','on_installment','returned','repossessed','written_off')),
  invoice_id     INTEGER REFERENCES invoices(id),
  receivable_id  INTEGER REFERENCES receivables(id),
  note           TEXT,
  created_at     TEXT    NOT NULL
);

-- Buying a used set from a walk-in. Shops keep this register anyway; having it
-- searchable is the point.
CREATE TABLE public_purchases (
  id              INTEGER PRIMARY KEY,
  handset_unit_id INTEGER REFERENCES handset_units(id),
  seller_name     TEXT    NOT NULL,
  cnic            TEXT,
  phone           TEXT,
  address         TEXT,
  amount          INTEGER NOT NULL,
  account_id      INTEGER REFERENCES accounts(id),
  user_id         INTEGER REFERENCES users(id),
  at              TEXT    NOT NULL
);

-- ---------- Installments & collections ----------
CREATE TABLE repayment_plans (
  id                    INTEGER PRIMARY KEY,
  receivable_id         INTEGER NOT NULL REFERENCES receivables(id),
  months                INTEGER NOT NULL,
  monthly_amount        INTEGER NOT NULL,
  down_payment          INTEGER NOT NULL DEFAULT 0,
  start_date            TEXT    NOT NULL,
  due_day               INTEGER NOT NULL DEFAULT 1,
  late_fee_type         TEXT    NOT NULL DEFAULT 'none' CHECK (late_fee_type IN ('none','flat','per_day')),
  late_fee_amount       INTEGER NOT NULL DEFAULT 0,
  -- What the balance was when the schedule was attached, so the conversion is
  -- auditable and no new debt is ever created by scheduling.
  created_from_balance  INTEGER NOT NULL,
  status                TEXT    NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','completed','cancelled','repossessed')),
  created_at            TEXT    NOT NULL,
  cancelled_at          TEXT,
  cancel_reason         TEXT
);

CREATE TABLE repayment_dues (
  id          INTEGER PRIMARY KEY,
  plan_id     INTEGER NOT NULL REFERENCES repayment_plans(id),
  seq         INTEGER NOT NULL,
  due_date    TEXT    NOT NULL,
  amount      INTEGER NOT NULL,
  paid_amount INTEGER NOT NULL DEFAULT 0,
  late_fee    INTEGER NOT NULL DEFAULT 0,
  status      TEXT    NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','partial','paid','waived'))
);

CREATE TABLE guarantors (
  id            INTEGER PRIMARY KEY,
  receivable_id INTEGER NOT NULL REFERENCES receivables(id),
  name          TEXT    NOT NULL,
  cnic          TEXT,
  phone         TEXT,
  address       TEXT,
  relation      TEXT
);

CREATE TABLE credit_documents (
  id            INTEGER PRIMARY KEY,
  receivable_id INTEGER NOT NULL REFERENCES receivables(id),
  kind          TEXT    NOT NULL,
  file_path     TEXT    NOT NULL,
  note          TEXT
);

-- A promise is not a payment. Logging them is the only honest measure of a
-- customer: promises kept versus broken.
CREATE TABLE promises_to_pay (
  id             INTEGER PRIMARY KEY,
  receivable_id  INTEGER NOT NULL REFERENCES receivables(id),
  promised_date  TEXT    NOT NULL,
  promised_amount INTEGER NOT NULL DEFAULT 0,
  status         TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','kept','broken')),
  note           TEXT,
  user_id        INTEGER REFERENCES users(id),
  made_at        TEXT    NOT NULL
);

CREATE TABLE follow_ups (
  id                 INTEGER PRIMARY KEY,
  receivable_id      INTEGER NOT NULL REFERENCES receivables(id),
  channel            TEXT    NOT NULL DEFAULT 'call'
                     CHECK (channel IN ('call','whatsapp','visit','guarantor')),
  outcome            TEXT,
  note               TEXT,
  next_follow_up_date TEXT,
  user_id            INTEGER REFERENCES users(id),
  at                 TEXT    NOT NULL
);

-- Keeps the original schedule. A plan rescheduled three times is a very
-- different customer from one rescheduled once.
CREATE TABLE reschedules (
  id                INTEGER PRIMARY KEY,
  plan_id           INTEGER NOT NULL REFERENCES repayment_plans(id),
  old_schedule      TEXT    NOT NULL,
  new_months        INTEGER NOT NULL,
  new_monthly_amount INTEGER NOT NULL,
  reason            TEXT,
  approved_by       INTEGER REFERENCES users(id),
  at                TEXT    NOT NULL
);

CREATE TABLE write_offs (
  id            INTEGER PRIMARY KEY,
  receivable_id INTEGER NOT NULL REFERENCES receivables(id),
  amount        INTEGER NOT NULL,
  reason        TEXT    NOT NULL,
  approved_by   INTEGER REFERENCES users(id),
  at            TEXT    NOT NULL
);

-- ---------- Payroll ----------
CREATE TABLE employees (
  id            INTEGER PRIMARY KEY,
  name          TEXT    NOT NULL,
  cnic          TEXT,
  phone         TEXT,
  designation   TEXT,
  join_date     TEXT,
  salary_type   TEXT    NOT NULL DEFAULT 'monthly' CHECK (salary_type IN ('monthly','daily')),
  salary_amount INTEGER NOT NULL DEFAULT 0,
  pay_method    TEXT    NOT NULL DEFAULT 'cash',
  user_id       INTEGER REFERENCES users(id),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT    NOT NULL
);

CREATE TABLE attendance (
  id          INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  date        TEXT    NOT NULL,
  status      TEXT    NOT NULL CHECK (status IN ('present','absent','half','leave')),
  note        TEXT,
  UNIQUE (employee_id, date)
);

-- Two shapes that both have to work: a one-off peshgi cleared from the next
-- salary, and a loan spread over agreed months.
CREATE TABLE employee_advances (
  id               INTEGER PRIMARY KEY,
  employee_id      INTEGER NOT NULL REFERENCES employees(id),
  amount           INTEGER NOT NULL,
  kind             TEXT    NOT NULL DEFAULT 'onetime' CHECK (kind IN ('onetime','loan')),
  months           INTEGER NOT NULL DEFAULT 1,
  per_month_amount INTEGER NOT NULL,
  outstanding      INTEGER NOT NULL,
  note             TEXT,
  account_id       INTEGER REFERENCES accounts(id),
  user_id          INTEGER REFERENCES users(id),
  taken_at         TEXT    NOT NULL
);

CREATE TABLE employee_ledger (
  id          INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  direction   TEXT    NOT NULL CHECK (direction IN ('in','out')),
  amount      INTEGER NOT NULL,
  ref_type    TEXT    NOT NULL,
  ref_id      INTEGER,
  note        TEXT,
  at          TEXT    NOT NULL
);

CREATE TABLE payroll_runs (
  id        INTEGER PRIMARY KEY,
  month     TEXT    NOT NULL UNIQUE,        -- YYYY-MM
  status    TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','paid')),
  total_net INTEGER NOT NULL DEFAULT 0,
  run_at    TEXT    NOT NULL,
  user_id   INTEGER REFERENCES users(id)
);

CREATE TABLE payroll_lines (
  id                INTEGER PRIMARY KEY,
  run_id            INTEGER NOT NULL REFERENCES payroll_runs(id),
  employee_id       INTEGER NOT NULL REFERENCES employees(id),
  gross             INTEGER NOT NULL,
  absent_deduction  INTEGER NOT NULL DEFAULT 0,
  advance_deduction INTEGER NOT NULL DEFAULT 0,
  fines             INTEGER NOT NULL DEFAULT 0,
  overtime          INTEGER NOT NULL DEFAULT 0,
  bonus             INTEGER NOT NULL DEFAULT 0,
  net               INTEGER NOT NULL,
  -- Net can never go below zero: what is left over follows the employee into
  -- next month rather than leaving them owing money at the end of it.
  carried_forward   INTEGER NOT NULL DEFAULT 0,
  account_id        INTEGER REFERENCES accounts(id),
  UNIQUE (run_id, employee_id)
);

CREATE INDEX idx_handset_imei ON handset_units (imei1);
CREATE INDEX idx_dues_plan ON repayment_dues (plan_id, due_date);
CREATE INDEX idx_promises ON promises_to_pay (receivable_id, status);
CREATE INDEX idx_attendance ON attendance (employee_id, date);

INSERT INTO settings (key, value) VALUES
  ('late_fee_days_soft', '15'),
  ('late_fee_days_guarantor', '45'),
  ('late_fee_days_default', '90'),
  ('absent_deduction_divisor', '30');
