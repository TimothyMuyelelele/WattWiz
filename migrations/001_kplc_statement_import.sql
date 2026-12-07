-- Additive WattWiz KPLC account and statement-import tables.
-- The application also runs these CREATE TABLE statements automatically at startup.
-- Existing WattWiz tables and records are not dropped or rewritten.
CREATE TABLE IF NOT EXISTS kplc_accounts (
  id TEXT PRIMARY KEY,
  account_number TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'Personal',
  supply_type TEXT NOT NULL DEFAULT 'Postpaid',
  facility_ids_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kplc_bills (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  record_type TEXT NOT NULL,
  bill_reference TEXT,
  period_start TEXT,
  period_end TEXT,
  record_date TEXT,
  consumption_kwh REAL,
  units_purchased REAL,
  amount_kes REAL,
  due_date TEXT,
  source TEXT NOT NULL,
  statement_file_name TEXT,
  statement_path TEXT,
  status TEXT NOT NULL DEFAULT 'Needs review',
  notes TEXT,
  imported_at TEXT NOT NULL,
  verified_at TEXT,
  FOREIGN KEY(account_id) REFERENCES kplc_accounts(id)
);

CREATE INDEX IF NOT EXISTS idx_kplc_bills_account_period
ON kplc_bills(account_id, period_start, period_end);
