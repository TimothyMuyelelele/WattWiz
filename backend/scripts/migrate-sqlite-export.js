'use strict';

try { require('dotenv').config(); } catch (err) { /* Optional for migration dry-runs; set variables in the shell or install dependencies. */ }
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { GridFSBucket } = require('mongodb');

const SOURCE_PATH = path.resolve(__dirname, '..', 'migration-source', 'sqlite-export.json');
const MANIFEST_PATH = path.resolve(__dirname, '..', 'migration-source', 'manifest.json');
const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.MONGODB_DB_NAME || 'WattWiz';
const DRY_RUN = process.argv.includes('--dry-run');
const VERIFY_ONLY = process.argv.includes('--verify-only');

const TABLES = {
  settings: { key: row => row.id ?? 1 },
  facilities: { key: row => row.id },
  meters: { key: row => row.id },
  readings: { key: row => row.id },
  audits: { key: row => row.id },
  conditions: { key: row => row.id },
  assets: { key: row => row.id },
  opportunities: { key: row => row.id },
  projects: { key: row => row.id },
  kplc_accounts: { key: row => row.id },
  kplc_bills: { key: row => row.id },
  campus_meter_groups: { key: row => row.id },
  campus_meter_group_facilities: { key: row => `${row.group_id}::${row.facility_id}` },
  campus_energy_records: { key: row => row.id },
  reported_loads: { key: row => row.id },
  campus_portfolio_buildings: { key: row => row.id }
};

function assertFile(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(`Required migration file is missing: ${filePath}`);
}

function validateExport(payload, manifest) {
  const bytes = fs.readFileSync(SOURCE_PATH);
  const digest = crypto.createHash('sha256').update(bytes).digest('hex');
  if (manifest.sha256 && digest !== manifest.sha256) throw new Error('SQLite export SHA-256 does not match the migration manifest. Do not import this file.');
  for (const [table, config] of Object.entries(TABLES)) {
    if (!Array.isArray(payload[table])) throw new Error(`Export is missing collection array: ${table}`);
    const rows = payload[table];
    const ids = new Set();
    for (const row of rows) {
      const key = config.key(row);
      if (key === undefined || key === null || key === '') throw new Error(`A ${table} document has no migration key.`);
      const asString = String(key);
      if (ids.has(asString)) throw new Error(`Duplicate migration key ${asString} in ${table}.`);
      ids.add(asString);
    }
    const expected = manifest.tables?.[table]?.documents;
    if (typeof expected === 'number' && expected !== rows.length) throw new Error(`Manifest count mismatch for ${table}: expected ${expected}, found ${rows.length}.`);
  }
}

async function createIndexes(db) {
  await db.collection('facilities').createIndex({ id: 1 }, { unique: true, sparse: true });
  await db.collection('kplc_accounts').createIndex({ account_number: 1 }, { unique: true });
  await db.collection('kplc_bills').createIndex({ account_id: 1, record_type: 1, period_start: 1, period_end: 1 }, { unique: true, partialFilterExpression: { record_type: 'Postpaid consumption bill' } });
  await db.collection('campus_energy_records').createIndex({ group_id: 1, metric: 1, record_date: 1 });
  await db.collection('campus_energy_records').createIndex({ facility_id: 1, metric: 1 });
  await db.collection('campus_meter_group_facilities').createIndex({ group_id: 1, facility_id: 1 }, { unique: true });
  await db.collection('reported_loads').createIndex({ facility_id: 1, group_id: 1 });
}

async function migrateGridFsFiles(db, payload, client) {
  const rows = payload.kplc_bills || [];
  const bucket = new GridFSBucket(db, { bucketName: 'kplcStatements' });
  let moved = 0;
  for (const row of rows) {
    const sourcePath = row.statement_path;
    if (!sourcePath || !fs.existsSync(sourcePath)) continue;
    const upload = bucket.openUploadStream(`${row.id}-${Date.now()}.pdf`, {
      metadata: { billId: row.id, originalName: row.statement_file_name || 'KPLC-statement.pdf', contentType: 'application/pdf' }
    });
    await pipeline(Readable.from([fs.readFileSync(sourcePath)]), upload);
    row.statement_storage_id = upload.id.toString();
    row.statement_path = null;
    await db.collection('kplc_bills').updateOne({ _id: row.id }, { $set: { statement_storage_id: row.statement_storage_id, statement_path: null } });
    moved += 1;
  }
  return moved;
}

async function main() {
  assertFile(SOURCE_PATH);
  assertFile(MANIFEST_PATH);
  const payload = JSON.parse(fs.readFileSync(SOURCE_PATH, 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  validateExport(payload, manifest);

  console.log(`SQLite export verified: ${manifest.totalDocuments} documents across ${Object.keys(TABLES).length} collections.`);
  console.log(`Export SHA-256: ${manifest.sha256}`);
  for (const [table, config] of Object.entries(TABLES)) console.log(`${table.padEnd(32)} ${String(payload[table].length).padStart(5)} documents`);
  if (DRY_RUN) {
    console.log('\nDRY RUN: no data was written to MongoDB.');
    return;
  }
  if (!MONGODB_URI) throw new Error('Set MONGODB_URI before running the migration.');
  const { MongoClient, GridFSBucket } = require('mongodb');

  const client = new MongoClient(MONGODB_URI, { maxPoolSize: 5, serverSelectionTimeoutMS: 15000, retryWrites: true });
  try {
    await client.connect();
    const db = client.db(DB_NAME);
    await createIndexes(db);

    if (VERIFY_ONLY) {
      console.log(`\nVerifying existing MongoDB database: ${DB_NAME}`);
      let mismatch = false;
      for (const [table, rows] of Object.entries(payload)) {
        if (!TABLES[table]) continue;
        const count = await db.collection(table).countDocuments({});
        const ok = count >= rows.length;
        console.log(`${table.padEnd(32)} source=${String(rows.length).padStart(5)} target=${String(count).padStart(5)} ${ok ? 'OK' : 'MISMATCH'}`);
        if (!ok) mismatch = true;
      }
      if (mismatch) throw new Error('One or more MongoDB collections contain fewer documents than the SQLite source.');
      console.log('\nMIGRATION VERIFICATION PASSED.');
      return;
    }

    console.log(`\nImporting into MongoDB database: ${DB_NAME}`);
    const report = {};
    for (const [table, config] of Object.entries(TABLES)) {
      const rows = payload[table];
      if (!rows.length) {
        report[table] = { source: 0, imported: 0, totalAfter: await db.collection(table).countDocuments({}) };
        continue;
      }
      const operations = rows.map(source => {
        const doc = { ...source, _id: config.key(source) };
        return { updateOne: { filter: { _id: doc._id }, update: { $setOnInsert: doc }, upsert: true } };
      });
      let upserted = 0;
      let matched = 0;
      for (let offset = 0; offset < operations.length; offset += 250) {
        const result = await db.collection(table).bulkWrite(operations.slice(offset, offset + 250), { ordered: true });
        upserted += result.upsertedCount || 0;
        matched += result.matchedCount || 0;
      }
      const totalAfter = await db.collection(table).countDocuments({});
      report[table] = { source: rows.length, upserted, matched, totalAfter };
      console.log(`${table.padEnd(32)} source=${rows.length} upserted=${upserted} matched=${matched} total=${totalAfter}`);
    }

    const movedPdfs = await migrateGridFsFiles(db, payload, client);
    console.log(`\nPDF statements moved to MongoDB GridFS: ${movedPdfs}`);
    const output = { database: DB_NAME, source: manifest.source, sourceSha256: manifest.sha256, migratedAt: new Date().toISOString(), collections: report, gridFsFilesMoved: movedPdfs };
    const reportPath = path.resolve(__dirname, '..', 'migration-source', 'migration-result.json');
    fs.writeFileSync(reportPath, JSON.stringify(output, null, 2));
    console.log(`Migration report written to ${reportPath}`);

    let mismatch = false;
    for (const [table, expected] of Object.entries(TABLES)) {
      const count = await db.collection(table).countDocuments({});
      if (count < payload[table].length) mismatch = true;
    }
    if (mismatch) throw new Error('Post-migration collection counts are lower than the SQLite source. Recheck the migration before deploying.');
    console.log('\nMIGRATION CHECK PASSED: MongoDB contains at least every source document.');
  } finally {
    await client.close();
  }
}

main().catch(err => {
  console.error('\nMIGRATION FAILED:', err.message);
  process.exitCode = 1;
});
