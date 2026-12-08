'use strict';

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const { Readable, pipeline } = require('stream');
const { promisify } = require('util');
const { MongoClient, GridFSBucket, ObjectId } = require('mongodb');

const streamPipeline = promisify(pipeline);
const app = express();
const PORT = Number(process.env.PORT || 3000);
const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB_NAME = process.env.MONGODB_DB_NAME || 'WattWiz';
const ACCESS_PASSWORD = process.env.WATTWIZ_ACCESS_PASSWORD;
const SESSION_SECRET = process.env.WATTWIZ_SESSION_SECRET;
const SESSION_COOKIE = 'wattwiz_session';
const SESSION_HOURS = 8;

let mongoClient;
let mongoDb;
let statementBucket;
let ready = false;
let connectPromise = null;
const loginAttempts = new Map();

function requireEnv() {
  const missing = [];
  if (!MONGODB_URI) missing.push('MONGODB_URI');
  if (!ACCESS_PASSWORD) missing.push('WATTWIZ_ACCESS_PASSWORD');
  if (!SESSION_SECRET || SESSION_SECRET.length < 32) missing.push('WATTWIZ_SESSION_SECRET (at least 32 characters)');
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

function cookieValue(req, name) {
  const raw = String(req.headers.cookie || '');
  for (const piece of raw.split(';')) {
    const [key, ...rest] = piece.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return '';
}

function signSession(expiresAt) {
  const payload = String(expiresAt);
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function isValidSession(req) {
  const token = cookieValue(req, SESSION_COOKIE);
  const [payload, signature] = token.split('.');
  if (!payload || !signature || !/^\d+$/.test(payload)) return false;
  const expiresAt = Number(payload);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function setSessionCookie(res) {
  const expiresAt = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  const token = signSession(expiresAt);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_HOURS * 60 * 60}${secure}`);
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function dbCollection(name) {
  if (!mongoDb) throw new Error('MongoDB has not connected');
  return mongoDb.collection(name);
}

function cleanDocument(doc) {
  if (!doc) return doc;
  const out = { ...doc };
  delete out._id;
  return out;
}

async function all(name, filter = {}, sort = {}) {
  const docs = await dbCollection(name).find(filter).sort(sort).toArray();
  return docs.map(cleanDocument);
}

async function one(name, filter = {}) {
  return cleanDocument(await dbCollection(name).findOne(filter));
}

function keyFor(table, row) {
  if (table === 'campus_meter_group_facilities') return `${row.group_id}::${row.facility_id}`;
  if (table === 'settings') return row.id ?? 1;
  if (row.id !== undefined && row.id !== null) return row.id;
  return `${table}-${crypto.randomUUID()}`;
}

async function upsertDocument(table, row, options = {}) {
  const doc = { ...row };
  const key = keyFor(table, doc);
  doc._id = key;
  if (table === 'assets' && (doc.id === undefined || doc.id === null)) doc.id = key;
  await dbCollection(table).replaceOne({ _id: key }, doc, { upsert: true, ...options });
  return key;
}

async function upsertMany(table, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return;
  const operations = rows.map(source => {
    const doc = { ...source };
    const key = keyFor(table, doc);
    doc._id = key;
    if (table === 'assets' && (doc.id === undefined || doc.id === null)) doc.id = key;
    return { replaceOne: { filter: { _id: key }, replacement: doc, upsert: true } };
  });
  await dbCollection(table).bulkWrite(operations, { ordered: true });
}

async function ensureIndexes() {
  await dbCollection('facilities').createIndex({ id: 1 }, { unique: true, sparse: true });
  await dbCollection('kplc_accounts').createIndex({ account_number: 1 }, { unique: true });
  await dbCollection('kplc_bills').createIndex({ account_id: 1, record_type: 1, period_start: 1, period_end: 1 }, { unique: true, partialFilterExpression: { record_type: 'Postpaid consumption bill' } });
  await dbCollection('campus_energy_records').createIndex({ group_id: 1, metric: 1, record_date: 1 });
  await dbCollection('campus_energy_records').createIndex({ facility_id: 1, metric: 1 });
  await dbCollection('campus_meter_group_facilities').createIndex({ group_id: 1, facility_id: 1 }, { unique: true });
  await dbCollection('reported_loads').createIndex({ facility_id: 1, group_id: 1 });
}

async function seedIfEmpty() {
  const seedPath = path.join(__dirname, 'data', 'campus_seed.json');
  let seed = { facilities: [], groups: [], mappings: [], records: [], loads: [], portfolioBuildings: [] };
  try { seed = require(seedPath); } catch (err) { console.warn('Campus seed file not found; migration data should be loaded before use.'); }

  if (await dbCollection('settings').countDocuments({}) === 0) {
    await upsertDocument('settings', { id: 1, tariff: null, emissionFactor: null, baseYear: null, reportingYear: 2026, academicYearDays: 365, currency: 'KES' });
  }
  if (await dbCollection('facilities').countDocuments({}) === 0 && Array.isArray(seed.facilities)) {
    await upsertMany('facilities', seed.facilities.map(f => ({ id: f.id, name: f.name, type: f.type, group_name: f.group, status: 'Candidate', areaSqFt: null, yearBuilt: null, note: f.note || '', baseline_json: null })));
  }
  const seedSets = [
    ['campus_meter_groups', (seed.groups || []).map(g => ({ id: g.id, account_number: g.accountNumber, label: g.label, meter_name: g.meterName || '', status: g.status || 'Mapped', notes: g.notes || '', mapping_source: g.mappingSource || '', created_at: g.createdAt || new Date().toISOString() }))],
    ['campus_meter_group_facilities', (seed.mappings || []).map(m => ({ group_id: m.groupId, facility_id: m.facilityId, mapping_status: m.status || 'Mapped', notes: m.notes || '' }))],
    ['campus_energy_records', (seed.records || []).map(r => ({ id: r.id, group_id: r.groupId || null, facility_id: r.facilityId || null, metric: r.metric, record_date: r.date || null, period_start: r.periodStart || null, period_end: r.periodEnd || null, period_label: r.periodLabel || '', value: r.value ?? null, unit: r.unit || '', basis: r.basis || '', source: r.source || '', source_page: r.sourcePage ?? null, notes: r.notes || '', series_key: r.seriesKey || '' }))],
    ['reported_loads', (seed.loads || []).map(l => ({ id: l.id, facility_id: l.facilityId || null, group_id: l.groupId || null, section: l.section || '', equipment: l.equipment, category: l.category || 'Other', rating_w: l.ratingW ?? null, quantity: l.quantity ?? null, active_qty: l.activeQty ?? null, hours_per_day: l.hoursPerDay ?? null, daily_kwh: l.dailyKwh ?? null, weekday_kwh: l.weekdayKwh ?? null, saturday_kwh: l.saturdayKwh ?? null, sunday_kwh: l.sundayKwh ?? null, status: l.status || '', source: l.source || '', source_page: l.sourcePage ?? null, basis: l.basis || '', notes: l.notes || '' }))],
    ['campus_portfolio_buildings', (seed.portfolioBuildings || []).map(b => ({ id: b.id, label: b.label, building_type: b.type || '', floor_area_m2: b.floorAreaM2 ?? null, operating_hours: b.operatingHours ?? null, group_id: b.groupId || null, source_label: b.sourceLabel || '', notes: b.notes || '' }))]
  ];
  for (const [table, rows] of seedSets) {
    if (rows.length && await dbCollection(table).countDocuments({}) === 0) await upsertMany(table, rows);
  }
}

async function connectDatabase() {
  requireEnv();
  mongoClient = new MongoClient(MONGODB_URI, {
    maxPoolSize: 10,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 15000,
    connectTimeoutMS: 15000,
    retryWrites: true
  });
  await mongoClient.connect();
  mongoDb = mongoClient.db(MONGODB_DB_NAME);
  statementBucket = new GridFSBucket(mongoDb, { bucketName: 'kplcStatements' });
  await ensureIndexes();
  await seedIfEmpty();
  ready = true;
  console.log(`Connected to MongoDB database "${MONGODB_DB_NAME}"`);
}


async function ensureDatabaseConnected() {
  if (ready) return;

  if (!connectPromise) {
    connectPromise = connectDatabase().catch(async (err) => {
      connectPromise = null;

      if (mongoClient) {
        try {
          await mongoClient.close();
        } catch (closeErr) {
          console.warn('MongoDB cleanup failed:', closeErr.message);
        }
        mongoClient = null;
        mongoDb = null;
        statementBucket = null;
      }

      throw err;
    });
  }

  await connectPromise;
}


// Trust Render/Vercel proxy headers for secure cookie handling.
app.set('trust proxy', 1);
if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN.split(',').map(v => v.trim()), credentials: true }));
}
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', async (req, res, next) => {
  try {
    await ensureDatabaseConnected();
    next();
  } catch (err) {
    console.error('WattWiz database connection failed:', err.message);
    res.status(503).json({
      error: 'WattWiz database is temporarily unavailable.'
    });
  }
});


app.get('/api/health', (req, res) => {
  res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'starting', database: 'MongoDB Atlas', databaseName: MONGODB_DB_NAME, timestamp: new Date().toISOString() });
});

app.post('/api/auth/login', (req, res) => {
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
  const now = Date.now();
  const attempts = loginAttempts.get(ip) || { count: 0, until: 0 };
  if (attempts.until > now && attempts.count >= 8) return res.status(429).json({ error: 'Too many login attempts. Wait 10 minutes and try again.' });
  if (attempts.until <= now) { attempts.count = 0; attempts.until = now + 10 * 60 * 1000; }
  const password = String(req.body?.password || '');
  if (!safeEqual(password, ACCESS_PASSWORD || '')) {
    attempts.count += 1;
    loginAttempts.set(ip, attempts);
    return res.status(401).json({ error: 'Incorrect WattWiz access password.' });
  }
  loginAttempts.delete(ip);
  setSessionCookie(res);
  res.json({ status: 'authenticated', expiresInHours: SESSION_HOURS });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ status: 'logged_out' });
});

// All other API routes require a valid HttpOnly session cookie.
app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path === '/auth/login' || req.path === '/auth/logout') return next();
  if (!isValidSession(req)) return res.status(401).json({ error: 'Your WattWiz session has expired. Sign in again.' });
  next();
});

app.get('/api/auth/status', (req, res) => res.json({ status: 'authenticated', expiresInHours: SESSION_HOURS }));

function validIsoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

function toFrontAccount(a) {
  return { id: a.id, accountLast4: String(a.account_number || '').slice(-4), label: a.label, accountType: a.account_type, supplyType: a.supply_type, facilityIds: JSON.parse(a.facility_ids_json || '[]'), notes: a.notes || '', status: a.status, createdAt: a.created_at };
}

function toFrontBill(b) {
  return { id: b.id, accountId: b.account_id, recordType: b.record_type, billReference: b.bill_reference, periodStart: b.period_start, periodEnd: b.period_end, recordDate: b.record_date, consumptionKwh: b.consumption_kwh, unitsPurchased: b.units_purchased, amountKes: b.amount_kes, dueDate: b.due_date, source: b.source, statementFileName: b.statement_file_name, hasStatement: Boolean(b.statement_storage_id || b.statement_path), status: b.status, notes: b.notes || '', importedAt: b.imported_at, verifiedAt: b.verified_at };
}


// Add or confirm a facility's shared meter mapping.

// Confirm Student Centre's Soweto meter mapping and update related live records.
app.post('/api/campus/mappings/student-centre', async (req, res) => {
  try {
    const groupId = 'mg-soweto-17400755';
    const facilityId = 'student-centre';

    const group = await one('campus_meter_groups', { id: groupId });
    if (!group) {
      return res.status(404).json({ error: 'Soweto meter group not found.' });
    }

    const facility = await one('facilities', { id: facilityId });
    if (!facility) {
      return res.status(404).json({ error: 'Student Centre facility not found.' });
    }

    const mappingNotes =
      'Student Centre assigned to Soweto shared meter account 17400755 by user confirmation.';

    const groupNotes =
      'Confirmed shared meter account 17400755. Includes Hostels G, H, J, Soweto Kitchen, Student Centre and Lecture Theatres 1-3. Historical portfolio consumption and bill amounts remain aggregate values and are not separately allocated to individual facilities.';

    const portfolioNotes =
      'Student Centre is confirmed as part of shared meter account 17400755. This is an aggregate historical meter/portfolio value and cannot be separately attributed to Student Centre.';

    // Keep the facility-to-meter mapping.
    await dbCollection('campus_meter_group_facilities').updateOne(
      { group_id: groupId, facility_id: facilityId },
      {
        $set: {
          mapping_status: 'User mapped',
          notes: mappingNotes
        }
      },
      { upsert: true }
    );

    // Update the shared meter group description.
    await dbCollection('campus_meter_groups').updateOne(
      { id: groupId },
      {
        $set: {
          label: 'Soweto I / Hostels G, H, J / Soweto Kitchen / Student Centre / Lecture Theatres 1-3',
          notes: groupNotes
        }
      }
    );

    // Update Student Centre's facility information.
    await dbCollection('facilities').updateOne(
      { id: facilityId },
      {
        $set: {
          group_name: 'Soweto I shared meter (17400755)',
          note: 'Mapped to Soweto shared meter account 17400755 by user confirmation. Individual historical consumption is not separately available.'
        }
      }
    );

    // Associate Student Centre equipment with the shared meter.
    const loadsResult = await dbCollection('reported_loads').updateMany(
      { facility_id: facilityId },
      {
        $set: {
          group_id: groupId,
          notes: mappingNotes
        }
      }
    );

    // Update notes on historical Soweto aggregate records only.
    // Do not change their consumption or bill values.
    const portfolioResult = await dbCollection('campus_energy_records').updateMany(
      {
        group_id: groupId,
        id: /^portfolio-soweto-i-(kwh|kes)-2026-/
      },
      { $set: { notes: portfolioNotes } }
    );

    // Update the Soweto data-quality note if the record exists.
    await dbCollection('campus_energy_records').updateOne(
      { id: 'portfolio-quality-soweto-i' },
      {
        $set: {
          notes: 'Student Centre mapping to account 17400755 has been confirmed by the user. Retain the aggregate historical Soweto I series. Individual facility consumption and cost allocations cannot be inferred from these aggregate values.'
        }
      }
    );

    res.json({
      status: 'success',
      groupId,
      facilityId,
      equipmentRecordsUpdated: loadsResult.modifiedCount,
      historicalRecordsUpdated: portfolioResult.modifiedCount,
      message: 'Student Centre mapping and related Soweto records updated.'
    });
  } catch (err) {
    console.error('Student Centre meter mapping failed:', err);
    res.status(500).json({
      error: 'Unable to update Student Centre meter mapping.'
    });
  }
});



// Get the complete workspace state expected by the current WattWiz frontend.
app.get('/api/state', async (req, res) => {
  try {
    const names = ['settings','facilities','meters','readings','audits','conditions','assets','opportunities','projects','kplc_accounts','kplc_bills','campus_meter_groups','campus_meter_group_facilities','campus_energy_records','campus_portfolio_buildings','reported_loads'];
    const sorts = [{}, {}, {}, {}, {}, {}, {}, {}, {}, { created_at: -1 }, { period_end: -1, imported_at: -1 }, { account_number: 1 }, { group_id: 1, facility_id: 1 }, { record_date: 1, period_start: 1, id: 1 }, { label: 1 }, { facility_id: 1, section: 1, equipment: 1 }];
    const results = await Promise.all(names.map((n, i) => all(n, {}, sorts[i])));
    const [settingsRows, facilitiesRows, meters, readings, auditsRows, conditions, assets, opportunities, projects, accountRows, billRows, campusGroups, campusMappings, campusRecords, portfolioRows, reportedLoads] = results;
    const settings = settingsRows[0] || { tariff: null, emissionFactor: null, baseYear: null, reportingYear: 2026, academicYearDays: 365, currency: 'KES' };
    const facilities = facilitiesRows.map(f => ({ id: f.id, name: f.name, type: f.type, group: f.group_name, status: f.status, areaSqFt: f.areaSqFt, yearBuilt: f.yearBuilt, note: f.note, baseline: f.baseline_json ? (typeof f.baseline_json === 'string' ? JSON.parse(f.baseline_json) : f.baseline_json) : null }));
    const audits = auditsRows.map(a => ({ id: a.id, facilityId: a.facilityId, title: a.title, type: a.type, date: a.date, lead: a.lead, status: a.status, checks: a.checks_json ? (typeof a.checks_json === 'string' ? JSON.parse(a.checks_json) : a.checks_json) : [], note: a.note }));
    res.json({
      settings, facilities, meters, readings, audits, conditions, assets, opportunities, projects,
      kplcAccounts: accountRows.map(toFrontAccount), bills: billRows.map(toFrontBill),
      campusMeterGroups: campusGroups.map(g => ({ id: g.id, accountNumber: g.account_number, label: g.label, meterName: g.meter_name, status: g.status, notes: g.notes, mappingSource: g.mapping_source })),
      campusMeterGroupFacilities: campusMappings.map(m => ({ groupId: m.group_id, facilityId: m.facility_id, status: m.mapping_status, notes: m.notes })),
      campusEnergyRecords: campusRecords.map(r => ({ id: r.id, groupId: r.group_id, facilityId: r.facility_id, metric: r.metric, date: r.record_date, periodStart: r.period_start, periodEnd: r.period_end, periodLabel: r.period_label, value: r.value, unit: r.unit, basis: r.basis, source: r.source, sourcePage: r.source_page, notes: r.notes, seriesKey: r.series_key })),
      campusPortfolioBuildings: portfolioRows.map(b => ({ id: b.id, label: b.label, type: b.building_type, floorAreaM2: b.floor_area_m2, operatingHours: b.operating_hours, groupId: b.group_id, sourceLabel: b.source_label, notes: b.notes })),
      reportedLoads: reportedLoads.map(l => ({ id: l.id, facilityId: l.facility_id, groupId: l.group_id, section: l.section, equipment: l.equipment, category: l.category, ratingW: l.rating_w, quantity: l.quantity, activeQty: l.active_qty, hoursPerDay: l.hours_per_day, dailyKwh: l.daily_kwh, weekdayKwh: l.weekday_kwh, saturdayKwh: l.saturday_kwh, sundayKwh: l.sunday_kwh, status: l.status, source: l.source, sourcePage: l.source_page, basis: l.basis, notes: l.notes }))
    });
  } catch (err) {
    console.error('Error fetching WattWiz state:', err);
    res.status(500).json({ error: 'Failed to load workspace state from MongoDB' });
  }
});

app.get('/api/campus-energy', async (req, res) => {
  try {
    const [groups, mappings, records, loads, facilities] = await Promise.all([
      all('campus_meter_groups', {}, { account_number: 1 }),
      all('campus_meter_group_facilities', {}, { group_id: 1, facility_id: 1 }),
      all('campus_energy_records', {}, { record_date: 1, period_start: 1, id: 1 }),
      all('reported_loads', {}, { facility_id: 1, section: 1, equipment: 1 }),
      all('facilities', {}, { name: 1 })
    ]);
    res.json({ groups, mappings, records, loads, facilities: facilities.map(f => ({ id: f.id, name: f.name, type: f.type, group_name: f.group_name })) });
  } catch (err) {
    console.error('Campus energy API error:', err);
    res.status(500).json({ error: 'Failed to load campus energy data' });
  }
});

// State sync is intentionally upsert-only: one user's save must not delete records
// created by another session or data imported into other collections.
app.put('/api/state', async (req, res) => {
  const s = req.body;
  if (!s || !Array.isArray(s.facilities)) return res.status(400).json({ error: 'Invalid state payload' });
  try {
    if (s.settings) await upsertDocument('settings', { id: 1, tariff: s.settings.tariff ?? null, emissionFactor: s.settings.emissionFactor ?? null, baseYear: s.settings.baseYear ?? null, reportingYear: s.settings.reportingYear ?? 2026, academicYearDays: s.settings.academicYearDays ?? 365, currency: s.settings.currency || 'KES' });
    await upsertMany('facilities', s.facilities.map(f => ({ id: f.id, name: f.name, type: f.type, group_name: f.group, status: f.status, areaSqFt: f.areaSqFt ?? null, yearBuilt: f.yearBuilt ?? null, note: f.note ?? '', baseline_json: f.baseline ? JSON.stringify(f.baseline) : null })));
    await upsertMany('meters', (s.meters || []).map(m => ({ id: m.id, facilityId: m.facilityId, commodity: m.commodity, kind: m.kind, unit: m.unit, status: m.status, latest: m.latest ?? null, updated: m.updated ?? null, latestDelta: m.latestDelta ?? null, notes: m.notes ?? '' })));
    await upsertMany('readings', (s.readings || []).map(r => ({ id: r.id, meterId: r.meterId, facilityId: r.facilityId, date: r.date, value: r.value, unit: r.unit, cost: r.cost ?? null, delta: r.delta ?? null, source: r.source ?? '' })));
    await upsertMany('audits', (s.audits || []).map(a => ({ id: a.id, facilityId: a.facilityId, title: a.title, type: a.type, date: a.date, lead: a.lead, status: a.status, checks_json: JSON.stringify(a.checks || []), note: a.note ?? '' })));
    await upsertMany('conditions', (s.conditions || []).map(c => ({ id: c.id, facilityId: c.facilityId, metric: c.metric, date: c.date, timeSlot: c.timeSlot, value: c.value, unit: c.unit ?? '', notes: c.notes ?? '' })));
    await upsertMany('assets', (s.assets || []).map(a => ({ id: a.id ?? `ASSET-${crypto.randomUUID()}`, facilityId: a.facilityId, name: a.name, category: a.category, fuel: a.fuel, ratingW: a.ratingW ?? null, quantity: a.quantity ?? null, hours: a.hours ?? null, dailyKwh: a.dailyKwh ?? null, status: a.status, source: a.source ?? '' })));
    await upsertMany('opportunities', (s.opportunities || []).map(o => ({ id: o.id, name: o.name, facilityId: o.facilityId, facility: o.facility, kwh: o.kwh, saving: o.saving, capex: o.capex, fuel: o.fuel, status: o.status, detail: o.detail ?? '', sourcePayback: o.sourcePayback ?? '', verifiedKwh: o.verifiedKwh ?? null, verificationEvidence: o.verificationEvidence ?? null, verifiedOn: o.verifiedOn ?? null })));
    await upsertMany('projects', (s.projects || []).map(p => ({ id: p.id, name: p.name, detail: p.detail ?? '', status: p.status })));
    res.json({ status: 'ok', database: 'MongoDB', syncedAt: new Date().toISOString() });
  } catch (err) {
    console.error('Error saving WattWiz state to MongoDB:', err);
    res.status(500).json({ error: 'Failed to save workspace state to MongoDB' });
  }
});

// KPLC accounts and bills. This is an authorised statement-import workflow, not a direct KPLC API.
app.get('/api/kplc/accounts', async (req, res) => {
  try { res.json((await all('kplc_accounts', {}, { created_at: -1 })).map(toFrontAccount)); }
  catch (err) { console.error('KPLC account retrieval failed:', err); res.status(500).json({ error: 'Unable to retrieve KPLC account records' }); }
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
      const existing = await dbCollection('facilities').find({ id: { $in: facilityIds } }, { projection: { id: 1 } }).toArray();
      if (existing.length !== facilityIds.length) return res.status(400).json({ error: 'One or more linked facilities are not in the WattWiz facility register.' });
    }
    const id = `KPLC-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();
    const row = { id, account_number: accountNumber, label, account_type: accountType, supply_type: supplyType, facility_ids_json: JSON.stringify(facilityIds), notes: String(b.notes || '').slice(0, 2000), status: 'Active', created_at: createdAt };
    await upsertDocument('kplc_accounts', row);
    res.status(201).json(toFrontAccount(row));
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'That KPLC account is already registered.' });
    console.error('KPLC account creation failed:', err);
    res.status(500).json({ error: 'Unable to save KPLC account' });
  }
});

app.patch('/api/kplc/accounts/:id', async (req, res) => {
  try {
    const status = req.body?.status;
    if (!['Active', 'Archived'].includes(status)) return res.status(400).json({ error: 'Unsupported account status.' });
    const result = await dbCollection('kplc_accounts').updateOne({ _id: req.params.id }, { $set: { status } });
    if (!result.matchedCount) return res.status(404).json({ error: 'KPLC account not found.' });
    res.json({ status: 'updated' });
  } catch (err) { res.status(500).json({ error: 'Unable to update KPLC account' }); }
});

app.get('/api/kplc/bills', async (req, res) => {
  try { res.json((await all('kplc_bills', {}, { period_end: -1, imported_at: -1 })).map(toFrontBill)); }
  catch (err) { console.error('KPLC bill retrieval failed:', err); res.status(500).json({ error: 'Unable to retrieve KPLC bill records' }); }
});

app.post('/api/kplc/bills', async (req, res) => {
  try {
    const b = req.body || {};
    const accountId = String(b.accountId || '');
    const recordType = ['Postpaid consumption bill', 'Prepaid token purchase'].includes(b.recordType) ? b.recordType : '';
    const account = await one('kplc_accounts', { _id: accountId, status: 'Active' });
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
      const duplicate = await one('kplc_bills', { account_id: accountId, record_type: recordType, period_start: start, period_end: end });
      if (duplicate) return res.status(409).json({ error: 'A postpaid bill for this account and billing period is already recorded.' });
    }
    const id = `BILL-${crypto.randomUUID()}`;
    const importedAt = new Date().toISOString();
    const row = { id, account_id: accountId, record_type: recordType, bill_reference: String(b.billReference || '').slice(0, 100), period_start: start, period_end: end, record_date: recordDate, consumption_kwh: recordType === 'Postpaid consumption bill' ? units : null, units_purchased: recordType === 'Prepaid token purchase' ? units : null, amount_kes: amount, due_date: b.dueDate && validIsoDate(b.dueDate) ? b.dueDate : null, source: String(b.source || 'Manual entry from KPLC MyPower / Self-Service').slice(0, 120), statement_file_name: null, statement_path: null, statement_storage_id: null, status: 'Needs review', notes: String(b.notes || '').slice(0, 2000), imported_at: importedAt, verified_at: null };
    await upsertDocument('kplc_bills', row);
    res.status(201).json(toFrontBill(row));
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A KPLC bill for this account and period already exists.' });
    console.error('KPLC bill creation failed:', err);
    res.status(500).json({ error: 'Unable to save KPLC bill record' });
  }
});

// Store authorised KPLC PDF statements in MongoDB GridFS, outside public web files.
app.post('/api/kplc/bills/:id/statement', express.raw({ type: 'application/pdf', limit: '15mb' }), async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length < 8 || req.body.subarray(0, 5).toString() !== '%PDF-') return res.status(400).json({ error: 'Upload a valid PDF statement (maximum 15 MB).' });
    const bill = await one('kplc_bills', { _id: req.params.id });
    if (!bill) return res.status(404).json({ error: 'Bill record not found.' });
    const rawName = decodeURIComponent(String(req.get('X-File-Name') || 'KPLC-statement.pdf')).slice(0, 180);
    const safeName = path.basename(rawName).replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 120) || 'KPLC-statement.pdf';
    if (bill.statement_storage_id) {
      try { await statementBucket.delete(new ObjectId(bill.statement_storage_id)); } catch (deleteErr) { console.warn('Previous GridFS statement could not be removed:', deleteErr.message); }
    }
    const upload = statementBucket.openUploadStream(`${req.params.id}-${Date.now()}.pdf`, { metadata: { billId: req.params.id, originalName: safeName, contentType: 'application/pdf' } });
    await streamPipeline(Readable.from([req.body]), upload);
    await dbCollection('kplc_bills').updateOne({ _id: req.params.id }, { $set: { statement_file_name: safeName, statement_storage_id: upload.id.toString(), statement_path: null } });
    res.json({ status: 'uploaded', fileName: safeName });
  } catch (err) {
    console.error('KPLC statement upload failed:', err);
    res.status(500).json({ error: 'Unable to store the KPLC statement' });
  }
});

app.get('/api/kplc/bills/:id/statement', async (req, res) => {
  try {
    const bill = await one('kplc_bills', { _id: req.params.id });
    if (!bill || !bill.statement_storage_id) return res.status(404).json({ error: 'No statement PDF is attached to this bill.' });
    const fileId = new ObjectId(bill.statement_storage_id);
    const file = await mongoDb.collection('kplcStatements.files').findOne({ _id: fileId });
    if (!file) return res.status(404).json({ error: 'Stored statement file was not found.' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${String(bill.statement_file_name || 'KPLC-statement.pdf').replace(/[\r\n"\\]/g, '_')}"`);
    statementBucket.openDownloadStream(fileId).on('error', err => { console.error('GridFS download failed:', err); if (!res.headersSent) res.status(500).end('Unable to download statement'); }).pipe(res);
  } catch (err) { console.error('KPLC statement download failed:', err); res.status(500).json({ error: 'Unable to download the statement' }); }
});

app.patch('/api/kplc/bills/:id/verify', async (req, res) => {
  try {
    const bill = await one('kplc_bills', { _id: req.params.id });
    if (!bill) return res.status(404).json({ error: 'Bill record not found.' });
    if (!bill.statement_storage_id && !bill.statement_path) return res.status(400).json({ error: 'Attach the source PDF statement before verification.' });
    const verifiedAt = new Date().toISOString();
    await dbCollection('kplc_bills').updateOne({ _id: req.params.id }, { $set: { status: 'Verified', verified_at: verifiedAt } });
    res.json({ status: 'Verified', verifiedAt });
  } catch (err) { res.status(500).json({ error: 'Unable to verify this bill' }); }
});

app.post('/api/conditions', async (req, res) => {
  try {
    const { facilityId, metric, date, timeSlot, value, unit, notes } = req.body || {};
    const id = `OBS-${crypto.randomUUID()}`;
    const row = { id, facilityId, metric, date: date || new Date().toISOString().slice(0, 10), timeSlot: timeSlot || 'Sensor', value: String(value ?? ''), unit: unit || '', notes: notes || 'API ingestion' };
    await upsertDocument('conditions', row);
    res.status(201).json({ status: 'saved', id });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.use((err, req, res, next) => {
  console.error('Unhandled WattWiz API error:', err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: 'Unexpected server error' });
});


async function start() {
  try {
    await ensureDatabaseConnected();

    app.listen(PORT, () => {
      console.log(`WattWiz MongoDB API listening on port ${PORT}`);
    });
  } catch (err) {
    console.error('WattWiz could not start:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  start();
}

module.exports = app;
