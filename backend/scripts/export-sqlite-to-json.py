#!/usr/bin/env python3
"""Export WattWiz SQLite tables to the stable JSON format used by the MongoDB migrator."""
import argparse
import hashlib
import json
import sqlite3
from datetime import date
from pathlib import Path

TABLES = [
    "settings", "facilities", "meters", "readings", "audits", "conditions", "assets",
    "opportunities", "projects", "kplc_accounts", "kplc_bills", "campus_meter_groups",
    "campus_meter_group_facilities", "campus_energy_records", "reported_loads",
    "campus_portfolio_buildings"
]

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--db", required=True, help="Path to the source wattwiz.db file")
parser.add_argument("--out", default=str(Path(__file__).resolve().parents[1] / "migration-source"), help="Output directory for sqlite-export.json and manifest.json")
args = parser.parse_args()

db_path = Path(args.db).expanduser().resolve()
out_dir = Path(args.out).expanduser().resolve()
if not db_path.is_file():
    raise SystemExit(f"SQLite source not found: {db_path}")
out_dir.mkdir(parents=True, exist_ok=True)

connection = sqlite3.connect(str(db_path))
connection.row_factory = sqlite3.Row
payload = {}
manifest = {"source": "WattWiz SQLite database", "sourceFile": db_path.name, "exportedAt": date.today().isoformat(), "tables": {}}
try:
    existing = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    for table in TABLES:
        if table not in existing:
            raise SystemExit(f"Expected table is missing from SQLite database: {table}")
        rows = [dict(row) for row in connection.execute(f'SELECT * FROM "{table}"').fetchall()]
        payload[table] = rows
        fields = list(rows[0].keys()) if rows else [info[1] for info in connection.execute(f'PRAGMA table_info("{table}")')]
        manifest["tables"][table] = {"documents": len(rows), "fields": fields}
finally:
    connection.close()

export_path = out_dir / "sqlite-export.json"
export_bytes = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
export_path.write_bytes(export_bytes)
manifest["totalDocuments"] = sum(item["documents"] for item in manifest["tables"].values())
manifest["exportBytes"] = len(export_bytes)
manifest["sha256"] = hashlib.sha256(export_bytes).hexdigest()
(out_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"Exported {manifest['totalDocuments']} records across {len(TABLES)} collections.")
print(f"JSON: {export_path}")
print(f"Manifest: {out_dir / 'manifest.json'}")
print(f"SHA-256: {manifest['sha256']}")
