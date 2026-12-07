# WattWiz — MongoDB Atlas deployment bundle

This is the MongoDB-backed release of WattWiz. The browser interface remains the current WattWiz application; the Express API now persists workspace and KPLC data in MongoDB Atlas instead of using a local SQLite file at runtime.

## Architecture

- **Frontend:** static HTML/JavaScript deployed from `frontend/` to Vercel.
- **API:** Node.js + Express deployed from `backend/` to Render.
- **Database:** MongoDB Atlas (`WattWiz` database).
- **MongoDB Node.js driver:** `mongodb` 7.10.x; requires Node.js 20.19.0 or later (Node.js 22 is compatible).
- **KPLC statement files:** MongoDB GridFS bucket `kplcStatements` (private; served only through an authenticated API route).
- **Migration source:** the original SQLite backup and JSON export in `backend/migration-source/`.

The Vercel site proxies `/api/*` through `frontend/vercel.json` to the Render API. After creating the Render service, replace `REPLACE-WITH-YOUR-RENDER-SERVICE.onrender.com` in that file with the actual Render hostname, commit and push the change, then redeploy Vercel.

## What is preserved

The migration covers all 16 SQLite tables/collections, preserving the existing field names and document IDs where possible:

- settings
- facilities
- meters
- readings
- audits
- conditions
- assets
- opportunities
- projects
- kplc_accounts
- kplc_bills
- campus_meter_groups
- campus_meter_group_facilities
- campus_energy_records
- reported_loads
- campus_portfolio_buildings

The migration snapshot currently contains 732 documents:

| Collection | Source documents |
|---|---:|
| facilities | 48 |
| audits | 1 |
| assets | 2 |
| campus_meter_groups | 6 |
| campus_meter_group_facilities | 28 |
| campus_energy_records | 284 |
| reported_loads | 355 |
| campus_portfolio_buildings | 7 |
| settings | 1 |
| meters, readings, conditions, opportunities, projects, kplc_accounts, kplc_bills | 0 each |

The six shared-meter accounts and the 28 facility-to-meter relationships are in `campus_meter_groups` and `campus_meter_group_facilities`. The 284 historical energy records and 355 equipment records are transferred without recalculating their original values.

**Note:** the source SQLite snapshot contains no independently imported rows in `kplc_accounts` or `kplc_bills` at export time. Existing report-derived monthly consumption and costs are stored in `campus_energy_records`. New KPLC bills can be imported through the application after deployment.

## 1. Create MongoDB Atlas Free

Use Node.js **20.19.0 or later** (Node.js 22 is supported). The backend uses the official MongoDB Node.js driver `mongodb` **7.10.x**.

1. Create an Atlas account and a new project for WattWiz.
2. Create a **Free (M0)** cluster in a region suitable for the application.
3. Under **Database Access**, create a database user with `readWrite` access to the `WattWiz` database only. This database user is separate from your Atlas website login.
4. Under **Network Access**, add the IP address you will use for the one-time migration. After the Render service is deployed, open its **Connect → Outbound** panel and add the service's outbound IP ranges to Atlas. Avoid `0.0.0.0/0` where possible; it allows connection attempts from any public IP.
5. Copy the Node.js driver connection string from Atlas. Replace the username, password and database name with your values. URL-encode special characters in the database password.

Atlas requires an IP access-list entry and a database user before an application can connect. The Free tier is limited to one Free cluster per project and should be treated as a development/pilot environment. See the official Atlas connection and access-list documentation:

- https://www.mongodb.com/docs/atlas/driver-connection/
- https://www.mongodb.com/docs/atlas/security/ip-access-list/

## 2. Migrate the existing SQLite data

The source backup is `backend/migration-source/wattwiz.sqlite.bak`. The exported, migration-ready data is `backend/migration-source/sqlite-export.json`, with its hash and table counts in `manifest.json`.

On your computer, install **Node.js 22 LTS (20.19.0 or later)** and Python 3. Check that both commands work before continuing:

```powershell
node -v
npm -v
python --version
```

Then open PowerShell in the `backend` directory:

```powershell
Copy-Item .env.example .env
notepad .env
```

Set these values in `.env`:

```dotenv
MONGODB_URI=mongodb+srv://<db-user>:<password>@<cluster-host>/WattWiz?retryWrites=true&w=majority
MONGODB_DB_NAME=WattWiz
WATTWIZ_ACCESS_PASSWORD=<choose-a-long-shared-workspace-password>
WATTWIZ_SESSION_SECRET=<generate-a-random-secret-at-least-32-characters>
NODE_ENV=development
PORT=3000
```

Do not use angle-bracket placeholders literally. On Windows, generate a session secret with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Keep `.env` private; it is excluded by `.gitignore`.

Install dependencies and validate the migration export without writing to Atlas:

```powershell
npm install
npm run migrate:dry-run
```

The dry-run validates the JSON hash, all 16 expected collections, table counts and migration keys. It should report **732 documents**.

Run the import:

```powershell
npm run migrate:sqlite
```

The import uses upserts by each collection's primary key. It does not drop collections or delete records already in Atlas, so re-running the import is safe for the same snapshot. The importer writes a `migration-source/migration-result.json` report with counts.

Verify the Atlas collection counts:

```powershell
npm run verify:migration
```

The verification passes when each Atlas collection contains at least the number of source documents in the manifest. It does not claim that no additional records exist in Atlas.

### If you add more data to SQLite before migration

Regenerate the JSON from the latest SQLite file before importing:

```powershell
python scripts/export-sqlite-to-json.py --db "C:\path\to\latest\wattwiz.db"
npm run migrate:dry-run
npm run migrate:sqlite
```

Keep the SQLite database backup until you have confirmed the data in the online WattWiz application.

## 3. Deploy the API to Render

The root `render.yaml` defines the API service. Push the whole `WattWiz` folder to a **private GitHub repository**. Then in Render:

1. Choose **New → Blueprint** and connect the repository.
2. Review the `wattwiz-api` service. It uses `backend/` as its root directory.
3. When prompted, supply the `MONGODB_URI` and `WATTWIZ_ACCESS_PASSWORD` environment values.
4. The blueprint generates `WATTWIZ_SESSION_SECRET`; retain it as a secret.
5. Keep `MONGODB_DB_NAME=WattWiz` and `NODE_ENV=production`.
6. Deploy and wait for the health check to pass.

The API health check is:

```text
https://YOUR-RENDER-SERVICE.onrender.com/api/health
```

A healthy response reports `status: "ok"` and `database: "MongoDB Atlas"`.

## 4. Connect the Vercel frontend

1. In GitHub, open `frontend/vercel.json`.
2. Replace `REPLACE-WITH-YOUR-RENDER-SERVICE.onrender.com` with the exact Render service hostname (without `https://`).
3. Commit and push the change.
4. In Vercel, import the same repository.
5. Set **Root Directory** to `frontend` and Framework Preset to **Other**. There is no frontend build command; it is a static HTML/JavaScript application.
6. Deploy.

All browser API calls use relative `/api/...` URLs and are forwarded by the Vercel rewrite. The API sets an HttpOnly, Secure, SameSite=Lax session cookie, so the browser does not store the database password or session token in JavaScript storage. The current login is one shared workspace password, not named user accounts.

## 5. First login and smoke test

1. Open the Vercel URL.
2. Enter the `WATTWIZ_ACCESS_PASSWORD` value configured in Render.
3. Confirm that the side status reads **MongoDB Atlas Connected**.
4. Check the dashboard, all six shared-meter groups, facility drill-downs, historical charts, cost charts, equipment tables and contribution view.
5. Create a test audit or observation and confirm it remains after refreshing the page.
6. Test a KPLC PDF import using a non-sensitive test statement, then download it again. The PDF is saved in GridFS, not in the server's temporary filesystem.
7. Sign out and confirm the API requires a new login.

## Security and operating notes

- Never commit `.env`, the Atlas URI, database credentials, the shared app password or session secret.
- The application currently uses a **single shared access password** with an eight-hour signed HttpOnly cookie. This is an access gate, not individual university accounts or role-based access control. Add named users and roles before broad institutional rollout.
- KPLC MyPower passwords and OTPs are not collected or stored. KPLC statements are user-authorised PDF uploads; this is not a direct KPLC API integration.
- KPLC PDFs are stored in GridFS. GridFS is appropriate for file storage within MongoDB, but uploaded PDFs count toward Atlas storage. Keep a separate secure backup of important statements.
- Atlas Free currently provides 0.5 GB storage (including indexes), a 100-operations-per-second throughput limit, up to 500 connections, and one Free cluster per project. Atlas may automatically pause an inactive Free cluster after 30 days with zero connections; it can be resumed. This tier is intended for learning, development and small proof-of-concept deployments, not as a production availability guarantee. Monitor storage and export backups regularly. GridFS PDF attachments consume the same Atlas storage allowance. See https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/.
- Render Free web services sleep after 15 minutes without inbound traffic and can take about a minute to wake up. The first visit after idle may therefore be slow. Render states that Free instances are intended for testing, hobby projects and previews, not production applications. Render Free services also use ephemeral filesystems; WattWiz now stores operational data in Atlas and KPLC PDFs in GridFS rather than relying on local runtime files. See https://render.com/docs/free.
- The current browser interface sends a workspace-state upsert after edits. The MongoDB API intentionally upserts records and does not delete records omitted from a browser payload, reducing accidental loss from stale browser tabs. A record-level change API and audit trail are recommended before multiple simultaneous editors work on the same records.
- The migration export is a snapshot from the supplied SQLite database on 7 December 2026. If the local database changes after that date, regenerate the export before migration.

## Local run after Atlas migration

From `backend/`, with `.env` configured:

```powershell
npm install
npm start
```

Open http://localhost:3000. The backend serves a local copy of the frontend for testing; the online deployment uses Vercel for the frontend and Render for the API.
