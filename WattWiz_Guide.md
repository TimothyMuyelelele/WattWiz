# WattWiz — Campus Energy, Decoded

## Historical dashboard update — May to October 2026

This build adds the monthly historical data supplied in the 1 December 2026 dashboard screenshots and the accompanying facility reports. The Analytics page now displays a pair of monthly bar charts (kWh and KES bill amount) for each of the seven reporting units, two university-wide monthly bar charts, a contribution chart/table, a six-month kWh and bill-amount table, an EUI coverage table and anomaly flags. Each meter-group detail page also shows the historical charts for any reporting series linked to that group.

### Consolidated results

The six reporting units in the supplied dashboard data sum to **1,244,964 kWh** and **KES 9,824,765** for May–October 2026. The Group 1 Administration Building report separately provides March–October 2026 KPLC billing data. Adding its May–October values (102,706 kWh and KES 2,616,492) gives a seven-unit audited-portfolio sum of **1,347,670 kWh** and **KES 12,441,257** for May–October 2026. This is a provisional roll-up of the supplied report series, not a certified campus-wide utility total; reporting boundaries, meter mappings and periods still require reconciliation.

Monthly audited-portfolio totals across the seven series:

| Month 2026 | Electricity (kWh) | KPLC bill amount (KES) |
|---|---:|---:|
| May | 219,125 | 1,680,191 |
| June | 137,712 | 1,342,324 |
| July | 123,075 | 1,284,613 |
| August | 221,560 | 2,075,813 |
| September | 323,456 | 3,231,265 |
| October | 322,742 | 2,827,051 |
| **Total** | **1,347,670** | **12,441,257** |

The weighted reported cost is approximately **KES 9.23/kWh** (total reported bill amount divided by total kWh). This is an aggregate of the supplied bill amount series; it is not a tariff setting and should not be interpreted as a uniform tariff for every account.

### Historical reporting units included

| Reporting unit | May–October kWh | May–October bill amount (KES) | EUI data coverage | Meter mapping |
|---|---:|---:|---:|---|
| 2250 Block (Hostels K, L and M) | 105,525 | 1,749,527 | 6/12 months | 24243156 |
| Administration Building | 102,706 | 2,616,492 | 8/12 months in source (March–October) | 17400763 |
| Margaret Thatcher Library | 175,579 | 1,306,008 | 6/12 months | 17400730 |
| Ngeria and surrounding Facilities | 291,687 | 1,906,840 | 6/12 months | 17221110 |
| Soweto I (Soweto Kitchen, Theatres 1–3, Hostels G/H/J and Student Centre in source label) | 399,357 | 3,382,572 | 6/12 months | 17400755, but Student Centre association is unconfirmed |
| Soweto II (source label says Hostels A–G) | 187,404 | 984,643 | 6/12 months | 47760562; source label includes G although user assigns G to 17400755 |
| Technology Building | 85,412 | 495,175 | 6/12 months | No account supplied |

The Administration Building record series includes March and April in its chart (8 total months), while the other six reporting units have May–October only (6 months each). No reporting unit has a complete 12-month record, so the EUI comparison shows coverage status and **does not calculate or annualise EUI**. The Administration floor area was not supplied. The other area values are taken from the supplied dashboard screenshot and MTL report; they should be verified before EUI is calculated.

### Contribution to the audited-portfolio kWh total

| Reporting unit | May–October kWh | Share of seven-unit subtotal |
|---|---:|---:|
| Soweto I | 399,357 | 29.63% |
| Ngeria and surrounding Facilities | 291,687 | 21.64% |
| Soweto II | 187,404 | 13.91% |
| Margaret Thatcher Library | 175,579 | 13.03% |
| 2250 Block (Hostels K/L/M) | 105,525 | 7.83% |
| Administration Building | 102,706 | 7.62% |
| Technology Building | 85,412 | 6.34% |

### Unusually high month flags

The dashboard marks a month when its consumption is at least 30% above the average of the other available months for that reporting unit. The current rule flags nine report-series points:

- 2250 Block: September (+45%) and October (+233%).
- Ngeria and surrounding Facilities: May (+72%).
- Soweto I: September (+174%) and October (+144%).
- Soweto II: May (+61%), September (+84%) and October (+56%).
- Technology Building: May (+37%).

These are investigation prompts, not proof of meter faults or wastage. Occupancy, billing-period cut-offs, data-entry issues, tariff changes and operating schedules should be checked before drawing conclusions.

### Historical data cautions

- **2250 Block / Hostels K, L and M:** The supplied dashboard places 42,156 kWh and KES 584,076 in October. The Group 3 report labels an October bill as 23,619 kWh and KES 628,633; the KPLC statement has a KES 628,633 billing transaction dated 4 October and a KES 584,076 transaction dated 4 November. The supplied May–October dashboard series is retained for charting, and the discrepancy is flagged; it is not silently reconciled.
- **Soweto I:** The dashboard series label includes the Student Centre, but the user's account mapping for 17400755 lists Hostels G/H/J, Soweto Kitchen and Lecture Theatres 1–3 only. Confirm whether the Student Centre belongs to that account.
- **Soweto II:** The report/dashboard label includes Hostel G, while the user mapping assigns Hostel G to 17400755. Keep the historical aggregate as a source-reported series and do not split it to individual hostels until the meter boundary is confirmed.
- **Ngeria:** Group 7 reports a single non-submetered supply covering Halls 1–5, Ngeria cafeteria, Electrical Laboratories, McKay Building and New Lecture Halls. The user's mapping names Ngeria hostels and McKay. Confirm the remaining scope and check that New Lecture Halls do not overlap Lecture Theatres 1–3 on account 17400755.
- **Technology Building:** The dashboard includes it as an audited reporting unit, but no KPLC account number was supplied. Its record is included in the provisional audited-portfolio sum, but it is not connected to one of the six meter groups.
- **Bill amount is not payment:** The KES series are source bill amounts. They do not confirm that each bill was paid; payments, credits and tax adjustments are separate statement transactions.
- **Shared meters:** Monthly bars are at reporting-unit/shared-meter level. They do not represent actual monthly use by each individual building where sub-meters are unavailable. Individual facility inventory estimates remain separate from the monthly account series.

### Export files

The `exports/` folder contains a CSV with the May–October 2026 kWh and bill amount history and two chart sheets (monthly kWh bars and monthly KES bill-amount bars) for all seven reporting units plus the audited-portfolio monthly total.


WattWiz is a Node.js + Express application with a SQLite database and a browser-based campus energy-auditing interface. This build adds a campus-wide shared-meter map, source-backed facility energy profiles, equipment/wattage registers, bill trends and contribution summaries using the supplied Moi University progress reports and KPLC statements.

## What's new in the campus energy build

### Shared-meter groups

The **Campus energy & shared meters** page contains six clickable supply groups. Opening a group displays the buildings associated with that meter, available KPLC/report history, equipment inventories and data-quality notes.

| KPLC account | Meter group | Facilities linked in WattWiz | Mapping basis |
|---|---|---|---|
| `17400755` | Soweto I / Hostels G, H, J / Kitchen / Lecture Theatres 1–3 | Hostel G, Hostel H, Hostel J, Soweto Kitchen, Lecture Theatre 1, 2 and 3 | User-confirmed mapping |
| `47760562` | Hostels A–F | Hostels A, B, C, D, E and F | User-confirmed mapping; Group 6 report supplies the audit evidence |
| `17400763` | Administration Block | Administration Block | User-confirmed dedicated account; Group 1 report says its 315 kVA transformer supplies the Administration Block only |
| `24243156` | Hostels K, L and M | Hostels K, L and M | User-confirmed mapping; Group 3 report and KPLC statement provide pooled audit and bill data |
| `17400730` | Margaret Thatcher Library / School of Information Sciences | Margaret Thatcher Library and School of Information Sciences | User-confirmed library account; School of Information Sciences is a report-scope link and its boundary should be confirmed |
| `17221110` | Ngeria shared powerhouse supply | Ngeria Halls 1–5, Ngeria Mess, Electrical Laboratories, McKay Building and New Lecture Halls | User-confirmed account plus Group 7 report scope; New Lecture Halls identity needs confirmation against the separate Lecture Theatres 1–3 mapping |

The groups are defined once per KPLC account. Shared account consumption and bills are not copied to every associated facility.

### Click-through pages and graphs

- **Campus overview:** six meter cards, latest available kWh and KES bill snapshots, report-backed facility contribution, and a separate historical Ngeria reference section.
- **Meter details:** clickable facilities, shared-meter consumption line charts, bill-amount trends, group-level equipment, facility inventory bars and source/data-quality warnings.
- **Facility details:** equipment-level wattage register, connected and active nameplate watts, reported daily kWh, a facility energy graph, cost/bill evidence and source citations (report title and page).
- **Facility energy & financial register:** searchable-in-practice full table of facilities with mapped account, connected W, active W, daily kWh, direct KPLC bill amounts, labelled modelled allocations and historical/assumed costs. The register can be exported as CSV.
- **Contribution chart:** ranks facilities using the current audit reports' documented daily equipment-inventory estimates. A pooled estimate such as K/L/M remains one combined row where the source does not split it by building.

### Seeded campus data

The initial campus seed contains:

- 6 KPLC meter groups.
- 28 account-to-facility links.
- 284 report-derived energy, bill, cost, source-quality and data-gap records, including the new May–October 2026 portfolio history.
- 355 equipment/load inventory rows, including the equipment inventories in the progress reports and the historic Ngeria reference inventory.
- 24 campus facility seed entries, added without deleting the existing uploaded facility, audit or equipment rows.

The original database records are preserved. The uploaded database had 24 facility rows, 1 audit row and 2 equipment rows before the campus additions. The migration adds the report-backed facilities and campus tables; it does not delete or reset the original field audit or equipment records.

## Data interpretation — please read before relying on totals

### Meter data versus building estimates

A KPLC account with multiple buildings reports one combined consumption and bill. Without sub-meters or measured feeder loads, WattWiz cannot know the true kWh or KES for each building on that account. In those cases:

- The KPLC figure remains at meter-group level.
- Building-level equipment inventories are shown as report estimates.
- Any modelled allocation is explicitly labelled **modelled**, not a sub-meter reading.
- Where no facility-specific figure exists, WattWiz shows a data gap instead of inventing one.

### Important report-specific cases

**Hostels A–F — account 47760562**

- The Group 6 progress report gives equipment-inventory daily totals for A (239.30 kWh/day), B (192.39), E (481.335) and F (437.08). It states Hostels C and D were unoccupied and they are not assigned an active daily inventory figure.
- The report's chart and detailed October bill disagree: its monthly chart labels October at 44,523 kWh, while the detailed KPLC bill shows rate-band quantities totalling approximately 9,089 kWh and a bill amount of KES 291,115. WattWiz preserves the chart series and detailed bill value separately with a reconciliation warning. Do not combine them as though they are the same measurement.
- Facility monthly kWh and cost allocations are modelled from the shared totals and equipment-inventory proportions. They are not actual building meters.

**Hostels G, H, J, Soweto Kitchen and Lecture Theatres 1–3 — account 17400755**

- Group 8 provides daily inventory estimates for Hostel G (294.21 kWh/day), Hostel H (652.862), Hostel J (470.32) and Soweto Kitchen (74.469).
- Group 8 also reports Student Centre inventory at 300.78 kWh/day, but the user did not assign the Student Centre to account 17400755. It remains **unassigned / account mapping pending**.
- Group 8 does not supply a separate building-by-building KPLC bill series for these facilities, nor inventory estimates for Lecture Theatres 1–3. Those facilities appear in the account's facility list but their building-level chart is a visible data gap.
- The report's H and G table totals differ slightly from the sum of the displayed rows (0.08 and 0.10 kWh/day respectively). WattWiz keeps the stated totals and flags the arithmetic checks.

**Hostels K, L and M — account 24243156**

- Group 3 reports one combined inventory estimate of 709.8 kWh/day for K/L/M; it does not provide a defensible individual split.
- Hostel K and L are reported occupied (772 and 722 residents, respectively); Hostel M is reported unoccupied.
- The October 2026 shared KPLC bill is 23,619 kWh and KES 628,633. KPLC statement billing entries are also available. The pooled daily estimate and bill remain group-level values.

**Administration Block — account 17400763**

- Group 1 describes a dedicated 315 kVA transformer serving only the Administration Block, with KPLC and solar PV as the reported power sources.
- The supplied ground-floor and first-floor progress data contribute equipment inventories and monthly KPLC values. The floor inventories are not a substitute for a complete whole-building sub-meter series.

**Margaret Thatcher Library — account 17400730**

- Group 4 describes Margaret Thatcher Library and the School of Information Sciences, with 15,000 m² gross floor area, four floors, and KPLC grid, solar PV and generator sources.
- The report supplies a daily inventory profile: 488.4877 kWh on weekdays, 338.8337 on Saturdays, 204.3977 on Sundays and a 7-day average of approximately 426.5243 kWh/day.
- Group 4 itself does not provide a monthly KPLC bill sequence. The separate May–October 2026 dashboard data supplied by the user is used for the new monthly bar charts; it is not extracted from the Group 4 report. The weekday/Saturday/Sunday inventory profile remains a separate daily estimate.

**Ngeria and McKay — account 17221110**

- Group 7 says one powerhouse meter feeds Ngeria Halls 1–5, Ngeria cafeteria, Electrical Laboratories, McKay Building and New Lecture Halls, with no sub-meters. It notes feeder measurements are pending and that individual buildings cannot be read directly from the main meter.
- Group 7's report says eight monthly bills were obtained for January–July and September 2026, with August missing from that bill set. The separate May–October Ngeria series in the user-supplied dashboard is retained as a distinct report/dashboard series; do not assume it is a one-to-one transcription of the eight bill periods in Group 7 without checking the original statements.
- Group 2's earlier detailed Ngeria equipment estimates and annual costs are from a preliminary 2015 audit. WattWiz shows them in a separate **Historical 2015 baseline** and excludes them from current contribution totals.
- The Group 7 scope includes New Lecture Halls, whereas the user separately assigns Lecture Theatres 1–3 to account 17400755. WattWiz keeps these facility entries separate and flags the boundary for confirmation.
- The Group 7 report removes the pavilion from its scope and says the small Safaricom room is independently metered; neither is included in this shared group.

**Water Treatment Plant and Water Supply Pumping Station — account not supplied**

- Group 5 contains preliminary nameplate/current-based pump calculations and assumes KES 20/kWh for its indicative cost calculations.
- These facilities remain unassigned to a KPLC account until the correct meter/account number is provided. Current-basis and nameplate-basis calculation scenarios are alternatives, not additive consumption.

### What the totals mean

- **Connected W** = nameplate watts × quantity. It is an installed/connected equipment register, not actual simultaneous demand.
- **Active W** = nameplate watts × working quantity where the report records working quantity.
- **Daily kWh** = equipment-inventory or report estimate; its evidence basis is shown on the detail page.
- **KPLC kWh** = consumption recorded for the meter account and its bill period.
- **Bill amount (KES)** = amount billed on a KPLC statement, not proof that the amount was paid. Payment transactions, credits and withholding-tax adjustments are not interchangeable with the billed amount.
- **Modelled cost allocation** = estimated facility share of a shared KPLC bill, based on reported inventory proportions; not a direct utility invoice to that facility.
- **Historical annual cost** = value from the 2015 Ngeria report, not a current 2026 bill.
- **Current documented daily contribution** is a partial subtotal of the facilities with current report inventory values. It is not the complete university's measured consumption because some facilities have no inventory, some shared meters lack sub-meters and some account mappings are pending.
- **Latest available meter subtotal** adds the latest available reading from each account even where billing dates differ. It is labelled as a snapshot subtotal, not a single synchronized monthly campus total.

## Source reports incorporated

The data seed cites source names and page numbers on each record/load row. It uses the supplied:

- Group 1 Week 1 Administration Block report and the Group 1 first-floor progress report.
- Group 3 Hostels K, L and M progress report.
- Group 4 Margaret Thatcher Library and School of Information Sciences progress report.
- Group 5 Main Supply and Water Supply facilities progress report.
- Group 6 Hostels A–F progress report and its embedded October KPLC bill/statement figures.
- Group 7 Ngeria Hostel Water Supply meter progress report.
- Group 8 Soweto II and associated facilities progress report.
- Group 2 preliminary Ngeria audit report (2015), used only as historical reference.
- Uploaded KPLC statement for account 24243156.

## Run locally

Requirements: Node.js LTS and npm.

**Windows setup:** Install the Node.js LTS Windows installer from [nodejs.org](https://nodejs.org/en/download/), keep the option to add Node.js to PATH enabled, finish installation, then close and reopen PowerShell. Confirm that `node -v` and `npm -v` both return version numbers. Open PowerShell in the folder that contains `package.json`, then run:

```powershell
npm install
npm start
```

Then open `http://localhost:3000` in a browser. On startup the server creates the new campus tables and inserts report-derived seed data using `INSERT OR IGNORE`. Re-running the app does not replace existing rows. Do not reuse `node_modules` from another computer or operating system; install dependencies on the machine that will run WattWiz.

The supplied ZIP originally included a Windows-built native SQLite module. Do not reuse `node_modules` from another OS; run `npm install` on the machine that will run WattWiz so the platform-specific SQLite binary is installed.

## KPLC statement import (previous feature)

WattWiz also retains the KPLC account/bill import module. It does not sign in to MyPower, store KPLC passwords/OTP, scrape private pages or call an undocumented third-party KPLC API. An authorised account holder downloads the KPLC PDF and manually records values for review. PDFs are saved outside the public static directory.

## Security and deployment warning

The uploaded Express backend has no user login or role-based access control, and its CORS configuration is permissive. KPLC account references, bills and facility data are sensitive. Keep this build on a trusted local device/network. **Do not expose it publicly or use it for sensitive institutional accounts on a public server** until authentication, role-based access, HTTPS, restricted CORS, file-access authorisation, encrypted backups, audit logging and appropriate data-retention controls are added.

Do not put KPLC credentials, PINs or OTPs into WattWiz. Store statement PDFs securely and back up `private_uploads/kplc/` if it contains genuine KPLC evidence.

## Validation carried out

- `node --check server.js` passed.
- The browser's inline JavaScript passed `node --check`.
- The campus seed/migration was applied to a copy of the uploaded SQLite database.
- The test database retained the original 24 facility rows, 1 audit and 2 equipment records. It contained 6 meter groups, 28 facility links, 284 campus energy records, 355 reported-load rows and 7 historical reporting-unit series.
- The full visual browser test could not be completed in the constrained runtime; the target computer should run `npm install` and verify its site pages before public deployment.
