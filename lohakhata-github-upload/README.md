# Lohakhata

Accounting, bills, payments, WhatsApp payment reminders and ITC tracking for
Umakant Pandey Iron Steel Works. Web app built with Next.js (App Router) and
TypeScript, with Supabase as the database.

## Run locally

```bash
npm install
npm test          # accounting rules (30 tests)
npm run dev       # http://localhost:3000
```

With no environment variables set, the app uses an in-memory store. Data resets
when the server restarts. Use it to try the screens, not to keep books.

## Connect Supabase

1. Create a Supabase project. Open the SQL editor and run
   `supabase/migrations/0001_init.sql`.
2. Insert your company row and note its id:
   ```sql
   insert into companies (name, app_name) values ('Umakant Pandey Iron Steel Works', 'Lohakhata') returning id;
   ```
3. Copy `.env.example` to `.env.local` and fill in:
   - `SUPABASE_URL`: Project URL (Settings, API)
   - `SUPABASE_SERVICE_ROLE_KEY`: service_role key. Server-side only. Never prefix it with `NEXT_PUBLIC_`.
   - `LOHAKHATA_COMPANY_ID`: the id from step 2.
4. Restart `npm run dev`. The app then reads and writes Supabase. Check a
   new party appears in the Supabase `parties` table.

## How the rules are enforced

- Money is stored as integer paise. No floating-point arithmetic touches amounts.
- Every bill and receipt or payment posts balanced double-entry journal lines
  (`src/lib/domain/ledger.ts`). Dashboard receivables, payables and bank balance
  are read from those lines.
- Duplicate invoices (same party, number and financial year) and repeated UTRs
  are blocked in the app and by unique indexes in the database.
- Near-duplicates (same party and amount close in date) need an explicit confirm.
- Reminders repeat every 3 days from the last reminder sent (`src/lib/domain/reminders.ts`).
- ITC results need a note when the result is "Not available" or "Mismatch".
- `audit_logs` rejects UPDATE and DELETE at the database level.

## What is built

- Sales and purchase bills with GST (CGST/SGST or IGST), approvals, reversals and duplicate checks.
- Receipts, payments, expenses, approvals (operator entries wait for an admin).
- Trial balance, profit and loss, balance sheet, GST summary, receivables ageing, registers,
  pending approvals, evidence index and audit trail (`/reports`).
- CSV, Excel (one workbook, one sheet per report) and PDF export (`/api/export`).
- Opening balances by CSV import, posted against Capital (`/opening`, admin only).
- Evidence upload (PDF, JPG, PNG, XLSX, up to 15 MB, checked by content) with a camera
  input for phones (`/evidence`). Local preview serves files from memory.
- Supplier ITC tracker and supplier upload record.
- Sign-in with role-aware navigation when Supabase is connected; sign-out in the sidebar.
- Daily reminder job (`vercel.json`, 03:30 UTC = 09:00 IST): `GET /api/cron/reminders`
  with `Authorization: Bearer $CRON_SECRET`. Without WhatsApp variables it runs as a dry run.
- Installable web app (manifest) that opens full-screen on a phone.

## Not done yet, or not tested here

- **Live Supabase.** Not connected in this sandbox. Run `supabase/migrations/0001_init.sql`
  and `0002_approvals_expenses_evidence.sql`, then fill in `.env.local`.
- **WhatsApp Cloud API sending.** The code is written against the Graph API template
  endpoint but has not been run against Meta. It needs an approved template with two body
  variables (party name, amount), a business phone number, and the `WHATSAPP_*` variables.
  The wa.me button on `/reminders` works without any of this.
- **Native Android and iOS apps.** Not built. The installable web app is the mobile path for now.
- **Vercel deployment and the cron schedule.** Not deployed. Hobby plans allow one daily cron.
- **GSTIN and state code.** Not set in `src/config/company.ts`. Intra- and inter-state
  split uses the bill's own flag, so this does not block posting.
- **Reports are accounting views, not GST returns.** GSTR-1 and GSTR-3B are not produced.
