# WattWiz MongoDB/Vercel deployment checklist

## Before migration
- [ ] Keep `backend/migration-source/wattwiz.sqlite.bak` unchanged as a backup.
- [ ] Create an Atlas Free cluster and a database user restricted to `WattWiz`.
- [ ] Add the migration computer's IP to Atlas Network Access.
- [ ] Put the Atlas URI and strong WattWiz access password into a local `backend/.env`.
- [ ] Run `npm install` in `backend/`.
- [ ] Run `npm run migrate:dry-run`; confirm the 732 source documents.
- [ ] Run `npm run migrate:sqlite` and then `npm run verify:migration`.

## Render API
- [ ] Push the project to a private GitHub repository.
- [ ] Deploy the root `render.yaml` Blueprint.
- [ ] Supply `MONGODB_URI` and `WATTWIZ_ACCESS_PASSWORD` as Render secrets.
- [ ] Keep `MONGODB_DB_NAME=WattWiz` and generated `WATTWIZ_SESSION_SECRET`.
- [ ] Add Render service outbound IP ranges from its Connect → Outbound panel to the Atlas IP access list.
- [ ] Confirm `/api/health` returns `status: ok`.

## Vercel frontend
- [ ] Replace the Render hostname placeholder in `frontend/vercel.json`.
- [ ] Import the same private GitHub repository in Vercel.
- [ ] Set the Vercel Root Directory to `frontend`.
- [ ] Deploy and open the Vercel URL.
- [ ] Sign in with the Render `WATTWIZ_ACCESS_PASSWORD`.

## Application verification
- [ ] Confirm MongoDB Atlas Connected appears in the sidebar.
- [ ] Confirm 48 facilities, six shared-meter groups and their mappings load.
- [ ] Confirm historical graphs, bill/energy analytics and equipment records load.
- [ ] Create a test audit and confirm it remains after refresh.
- [ ] Upload and download a test KPLC PDF statement through the authenticated interface.
- [ ] Sign out; confirm the dashboard/API is inaccessible until sign-in.
- [ ] Keep the SQLite backup until all checks pass.
