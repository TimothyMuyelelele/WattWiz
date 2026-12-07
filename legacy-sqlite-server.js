const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const campusSeed = require('./data/campus_seed.json');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'wattwiz.db');

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Connect to SQLite Database
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Error opening SQLite database:', err.message);
  } else {
    console.log('Connected to SQLite database at:', DB_PATH);
    initDb();
  }
});

// Default 23 Moi University Facilities Seed
const facilitySeed = [
  {id:'hall1',name:'Ngeria Hall 1',type:'Student residence',group:'Ngeria Halls',note:'Student residence · Ngeria campus area.'},
  {id:'hall2',name:'Ngeria Hall 2',type:'Student residence',group:'Ngeria Halls',note:'Student residence · Ngeria campus area.'},
  {id:'hall3',name:'Ngeria Hall 3',type:'Student residence',group:'Ngeria Halls',note:'Student residence · Ngeria campus area.'},
  {id:'hall4',name:'Ngeria Hall 4',type:'Student residence',group:'Ngeria Halls',note:'Student residence · Ngeria campus area.'},
  {id:'hall5',name:'Ngeria Hall 5',type:'Student residence',group:'Ngeria Halls',note:'Student residence · Ngeria campus area.'},
  {id:'mess',name:'Ngeria Mess / Cafeteria',type:'Kitchen & dining',group:'Ngeria',note:'Cooking area and dining section.'},
  {id:'labs',name:'Electrical Laboratories',type:'Laboratory',group:'School of Engineering',note:'Electrical teaching and practical laboratories.'},
  {id:'admin',name:'Administration Block',type:'Administration',group:'Central Administration',note:'Campus facility selected for a future energy audit.'},
  {id:'library',name:'Main University Library',type:'Library',group:'Academic services',note:'Campus facility selected for a future energy audit.'},
  {id:'mills',name:'Elimu Unga Mills',type:'Industrial / process',group:'Commercial services',note:'Process-energy audit candidate.'},
  {id:'lecture',name:'Lecture Halls & Theatres',type:'Teaching space',group:'Academic facilities',note:'Teaching and learning spaces.'},
  {id:'workshops',name:'Engineering Workshops',type:'Workshop',group:'School of Engineering',note:'Workshop machinery and process loads.'},
  {id:'otherlabs',name:'Other Teaching Laboratories',type:'Laboratory',group:'Academic facilities',note:'Teaching and research laboratories outside the electrical labs.'},
  {id:'resother',name:'Other Student Residences',type:'Student residence',group:'Student affairs',note:'Additional campus residences.'},
  {id:'central-kitchen',name:'Central Kitchen & Other Messes',type:'Kitchen & dining',group:'Catering services',note:'Cooking, hot water and refrigeration systems.'},
  {id:'health',name:'University Health Centre',type:'Healthcare',group:'Student services',note:'Healthcare and clinical support facility.'},
  {id:'sports',name:'Sports & Recreation Facilities',type:'Sports facility',group:'Student services',note:'Sports, recreation and changing facilities.'},
  {id:'ict',name:'ICT / Data Centre',type:'ICT facility',group:'Digital infrastructure',note:'Servers, networking, UPS and cooling systems.'},
  {id:'lighting',name:'Campus External & Security Lighting',type:'External lighting',group:'Campus infrastructure',note:'Outdoor lighting circuits and controls.'},
  {id:'water',name:'Water Pumping & Treatment',type:'Water infrastructure',group:'Campus infrastructure',note:'Pumping, water treatment and distribution.'},
  {id:'farm',name:'University Farm & Greenhouses',type:'Agriculture',group:'Commercial / research',note:'Irrigation, pumping and agricultural process energy.'},
  {id:'student',name:'Student Centre & Common Areas',type:'Student services',group:'Student affairs',note:'Student service spaces and common facilities.'},
  {id:'staff',name:'Staff Offices & Departmental Blocks',type:'Office',group:'Academic facilities',note:'Academic and administrative office spaces.'}
];

// Promise helpers for SQLite
const dbRun = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function(err) {
    if (err) reject(err);
    else resolve(this);
  });
});

const dbAll = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => {
    if (err) reject(err);
    else resolve(rows);
  });
});

const dbGet = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => {
    if (err) reject(err);
    else resolve(row);
  });
});

// Initialize relational tables
async function initDb() {
  try {
    await dbRun(`CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      tariff REAL,
      emissionFactor REAL,
      baseYear INTEGER,
      reportingYear INTEGER,
      academicYearDays INTEGER,
      currency TEXT
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS facilities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT,
      group_name TEXT,
      status TEXT,
      areaSqFt REAL,
      yearBuilt INTEGER,
      note TEXT,
      baseline_json TEXT
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS meters (
      id TEXT PRIMARY KEY,
      facilityId TEXT,
      commodity TEXT,
      kind TEXT,
      unit TEXT,
      status TEXT,
      latest REAL,
      updated TEXT,
      latestDelta REAL,
      notes TEXT
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS readings (
      id TEXT PRIMARY KEY,
      meterId TEXT,
      facilityId TEXT,
      date TEXT,
      value REAL,
      unit TEXT,
      cost REAL,
      delta REAL,
      source TEXT
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS audits (
      id TEXT PRIMARY KEY,
      facilityId TEXT,
      title TEXT,
      type TEXT,
      date TEXT,
      lead TEXT,
      status TEXT,
      checks_json TEXT,
      note TEXT
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS conditions (
      id TEXT PRIMARY KEY,
      facilityId TEXT,
      metric TEXT,
      date TEXT,
      timeSlot TEXT,
      value TEXT,
      unit TEXT,
      notes TEXT
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      facilityId TEXT,
      name TEXT,
      category TEXT,
      fuel TEXT,
      ratingW REAL,
      quantity INTEGER,
      hours REAL,
      dailyKwh REAL,
      status TEXT,
      source TEXT
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS opportunities (
      id TEXT PRIMARY KEY,
      name TEXT,
      facilityId TEXT,
      facility TEXT,
      kwh REAL,
      saving REAL,
      capex REAL,
      fuel TEXT,
      status TEXT,
      detail TEXT,
      sourcePayback TEXT,
      verifiedKwh REAL,
      verificationEvidence TEXT,
      verifiedOn TEXT
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT,
      detail TEXT,
      status TEXT
    )`);

    // KPLC accounts and bill records are stored separately from the general
    // workspace synchronisation so ordinary form saves cannot delete them.
    await dbRun(`CREATE TABLE IF NOT EXISTS kplc_accounts (
      id TEXT PRIMARY KEY,
      account_number TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      account_type TEXT NOT NULL DEFAULT 'Personal',
      supply_type TEXT NOT NULL DEFAULT 'Postpaid',
      facility_ids_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS kplc_bills (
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
    )`);
    await dbRun(`CREATE INDEX IF NOT EXISTS idx_kplc_bills_account_period ON kplc_bills(account_id, period_start, period_end)`);


    // Campus shared-meter register and source-traceable audit energy data.
    // These tables are kept separate from user-entered readings and KPLC bill imports.
    await dbRun(`CREATE TABLE IF NOT EXISTS campus_meter_groups (
      id TEXT PRIMARY KEY,
      account_number TEXT NOT NULL,
      label TEXT NOT NULL,
      meter_name TEXT,
      status TEXT,
      notes TEXT,
      mapping_source TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    await dbRun(`CREATE TABLE IF NOT EXISTS campus_meter_group_facilities (
      group_id TEXT NOT NULL,
      facility_id TEXT NOT NULL,
      mapping_status TEXT,
      notes TEXT,
      PRIMARY KEY(group_id, facility_id)
    )`);
    await dbRun(`CREATE TABLE IF NOT EXISTS campus_energy_records (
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
    )`);
    await dbRun(`CREATE TABLE IF NOT EXISTS reported_loads (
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
    )`);
    await dbRun(`CREATE TABLE IF NOT EXISTS campus_portfolio_buildings (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      building_type TEXT,
      floor_area_m2 REAL,
      operating_hours REAL,
      group_id TEXT,
      source_label TEXT,
      notes TEXT
    )`);
    await dbRun(`CREATE INDEX IF NOT EXISTS idx_campus_energy_group_date ON campus_energy_records(group_id, metric, record_date)`);
    await dbRun(`CREATE INDEX IF NOT EXISTS idx_campus_energy_facility ON campus_energy_records(facility_id, metric)`);
    await dbRun(`CREATE INDEX IF NOT EXISTS idx_reported_load_facility ON reported_loads(facility_id, group_id)`);

    // Add report-derived facility records without replacing existing campus facilities.
    for (const f of campusSeed.facilities || []) {
      await dbRun(
        `INSERT OR IGNORE INTO facilities (id, name, type, group_name, status, areaSqFt, yearBuilt, note, baseline_json)
         VALUES (?, ?, ?, ?, 'Candidate', NULL, NULL, ?, NULL)`,
        [f.id, f.name, f.type, f.group, f.note]
      );
    }
    for (const g of campusSeed.groups || []) {
      await dbRun(
        `INSERT OR IGNORE INTO campus_meter_groups (id, account_number, label, meter_name, status, notes, mapping_source)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [g.id, g.accountNumber, g.label, g.meterName || '', g.status || 'Mapped', g.notes || '', g.mappingSource || '']
      );
    }
    for (const m of campusSeed.mappings || []) {
      await dbRun(
        `INSERT OR IGNORE INTO campus_meter_group_facilities (group_id, facility_id, mapping_status, notes)
         VALUES (?, ?, ?, ?)`,
        [m.groupId, m.facilityId, m.status || 'Mapped', m.notes || '']
      );
    }
    for (const r of campusSeed.records || []) {
      await dbRun(
        `INSERT OR IGNORE INTO campus_energy_records
         (id, group_id, facility_id, metric, record_date, period_start, period_end, period_label, value, unit, basis, source, source_page, notes, series_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [r.id, r.groupId || null, r.facilityId || null, r.metric, r.date || null, r.periodStart || null, r.periodEnd || null, r.periodLabel || '', r.value ?? null, r.unit || '', r.basis || '', r.source || '', r.sourcePage ?? null, r.notes || '', r.seriesKey || '']
      );
    }
    for (const l of campusSeed.loads || []) {
      await dbRun(
        `INSERT OR IGNORE INTO reported_loads
         (id, facility_id, group_id, section, equipment, category, rating_w, quantity, active_qty, hours_per_day, daily_kwh, weekday_kwh, saturday_kwh, sunday_kwh, status, source, source_page, basis, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [l.id, l.facilityId || null, l.groupId || null, l.section || '', l.equipment, l.category || 'Other', l.ratingW ?? null, l.quantity ?? null, l.activeQty ?? null, l.hoursPerDay ?? null, l.dailyKwh ?? null, l.weekdayKwh ?? null, l.saturdayKwh ?? null, l.sundayKwh ?? null, l.status || '', l.source || '', l.sourcePage ?? null, l.basis || '', l.notes || '']
      );
    }
    for (const b of campusSeed.portfolioBuildings || []) {
      await dbRun(
        `INSERT OR IGNORE INTO campus_portfolio_buildings
         (id, label, building_type, floor_area_m2, operating_hours, group_id, source_label, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [b.id, b.label, b.type || '', b.floorAreaM2 ?? null, b.operatingHours ?? null, b.groupId || null, b.sourceLabel || '', b.notes || '']
      );
    }

    // Seed settings if empty
    const settingsRow = await dbGet(`SELECT * FROM settings WHERE id = 1`);
    if (!settingsRow) {
      await dbRun(
        `INSERT INTO settings (id, tariff, emissionFactor, baseYear, reportingYear, academicYearDays, currency)
         VALUES (1, NULL, NULL, NULL, ?, 365, 'KES')`,
        [new Date().getFullYear()]
      );
    }

    // Seed default 23 facilities if empty
    const facCount = await dbGet(`SELECT COUNT(*) as count FROM facilities`);
    if (facCount.count === 0) {
      for (const f of facilitySeed) {
        await dbRun(
          `INSERT INTO facilities (id, name, type, group_name, status, areaSqFt, yearBuilt, note, baseline_json)
           VALUES (?, ?, ?, ?, 'Candidate', NULL, NULL, ?, NULL)`,
          [f.id, f.name, f.type, f.group, f.note]
        );
      }
      console.log('Seeded 23 Moi University facilities into SQLite.');
    }
  } catch (err) {
    console.error('Database initialization error:', err);
  }
}

// ============================================================================
// API ROUTES
// ============================================================================

// 1. GET Full Workspace State (Populates WattWiz Frontend on Load)
app.get('/api/state', async (req, res) => {
  try {
    const settings = await dbGet(`SELECT tariff, emissionFactor, baseYear, reportingYear, academicYearDays, currency FROM settings WHERE id = 1`);
    const facilitiesRows = await dbAll(`SELECT * FROM facilities`);
    const meters = await dbAll(`SELECT * FROM meters`);
    const readings = await dbAll(`SELECT * FROM readings`);
    const auditsRows = await dbAll(`SELECT * FROM audits`);
    const conditions = await dbAll(`SELECT * FROM conditions`);
    const assets = await dbAll(`SELECT * FROM assets`);
    const opportunities = await dbAll(`SELECT * FROM opportunities`);
    const projects = await dbAll(`SELECT * FROM projects`);
    const kplcAccountRows = await dbAll(`SELECT * FROM kplc_accounts ORDER BY created_at DESC`);
    const kplcBillRows = await dbAll(`SELECT * FROM kplc_bills ORDER BY period_end DESC, imported_at DESC`);
    const campusGroups = await dbAll(`SELECT * FROM campus_meter_groups ORDER BY account_number`);
    const campusMappings = await dbAll(`SELECT * FROM campus_meter_group_facilities ORDER BY group_id, facility_id`);
    const campusRecords = await dbAll(`SELECT * FROM campus_energy_records ORDER BY record_date, period_start, id`);
    const campusPortfolioRows = await dbAll(`SELECT * FROM campus_portfolio_buildings ORDER BY label`);
    const reportedLoads = await dbAll(`SELECT * FROM reported_loads ORDER BY facility_id, section, equipment`);
    const kplcAccounts = kplcAccountRows.map(a => ({
      id: a.id,
      accountLast4: String(a.account_number || '').slice(-4),
      label: a.label,
      accountType: a.account_type,
      supplyType: a.supply_type,
      facilityIds: JSON.parse(a.facility_ids_json || '[]'),
      notes: a.notes || '',
      status: a.status,
      createdAt: a.created_at
    }));
    const bills = kplcBillRows.map(b => ({
      id: b.id,
      accountId: b.account_id,
      recordType: b.record_type,
      billReference: b.bill_reference,
      periodStart: b.period_start,
      periodEnd: b.period_end,
      recordDate: b.record_date,
      consumptionKwh: b.consumption_kwh,
      unitsPurchased: b.units_purchased,
      amountKes: b.amount_kes,
      dueDate: b.due_date,
      source: b.source,
      statementFileName: b.statement_file_name,
      hasStatement: Boolean(b.statement_path),
      status: b.status,
      notes: b.notes || '',
      importedAt: b.imported_at,
      verifiedAt: b.verified_at
    }));

    const facilities = facilitiesRows.map(f => ({
      id: f.id,
      name: f.name,
      type: f.type,
      group: f.group_name,
      status: f.status,
      areaSqFt: f.areaSqFt,
      yearBuilt: f.yearBuilt,
      note: f.note,
      baseline: f.baseline_json ? JSON.parse(f.baseline_json) : null
    }));

    const audits = auditsRows.map(a => ({
      id: a.id,
      facilityId: a.facilityId,
      title: a.title,
      type: a.type,
      date: a.date,
      lead: a.lead,
      status: a.status,
      checks: a.checks_json ? JSON.parse(a.checks_json) : [],
      note: a.note
    }));

    res.json({
      settings: settings || { tariff: null, emissionFactor: null, baseYear: null, reportingYear: 2026, academicYearDays: 365, currency: 'KES' },
      facilities,
      meters,
      readings,
      audits,
      conditions,
      assets,
      opportunities,
      projects,
      kplcAccounts,
      bills,
      campusMeterGroups: campusGroups.map(g => ({id:g.id, accountNumber:g.account_number, label:g.label, meterName:g.meter_name, status:g.status, notes:g.notes, mappingSource:g.mapping_source})),
      campusMeterGroupFacilities: campusMappings.map(m => ({groupId:m.group_id, facilityId:m.facility_id, status:m.mapping_status, notes:m.notes})),
      campusEnergyRecords: campusRecords.map(r => ({id:r.id, groupId:r.group_id, facilityId:r.facility_id, metric:r.metric, date:r.record_date, periodStart:r.period_start, periodEnd:r.period_end, periodLabel:r.period_label, value:r.value, unit:r.unit, basis:r.basis, source:r.source, sourcePage:r.source_page, notes:r.notes, seriesKey:r.series_key})),
      campusPortfolioBuildings: campusPortfolioRows.map(b => ({id:b.id, label:b.label, type:b.building_type, floorAreaM2:b.floor_area_m2, operatingHours:b.operating_hours, groupId:b.group_id, sourceLabel:b.source_label, notes:b.notes})),
      reportedLoads: reportedLoads.map(l => ({id:l.id, facilityId:l.facility_id, groupId:l.group_id, section:l.section, equipment:l.equipment, category:l.category, ratingW:l.rating_w, quantity:l.quantity, activeQty:l.active_qty, hoursPerDay:l.hours_per_day, dailyKwh:l.daily_kwh, weekdayKwh:l.weekday_kwh, saturdayKwh:l.saturday_kwh, sundayKwh:l.sunday_kwh, status:l.status, source:l.source, sourcePage:l.source_page, basis:l.basis, notes:l.notes}))
    });
  } catch (err) {
    console.error('Error fetching state:', err);
    res.status(500).json({ error: 'Failed to load workspace state from SQLite' });
  }
});


app.get('/api/campus-energy', async (req, res) => {
  try {
    const [groups, mappings, records, loads, facilities] = await Promise.all([
      dbAll(`SELECT * FROM campus_meter_groups ORDER BY account_number`),
      dbAll(`SELECT * FROM campus_meter_group_facilities ORDER BY group_id, facility_id`),
      dbAll(`SELECT * FROM campus_energy_records ORDER BY record_date, period_start, id`),
      dbAll(`SELECT * FROM reported_loads ORDER BY facility_id, section, equipment`),
      dbAll(`SELECT id, name, type, group_name FROM facilities ORDER BY name`)
    ]);
    res.json({groups, mappings, records, loads, facilities});
  } catch (err) {
    console.error('Campus energy API error:', err);
    res.status(500).json({error:'Failed to load campus energy data'});
  }
});

// 2. PUT Full Workspace State (Synchronizes Frontend Changes into Relational Tables)
app.put('/api/state', async (req, res) => {
  const s = req.body;
  if (!s || !Array.isArray(s.facilities)) {
    return res.status(400).json({ error: 'Invalid state payload' });
  }

  try {
    await dbRun('BEGIN TRANSACTION');

    // Update Settings
    if (s.settings) {
      await dbRun(
        `UPDATE settings SET tariff = ?, emissionFactor = ?, baseYear = ?, reportingYear = ?, academicYearDays = ?, currency = ? WHERE id = 1`,
        [s.settings.tariff, s.settings.emissionFactor, s.settings.baseYear, s.settings.reportingYear, s.settings.academicYearDays, s.settings.currency || 'KES']
      );
    }

    // Sync Facilities
    await dbRun(`DELETE FROM facilities`);
    for (const f of s.facilities) {
      await dbRun(
        `INSERT INTO facilities (id, name, type, group_name, status, areaSqFt, yearBuilt, note, baseline_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [f.id, f.name, f.type, f.group, f.status, f.areaSqFt ?? null, f.yearBuilt ?? null, f.note ?? '', f.baseline ? JSON.stringify(f.baseline) : null]
      );
    }

    // Sync Meters
    await dbRun(`DELETE FROM meters`);
    for (const m of (s.meters || [])) {
      await dbRun(
        `INSERT INTO meters (id, facilityId, commodity, kind, unit, status, latest, updated, latestDelta, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [m.id, m.facilityId, m.commodity, m.kind, m.unit, m.status, m.latest ?? null, m.updated ?? null, m.latestDelta ?? null, m.notes ?? '']
      );
    }

    // Sync Readings
    await dbRun(`DELETE FROM readings`);
    for (const r of (s.readings || [])) {
      await dbRun(
        `INSERT INTO readings (id, meterId, facilityId, date, value, unit, cost, delta, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [r.id, r.meterId, r.facilityId, r.date, r.value, r.unit, r.cost ?? null, r.delta ?? null, r.source ?? '']
      );
    }

    // Sync Audits
    await dbRun(`DELETE FROM audits`);
    for (const a of (s.audits || [])) {
      await dbRun(
        `INSERT INTO audits (id, facilityId, title, type, date, lead, status, checks_json, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [a.id, a.facilityId, a.title, a.type, a.date, a.lead, a.status, JSON.stringify(a.checks || []), a.note ?? '']
      );
    }

    // Sync Conditions (LM35, ACS712, Occupancy, Weather, Mess)
    await dbRun(`DELETE FROM conditions`);
    for (const c of (s.conditions || [])) {
      await dbRun(
        `INSERT INTO conditions (id, facilityId, metric, date, timeSlot, value, unit, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [c.id, c.facilityId, c.metric, c.date, c.timeSlot, c.value, c.unit ?? '', c.notes ?? '']
      );
    }

    // Sync Equipment Assets
    await dbRun(`DELETE FROM assets`);
    for (const a of (s.assets || [])) {
      await dbRun(
        `INSERT INTO assets (facilityId, name, category, fuel, ratingW, quantity, hours, dailyKwh, status, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [a.facilityId, a.name, a.category, a.fuel, a.ratingW ?? null, a.quantity, a.hours ?? null, a.dailyKwh ?? null, a.status, a.source ?? '']
      );
    }

    // Sync Opportunities
    await dbRun(`DELETE FROM opportunities`);
    for (const o of (s.opportunities || [])) {
      await dbRun(
        `INSERT INTO opportunities (id, name, facilityId, facility, kwh, saving, capex, fuel, status, detail, sourcePayback, verifiedKwh, verificationEvidence, verifiedOn)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [o.id, o.name, o.facilityId, o.facility, o.kwh, o.saving, o.capex, o.fuel, o.status, o.detail ?? '', o.sourcePayback ?? '', o.verifiedKwh ?? null, o.verificationEvidence ?? null, o.verifiedOn ?? null]
      );
    }

    // Sync Projects
    await dbRun(`DELETE FROM projects`);
    for (const p of (s.projects || [])) {
      await dbRun(
        `INSERT INTO projects (id, name, detail, status) VALUES (?, ?, ?, ?)`,
        [p.id, p.name, p.detail ?? '', p.status]
      );
    }

    await dbRun('COMMIT');
    res.json({ status: 'ok', syncedAt: new Date().toISOString() });
  } catch (err) {
    await dbRun('ROLLBACK');
    console.error('Error saving state to SQLite:', err);
    res.status(500).json({ error: 'Failed to save state to SQLite' });
  }
});

// ============================================================================
// KPLC ACCOUNT + BILL IMPORT API
// No KPLC password, OTP, ID number or session token is ever requested or stored.
// This supports customer-authorised statement import; it is not a direct KPLC API.
// ============================================================================

function validIsoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

app.get('/api/kplc/accounts', async (req, res) => {
  try {
    const rows = await dbAll(`SELECT * FROM kplc_accounts ORDER BY created_at DESC`);
    res.json(rows.map(a => ({
      id: a.id, accountLast4: String(a.account_number || '').slice(-4), label: a.label,
      accountType: a.account_type, supplyType: a.supply_type,
      facilityIds: JSON.parse(a.facility_ids_json || '[]'), notes: a.notes || '',
      status: a.status, createdAt: a.created_at
    })));
  } catch (err) {
    console.error('KPLC account retrieval failed:', err.message);
    res.status(500).json({ error: 'Unable to retrieve KPLC account records' });
  }
});

app.post('/api/kplc/accounts', async (req, res) => {
  try {
    const b = req.body || {};
    const accountNumber = String(b.accountNumber || '').trim().replace(/\s+/g, '');
    const label = String(b.label || '').trim();
    const accountType = ['Personal', 'Institution-authorised'].includes(b.accountType) ? b.accountType : 'Personal';
    const supplyType = ['Postpaid', 'Prepaid', 'Not sure'].includes(b.supplyType) ? b.supplyType : 'Not sure';
    const facilityIds = Array.isArray(b.facilityIds) ? [...new Set(b.facilityIds.map(String))] : [];
    if (!/^[A-Za-z0-9-]{5,24}$/.test(accountNumber)) return res.status(400).json({ error: 'Enter a valid KPLC account or meter reference (5–24 letters, digits or hyphens).' });
    if (!label || label.length > 100) return res.status(400).json({ error: 'Enter an account label (maximum 100 characters).' });
    if (facilityIds.length) {
      const existing = await dbAll(`SELECT id FROM facilities WHERE id IN (${facilityIds.map(() => '?').join(',')})`, facilityIds);
      if (existing.length !== facilityIds.length) return res.status(400).json({ error: 'One or more linked facilities are not in the WattWiz facility register.' });
    }
    const id = 'KPLC-' + crypto.randomUUID();
    const createdAt = new Date().toISOString();
    await dbRun(`INSERT INTO kplc_accounts (id, account_number, label, account_type, supply_type, facility_ids_json, notes, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?)`,
      [id, accountNumber, label, accountType, supplyType, JSON.stringify(facilityIds), String(b.notes || '').slice(0, 2000), createdAt]);
    res.status(201).json({ id, accountLast4: accountNumber.slice(-4), label, accountType, supplyType, facilityIds, notes: String(b.notes || ''), status: 'Active', createdAt });
  } catch (err) {
    if (String(err.message).includes('UNIQUE constraint failed')) return res.status(409).json({ error: 'That KPLC account is already registered.' });
    console.error('KPLC account creation failed:', err.message);
    res.status(500).json({ error: 'Unable to save KPLC account' });
  }
});

app.patch('/api/kplc/accounts/:id', async (req, res) => {
  try {
    const status = req.body?.status;
    if (!['Active', 'Archived'].includes(status)) return res.status(400).json({ error: 'Unsupported account status.' });
    const result = await dbRun(`UPDATE kplc_accounts SET status = ? WHERE id = ?`, [status, req.params.id]);
    if (!result.changes) return res.status(404).json({ error: 'KPLC account not found.' });
    res.json({ status: 'updated' });
  } catch (err) {
    res.status(500).json({ error: 'Unable to update KPLC account' });
  }
});

app.get('/api/kplc/bills', async (req, res) => {
  try {
    const rows = await dbAll(`SELECT * FROM kplc_bills ORDER BY period_end DESC, imported_at DESC`);
    res.json(rows.map(b => ({
      id: b.id, accountId: b.account_id, recordType: b.record_type,
      billReference: b.bill_reference, periodStart: b.period_start, periodEnd: b.period_end,
      recordDate: b.record_date, consumptionKwh: b.consumption_kwh,
      unitsPurchased: b.units_purchased, amountKes: b.amount_kes, dueDate: b.due_date,
      source: b.source, statementFileName: b.statement_file_name,
      hasStatement: Boolean(b.statement_path), status: b.status, notes: b.notes || '',
      importedAt: b.imported_at, verifiedAt: b.verified_at
    })));
  } catch (err) {
    console.error('KPLC bill retrieval failed:', err.message);
    res.status(500).json({ error: 'Unable to retrieve KPLC bill records' });
  }
});

app.post('/api/kplc/bills', async (req, res) => {
  try {
    const b = req.body || {};
    const accountId = String(b.accountId || '');
    const recordType = ['Postpaid consumption bill', 'Prepaid token purchase'].includes(b.recordType) ? b.recordType : '';
    const account = await dbGet(`SELECT id, supply_type FROM kplc_accounts WHERE id = ? AND status = 'Active'`, [accountId]);
    if (!account) return res.status(404).json({ error: 'Select an active registered KPLC account.' });
    if (!recordType) return res.status(400).json({ error: 'Select whether this is a postpaid consumption bill or a prepaid token purchase.' });
    if (account.supply_type === 'Postpaid' && recordType !== 'Postpaid consumption bill') return res.status(400).json({ error: 'This account is registered as postpaid. Import a postpaid consumption bill.' });
    if (account.supply_type === 'Prepaid' && recordType !== 'Prepaid token purchase') return res.status(400).json({ error: 'This account is registered as prepaid. Import a token purchase receipt.' });
    const units = b.units === '' || b.units == null ? null : Number(b.units);
    const amount = b.amountKes === '' || b.amountKes == null ? null : Number(b.amountKes);
    if (units !== null && (!Number.isFinite(units) || units < 0)) return res.status(400).json({ error: 'Units must be a non-negative number.' });
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) return res.status(400).json({ error: 'Amount must be a non-negative number.' });
    const start = b.periodStart || null, end = b.periodEnd || null, recordDate = b.recordDate || null;
    if (start && !validIsoDate(start)) return res.status(400).json({ error: 'Invalid period start date.' });
    if (end && !validIsoDate(end)) return res.status(400).json({ error: 'Invalid period end date.' });
    if (start && end && end < start) return res.status(400).json({ error: 'Billing period end cannot be before its start.' });
    if (recordDate && !validIsoDate(recordDate)) return res.status(400).json({ error: 'Invalid receipt date.' });
    if (recordType === 'Postpaid consumption bill' && (!start || !end || units === null)) return res.status(400).json({ error: 'Postpaid bills require a billing period and kWh consumed.' });
    if (recordType === 'Prepaid token purchase' && (units === null || !recordDate)) return res.status(400).json({ error: 'Prepaid records require units purchased and a purchase date.' });
    if (recordType === 'Postpaid consumption bill') {
      const duplicate = await dbGet(`SELECT id FROM kplc_bills WHERE account_id = ? AND record_type = ? AND period_start = ? AND period_end = ?`, [accountId, recordType, start, end]);
      if (duplicate) return res.status(409).json({ error: 'A postpaid bill for this account and billing period is already recorded.' });
    }
    const id = 'BILL-' + crypto.randomUUID();
    const importedAt = new Date().toISOString();
    const source = String(b.source || 'Manual entry from KPLC MyPower / Self-Service').slice(0, 120);
    await dbRun(`INSERT INTO kplc_bills (id, account_id, record_type, bill_reference, period_start, period_end, record_date, consumption_kwh, units_purchased, amount_kes, due_date, source, statement_file_name, statement_path, status, notes, imported_at, verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'Needs review', ?, ?, NULL)`,
      [id, accountId, recordType, String(b.billReference || '').slice(0, 100), start, end, recordDate,
       recordType === 'Postpaid consumption bill' ? units : null,
       recordType === 'Prepaid token purchase' ? units : null,
       amount, b.dueDate && validIsoDate(b.dueDate) ? b.dueDate : null,
       source, String(b.notes || '').slice(0, 2000), importedAt]);
    res.status(201).json({ id, accountId, recordType, billReference: String(b.billReference || ''), periodStart: start, periodEnd: end, recordDate,
      consumptionKwh: recordType === 'Postpaid consumption bill' ? units : null,
      unitsPurchased: recordType === 'Prepaid token purchase' ? units : null,
      amountKes: amount, dueDate: b.dueDate || null, source, hasStatement: false,
      status: 'Needs review', notes: String(b.notes || ''), importedAt, verifiedAt: null });
  } catch (err) {
    console.error('KPLC bill creation failed:', err.message);
    res.status(500).json({ error: 'Unable to save KPLC bill record' });
  }
});

// Upload only a statement downloaded by the signed-in customer. No login or OTP
// is passed to this endpoint. The PDF is stored outside the public web directory.
app.post('/api/kplc/bills/:id/statement', express.raw({ type: 'application/pdf', limit: '15mb' }), async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length < 8 || req.body.subarray(0, 5).toString() !== '%PDF-') {
      return res.status(400).json({ error: 'Upload a valid PDF statement (maximum 15 MB).' });
    }
    const bill = await dbGet(`SELECT id FROM kplc_bills WHERE id = ?`, [req.params.id]);
    if (!bill) return res.status(404).json({ error: 'Bill record not found.' });
    const uploadDir = path.join(__dirname, 'private_uploads', 'kplc');
    await fs.promises.mkdir(uploadDir, { recursive: true });
    const filePath = path.join(uploadDir, `${req.params.id}.pdf`);
    await fs.promises.writeFile(filePath, req.body, { flag: 'wx' }).catch(async err => {
      if (err.code !== 'EEXIST') throw err;
      await fs.promises.writeFile(filePath, req.body);
    });
    const rawName = decodeURIComponent(String(req.get('X-File-Name') || 'KPLC-statement.pdf')).slice(0, 180);
    const safeName = path.basename(rawName).replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 120) || 'KPLC-statement.pdf';
    await dbRun(`UPDATE kplc_bills SET statement_file_name = ?, statement_path = ? WHERE id = ?`, [safeName, filePath, req.params.id]);
    res.json({ status: 'uploaded', fileName: safeName });
  } catch (err) {
    console.error('KPLC statement upload failed:', err.message);
    res.status(500).json({ error: 'Unable to store the KPLC statement' });
  }
});

app.get('/api/kplc/bills/:id/statement', async (req, res) => {
  try {
    const bill = await dbGet(`SELECT statement_file_name, statement_path FROM kplc_bills WHERE id = ?`, [req.params.id]);
    if (!bill || !bill.statement_path || !fs.existsSync(bill.statement_path)) return res.status(404).json({ error: 'No statement PDF is attached to this bill.' });
    res.download(bill.statement_path, bill.statement_file_name || 'KPLC-statement.pdf');
  } catch (err) {
    res.status(500).json({ error: 'Unable to download the statement' });
  }
});

app.patch('/api/kplc/bills/:id/verify', async (req, res) => {
  try {
    const bill = await dbGet(`SELECT id, statement_path FROM kplc_bills WHERE id = ?`, [req.params.id]);
    if (!bill) return res.status(404).json({ error: 'Bill record not found.' });
    if (!bill.statement_path) return res.status(400).json({ error: 'Attach the source PDF statement before verification.' });
    const verifiedAt = new Date().toISOString();
    await dbRun(`UPDATE kplc_bills SET status = 'Verified', verified_at = ? WHERE id = ?`, [verifiedAt, req.params.id]);
    res.json({ status: 'Verified', verifiedAt });
  } catch (err) {
    res.status(500).json({ error: 'Unable to verify this bill' });
  }
});

// 3. Dedicated POST Endpoint for Direct Sensor / Mobile Field Data Collection (LM35, ACS712, ESP32)
app.post('/api/conditions', async (req, res) => {
  try {
    const { facilityId, metric, date, timeSlot, value, unit, notes } = req.body;
    const id = 'OBS-' + Math.random().toString(36).slice(2, 7).toUpperCase();
    const obsDate = date || new Date().toISOString().slice(0, 10);
    await dbRun(
      `INSERT INTO conditions (id, facilityId, metric, date, timeSlot, value, unit, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, facilityId, metric, obsDate, timeSlot || 'Sensor', String(value), unit || '', notes || 'API ingestion']
    );
    res.status(201).json({ status: 'saved', id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`WattWiz Server running at http://localhost:${PORT}`);
});