# দোকানের খাতা — Electronics shop inventory, sales and baki app

Owner is a shop owner in Bangladesh, **not a programmer**. Explain in simple words and say exactly what to click or paste. Chat replies to the owner are in simple English (owner asked, 2026-12-31). Code and code comments are in English. The whole app UI is simple everyday Bengali (বাকি, মাল, স্টক, লাভ).

Read `AGENTS.md` too: this Next.js version differs from older ones. Check `node_modules/next/dist/docs/` before using Next APIs.

## Working rules
- Build in stages (below). After each stage: run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; fix failures; explain in simple words what works / what does not / how to test on the phone; commit to Git; **stop and wait for the owner's OK**.
- Do not add features the owner did not ask for.
- Ask only questions that block the work.
- Before any signup, tell the owner about costs, free-plan limits and backups.

## Tech decisions (agreed)
- Next.js App Router + TypeScript + Tailwind. **Static export** (`output: "export"`, no server code) so hosting is free on **Cloudflare Pages**. Owner has a Cloudflare domain and will attach it after the build. Avoid dynamic routes and server features; use query strings for detail pages.
- Supabase (free plan) for Postgres, login, private photo storage. All business rules run in **Postgres functions** (one transaction each): sale, purchase, payment, return, cancel. Use row locks so two phones cannot sell the last item; use a client-made request id so a double tap saves once.
- Free Supabase has **no automatic backups and pauses after 7 days of inactivity**. Planned fix (Stage 6): nightly GitHub Actions dump + keep-alive, an in-app "download backup" button, a tested restore procedure.
- Only the public anon key may be in browser code. Secrets never go in the browser or Git (`.env*` is git-ignored).
- RLS on every table, no public sign-up, `shop_id` + members table so staff can be added later. Photos private.

## Calculation rules (must never break)
- Money = whole **poisha** integers in the Stage 1 code; in the database use `numeric`, never float.
- Weighted average cost: `(oldQty*oldAvg + newQty*newRate) / (oldQty+newQty)`, rounded to poisha. Code: `src/lib/money.ts`.
- Each sale line saves the average cost at sale time, so later purchases never change old profit.
- Profit = price*qty − discount share − saved cost. Whole-sale discount is spread by line value (largest remainder, sums exactly). This is **gross profit before rent/salary**: always label it so in Bengali.
- A baki sale counts as sale and profit on its date; cash received is shown separately.
- Current stock must equal the sum of stock movements. Cancel and return correct stock, profit and baki and stay in history.
- Baki payments go to the oldest unpaid sale first. Return of an item uses the cost saved on the original sale.
- Never sell more than stock (clear Bengali message). A baki needs a customer.
- All dates use Asia/Dhaka (`src/lib/dates.ts`). Number inputs accept Bengali and English digits (`src/lib/bn.ts`).
- If the internet is off, say so; never pretend a sale was saved.
- Test examples: 10 fans bought at ৳2,000 and sold at ৳2,400 → profit ৳4,000. Buy 10 at ৳100 and 10 at ৳120 → average ৳110; sell 5 at ৳150 → profit ৳200.

## Stages and progress
- [x] **Stage 1** — Project setup; clickable Bengali app with sample electronics products (localStorage only). Working: home dashboard, sale flow (cash / part / baki, discount, editable price, stock check, new customer, double-tap guard), product list/search, baki list (view only), settings to reset or remove sample data, offline banner, tests for average cost, profit, discount, stock, part payment, Dhaka dates, Bengali digits. Stubs: মাল কেনা, বাকি আদায়, রিপোর্ট.
- [~] **Stage 2** — Built and tested locally; waiting for the owner to create the Supabase project, run the SQL, and try it. Done: `supabase/migrations/0001_stage2_core.sql` (shops, shop_members, suppliers, products with auto code P-0001, stock_movements, purchases, functions `bootstrap_shop`, `record_stock_in`, `record_stock_correction`, `stock_mismatches`, RLS on every table, column-level grants so stock/avg cost/code cannot be written directly, no deletes) and `0002_product_photos.sql` (private bucket). `src/lib/db.test.ts` runs the real SQL in PGlite (12 tests). App: login (no sign-up screen), first-run shop setup, products (add/edit/photo/supplier/barcode text/archive), stock in (purchase, opening stock, correction with reason, live avg-cost preview, recent movements).
  - **Two modes**: no `.env.local` -> demo mode with sample data (Stage 1 behaviour). With `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_KEY` -> live mode (login + database). In live mode বিক্রি, বাকি, রিপোর্ট and the sales numbers on হোম show "coming soon" until Stages 3-5.
  - Not yet: Excel/CSV import (Stage 5), barcode camera scan (Stage 6), best-seller ordering (needs sales).
  - Decisions: `purchases` is one row per stock-in (single product), no purchase_lines table. `avg_cost` is numeric(14,4). Migrations are pasted by the owner into the Supabase SQL editor, in order. Tell the owner not to enter real data until Stage 6 backups exist.
- [~] **Stage 3** — Built and tested (50 tests incl. 22 SQL tests in `src/lib/sales-db.test.ts`); waiting for the owner to run `supabase/migrations/0003_stage3_sales.sql` and try it. Adds customers, sales, sale_lines (saved `unit_cost`), sale_returns, `record_sale`, `record_return`, `cancel_sale`, `day_summary`, `total_baki`, `allocate_discount`. Screens: real sale flow on the database, sales history `/history` with return and cancel (live mode only), home numbers from `day_summary`.
  - Rules chosen: a **return** is a dated adjustment (reduces that day's sales/profit/cash; goes back to stock at the saved cost via weighted average; reduces the sale's baki first, extra is cash refunded). A **cancel** removes the whole sale (as if it never happened); it is refused if the sale has returns. `sales.due` is a generated column; `sales.paid` is what Stage 4 collections will add to; `paid_at_sale` is the cash at the moment of sale. Stage 4 must also block cancelling a sale that has later collections, and extend `total_baki()` with opening dues.
  - Sale quantity in the UI is whole numbers only; the database allows decimals.
  - Demo mode has no history/return/cancel screen.
- [~] **Stage 4** — Built and tested (75 tests total; `src/lib/baki-db.test.ts` 16 SQL tests, `src/lib/baki.test.ts`); waiting for the owner to run `supabase/migrations/0004_stage4_baki.sql` and try it. Adds `sales.kind` ('sale'|'opening') and `sales.note`, `payments`, `payment_allocations`, `record_payment` (oldest bill first, locks the customer, cannot take more than owed, idempotent), `record_opening_due` (old paper-book baki stored as a bill with no products), `customer_dues(today)` (due, oldest unpaid date, days unpaid, average days to pay weighted by amount), and replaces `cancel_sale` (blocked once a bill got payments) and `day_summary` (cash includes collections; opening dues are never sales or profit).
  - Screens (live mode): `/baki` (age groups 0-7/8-30/31-60/60+ by the customer's oldest unpaid bill, sort by highest due / longest unpaid / slowest payer = max(avg days to pay, days unpaid)), `/collect` (with allocation preview), `/customer/?id=` (ledger, call, editable WhatsApp reminder via wa.me, `src/lib/baki.ts`). Demo mode keeps the old read-only baki list.
  - Not built (not asked): undoing/cancelling a payment entered by mistake.
- [~] **Stage 5** — Built and tested (102 tests; `src/lib/reports-db.test.ts` 20 SQL tests, `importProducts.test.ts`); waiting for the owner to run `supabase/migrations/0005_stage5_reports.sql` and try it. Adds `product_report`, `slow_products`, `running_out`, `product_popularity`, `import_batches` + `import_products` (all-or-nothing, idempotent, max 2000 rows).
  - Screens (live mode): `/reports` tabs (best sellers by qty/amount/profit with today/7/30/month/custom dates; per-product profit table; slow 30/60/90 with money stuck; running out within 14 days; export of products, sales, customers, dues as xlsx/csv), `/import/` (template download, preview with line-numbered errors, only valid rows saved after confirm). Sale grid is sorted by 90-day popularity and searches barcode too. Home already has the dashboard numbers.
  - Safe delete (`0006_safe_delete.sql`, `delete-db.test.ts`): `delete_product` only if never sold (removes its stock-in rows; movement trigger allows delete only inside that function); `delete_customer` (replaced in `0007_delete_customer_anyway.sql` at the owner's explicit demand) deletes ANY customer even with baki: wipes their sales, returns, payments and old-book dues as if never happened, and puts unreturned goods back into stock at the saved cost; the UI warns it cannot be undone. Otherwise product → archive. Buttons: product edit form, customer page. Product form hides extra fields behind "আরও তথ্য". Shop name constant in `src/lib/brand.ts` (গরিব উল্লাহ এন্টারপ্রাইজ).
  - Decisions: slow = stock>0 and no sale for N days (new products never slow). Import template also has opening stock + cost columns (extra convenience). Demo mode shows "coming soon" for reports/import.
- [~] **Stage 6** — Built and tested (119 tests); waiting for the owner to set up the backup secrets and try it on the phone.
  - PWA: `public/manifest.webmanifest`, `public/sw.js` (pages network-first, `/_next/static` + icons cache-first, never touches other origins, never saves business data), `src/components/PwaRegister.tsx` (production only), icons from `scripts/make-icons.mjs`, `public/_headers` (no-cache for sw/manifest). Install box in Settings. Service worker needs https, so it does not register on the local http test link.
  - Barcode: `src/components/BarcodeScanner.tsx` uses the browser's built-in `BarcodeDetector` (Chrome/Android) with a manual-number box as fallback. Sale screen: scan adds the product, unknown barcode offers `/products/?barcode=…` (new-product form prefilled). Product edit form has a scan button for the barcode field. Not done: scanning on the stock-in screen.
  - Backup: `.github/workflows/backup.yml` nightly 02:20 Dhaka (pg_dump data only, public schema, excluding shop_members, gzip, openssl AES-256 with `BACKUP_PASSPHRASE`, 30-day artifact; the live DB connection also keeps the free project awake). Owner adds secrets `SUPABASE_DB_URL` (session pooler string) and `BACKUP_PASSPHRASE` himself, never in chat. In-app "ব্যাকআপ ডাউনলোড" (Settings) = JSON copy of all tables (a safety copy, NOT auto-restorable). Photos are not backed up.
  - Restore: `npm run restore -- file` (`scripts/restore.ts`, `src/lib/restore.ts`), into a fresh project with migrations run; steps in `docs/RESTORE.md`, setup in `docs/BACKUP.md`. Tested end-to-end in PGlite (`restore.test.ts`: dump → encrypt → decrypt → restore → identical sales/profit/baki/stock numbers) and decryption verified against real `openssl enc`. The GitHub workflow itself and a real Supabase restore were NOT run here. Use an ASCII-only passphrase.

## Code map
- `src/lib/` — pure logic with tests (`money.ts`, `sales.ts`, `stats.ts`, `dates.ts`, `bn.ts`), `types.ts`, `sampleData.ts` (all sample records have `isSample: true`), `store.tsx` (Stage 1 localStorage store; Stage 2 replaces it with Supabase).
- `src/app/*` — screens. `src/components/AppShell.tsx` — bottom menu and offline banner.
- Commands: `npm run dev`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (output in `out/`).
