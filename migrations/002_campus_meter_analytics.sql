-- Additive campus meter groups, report-derived historical energy data and portfolio metadata.
-- The Express application runs these CREATE TABLE statements automatically at startup.
-- Existing facilities, audits, equipment, meters, readings and KPLC records are not deleted.
CREATE TABLE IF NOT EXISTS campus_meter_groups (
  id TEXT PRIMARY KEY,
  account_number TEXT NOT NULL,
  label TEXT NOT NULL,
  meter_name TEXT,
  status TEXT,
  notes TEXT,
  mapping_source TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS campus_meter_group_facilities (
  group_id TEXT NOT NULL,
  facility_id TEXT NOT NULL,
  mapping_status TEXT,
  notes TEXT,
  PRIMARY KEY(group_id, facility_id)
);
CREATE TABLE IF NOT EXISTS campus_energy_records (
  id TEXT PRIMARY KEY,
  group_id TEXT,
  facility_id TEXT,
  metric TEXT NOT NULL,
  record_date TEXT,
  period_start TEXT,
  period_end TEXT,
  period_label TEXT,
  value REAL,
  unit TEXT,
  basis TEXT,
  source TEXT,
  source_page INTEGER,
  notes TEXT,
  series_key TEXT
);
CREATE TABLE IF NOT EXISTS reported_loads (
  id TEXT PRIMARY KEY,
  facility_id TEXT,
  group_id TEXT,
  section TEXT,
  equipment TEXT NOT NULL,
  category TEXT,
  rating_w REAL,
  quantity REAL,
  active_qty REAL,
  hours_per_day REAL,
  daily_kwh REAL,
  weekday_kwh REAL,
  saturday_kwh REAL,
  sunday_kwh REAL,
  status TEXT,
  source TEXT,
  source_page INTEGER,
  basis TEXT,
  notes TEXT
);
CREATE TABLE IF NOT EXISTS campus_portfolio_buildings (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  building_type TEXT,
  floor_area_m2 REAL,
  operating_hours REAL,
  group_id TEXT,
  source_label TEXT,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_campus_energy_group_date ON campus_energy_records(group_id, metric, record_date);
CREATE INDEX IF NOT EXISTS idx_campus_energy_facility ON campus_energy_records(facility_id, metric);
CREATE INDEX IF NOT EXISTS idx_reported_load_facility ON reported_loads(facility_id, group_id);
