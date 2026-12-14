# Haberry POS

Haberry POS is a Windows desktop checkout application for one retail counter. It stores the shop catalogue, sales, stock and account movements in SQLite on that PC. Everyday checkout works offline. This version is a pilot for whole-unit sales.

**Start here.** Developers should run `npm run dev`. A cashier should use the installed Windows application. Their databases are separate. Never connect multiple tills to the same SQLite file through a network folder.

## Run from source on Windows

Install Git and Node.js 22.17 or newer with npm. Open a terminal in the parent folder and run the following once.

```powershell
git clone https://github.com/haberrystudio/haberry-pos.git
cd haberry-pos
npm ci
npm run dev
```

For an existing checkout, open a terminal inside the project and run `npm run dev`. Run `npm ci` again after the dependency lockfile changes. The initial installation needs internet access to download Electron and other dependencies.

The development launcher builds the main process, preload bridge and React interface, then opens a Windows application. No browser URL or separate database service is needed. The launcher uses software rendering for compatibility. Changes under `src/renderer` trigger a rebuild and full window reload. Save any open work first. Close the window and rerun the command after changing the backend, preload bridge or build configuration.

| Command | What it does |
| --- | --- |
| `npm run dev` | Build and run with the isolated development profile |
| `npm run typecheck` | Check backend and frontend TypeScript |
| `npm test` | Exercise transactions, refunds and licence logic on temporary data |
| `npm run build` | Write the application bundles to out |
| `node scripts/smoke.cjs` | Launch the built client in a temporary profile, set up a shop, sign in and open New Sale |
| `npm start` | Open the last build using the normal application profile. Avoid on a live checkout PC during development |
| `npm run dist:win` | Build Windows distribution files in release |

## First shop setup

1. Select a shop type and enter the shop name, phone and address. General retail, packaged groceries, clothing and hardware share the same checkout. The mobile profile also shows handset and wallet-service menus.
2. Enter the owner name and choose a four-digit PIN. Keep owner credentials separate from cashier credentials.
3. Enter opening balances once. Cash Drawer, UPI and Card are separate account records. Confirm the opening amounts before selecting Start.
4. Select the owner and enter the PIN. Check Settings for shop details, receipt layout, printers, users and backups.
5. Create the categories and items, including a unique barcode, selling price, cost and opening stock. Use Receive Stock for subsequent deliveries. Avoid entering an opening quantity twice.

## Try one complete transaction

Use the development profile with sample data. Add an item named Tea with a selling price of ₹80, a cost of ₹50 and five units in stock. Assign a barcode from a sample package.

| Action | Expected result |
| --- | --- |
| Open New Sale and scan twice or search and add two units | Two units, ₹160 total |
| Record ₹160 in Cash Drawer and complete | One invoice, three units remaining, cash increases by ₹160 |
| Open Sales History and find the invoice | The original sale remains available for review and reprint |
| Use Return / Exchange to return one unit for cash | Four units in stock and a net cash increase of ₹80 |
| Try to return two more units against that bill | Rejected because only one unit remains returnable |
| Restart the application in the same profile | The sale, return and inventory persist |

Check Day Close against actual cash and settlement records. UPI and Card are bookkeeping entries. Verify the payment on the merchant device before completing a sale. Haberry POS does not collect money or confirm settlement with a payment processor.

### Scanner and printer

Configure a USB barcode scanner as a keyboard with Enter after each code. First test it in a text editor, then scan a known product in New Sale. Verify duplicate scans and unknown codes. For a thermal printer, install the Windows driver, select the printer in Settings, set the paper width and use Test Print. Check long product names, totals, currency characters, cutting and reprints on the exact printer. If paper runs out, check Sales History before retrying. Reprint an existing invoice instead of recording another sale.

## How checkout works

The React window requests operations through a restricted preload API. Electron routes each request to a service in the main process. The sales service checks quantities and payment totals, assigns an invoice number and writes the invoice, items, stock movements and account changes in one SQLite transaction. An insufficient stock error rolls back that transaction. Amounts are stored as integer paise. Enter final selling prices per item. Separate bill discounts and round-off adjustments are blocked.

Returns reference original invoice lines and record a dated adjustment. Duplicate lines and quantities beyond the remaining sold amount are rejected. Credit returns are blocked pending reconciliation support. Keep credit sales disabled operationally if your shop requires automated credit refunds.

| Location | Responsibility |
| --- | --- |
| src/renderer/src/screens | Setup, login, billing, inventory, reports and settings |
| src/renderer/src/components | Navigation, receipts and shared controls |
| src/preload | API exposed to the application window |
| src/main/ipc | Request handlers connecting the UI to services |
| src/main/services | Sales, stock, returns, accounts, printing, licences and backups |
| src/main/db/migrations | Ordered schema changes. Add a new numbered migration and register it in index.ts |
| scripts | Development launcher, build, tests and vendor operations |

## Data, backups and recovery

| Profile | Location |
| --- | --- |
| Development | `.haberry-dev` inside the checkout, excluded from Git |
| Installed Windows app | Normally `%APPDATA%\Haberry POS` for the current Windows user |
| Database within a profile | `data\haberry.db` |
| Snapshots within a profile | `backups\` |
| Local activation state | `license.json` |

At startup the app applies pending migrations and attempts a daily snapshot if one is missing. An always-open till needs manual backups. Use Settings → Backup → Back Up Now after closing the day and before updating. Check the timestamp and copy a verified snapshot to a separate protected drive. A local backup cannot protect against loss of the PC. Treat database files as confidential.

**Recovery drill.** There is no guided restore wizard. Work on an isolated test PC with the same app version. Close the app completely. Preserve the entire existing data directory, including any WAL and SHM files. In a fresh data directory place a copy of the selected snapshot named haberry.db. Never mix a snapshot with another database’s WAL or SHM files. Reopen and compare the last invoice, stock, balances and customer dues against known records. Only plan a live recovery after that check. Keep the original directory for rollback.

## Trial and vendor operations

The first launch starts a local 14-day trial. A signed HBR1 licence is bound to the displayed device ID. Verification runs offline and allows seven days of grace after subscription expiry. Once expired, new checkout is blocked while existing records remain accessible. Replacing hardware may require a new key. There is no online trial registry or immediate remote revocation.

Perform the following only on a trusted vendor computer. A developer cloning the public source does not receive the signing key. For a new independent signing environment run `node scripts/keygen.mjs` once and configure the printed public key in `src/main/services/license.ts` before packaging. Keep the existing key for existing client builds. Changing it invalidates previously issued licences on builds that use the replacement key.

Protect and separately back up `licensing/private.pem` and `licensing/subscriptions.db`. Never send these files to customers. Give the shop only the signed activation string. Confirm payment externally and replace the example shop, device and payment reference below.

```powershell
node scripts/vendor.mjs issue "Sample Retail" 0123456789ABCDEF professional 12 PAYMENT-001
node scripts/vendor.mjs list
node scripts/vendor.mjs reprint PAYMENT-001
```

Use starter, professional or business and either 1 or 12 months. The plan label is administrative. It does not enable separate features. Reuse the same shop and device for renewals with a fresh payment reference. A renewal extends the later of the existing expiry and today. Duplicate payment references are rejected. Reprint retrieves an issued key without extending the subscription. On the shop PC click Activate, verify the device ID and paste the full key.

## Release checks and limitations

Run type checking, transaction tests, build and the smoke test before packaging. The smoke test uses software rendering. On Windows you can point it at a packaged executable with the following commands.

```powershell
$env:POS_EXE = (Resolve-Path 'release\win-unpacked\Haberry POS.exe').Path
node scripts/smoke.cjs
Remove-Item Env:POS_EXE
```

Automated tests do not verify physical receipt output, barcode hardware, settlement, unattended backup recovery or large-catalogue performance. Before using real sales data, test offline restart, payment reconciliation, printer failure, restoration and the installer on a spare PC.

This pilot does not provide a complete Indian GST invoice engine, weighing-scale checkout, shared stock across counters, hosted administration, automated payment verification, cloud backup or signed automatic updates. The Windows pilot is unsigned. Do not deploy it as a multi-counter supermarket system.

## Licence

See [LICENSE](LICENSE) for the MIT licence and copyright notice.
