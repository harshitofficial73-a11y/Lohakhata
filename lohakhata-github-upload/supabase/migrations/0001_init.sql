-- Lohakhata: core accounting schema.
-- Money is stored as bigint paise (never floating point).
-- Run once in the Supabase SQL editor or via `supabase db push`.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- companies
create table if not exists companies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  app_name    text not null default 'Lohakhata',
  gstin       text check (gstin is null or gstin ~ '^[0-9A-Z]{15}$'),
  state_code  text check (state_code is null or state_code ~ '^[0-9]{2}$'),
  created_at  timestamptz not null default now()
);

-- Members of a company. role decides what the app lets them do (enforced in policies below).
create table if not exists company_members (
  company_id  uuid not null references companies(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null check (role in ('admin', 'operator')),
  primary key (company_id, user_id)
);

create or replace function is_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from company_members m
    where m.company_id = cid and m.user_id = auth.uid()
  );
$$;

create or replace function is_admin(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from company_members m
    where m.company_id = cid and m.user_id = auth.uid() and m.role = 'admin'
  );
$$;

-- ---------------------------------------------------------------- parties
create type party_type as enum ('customer', 'supplier', 'both');

create table if not exists parties (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references companies(id) on delete cascade,
  name                  text not null check (length(trim(name)) > 0),
  type                  party_type not null,
  gstin                 text check (gstin is null or gstin ~ '^[0-9A-Z]{15}$'),
  phone                 text check (phone is null or phone ~ '^[0-9]{10,13}$'),
  credit_days           integer not null default 0 check (credit_days >= 0),
  opening_balance_paise bigint not null default 0,
  created_at            timestamptz not null default now(),
  unique (company_id, name)
);

-- ---------------------------------------------------------------- bills (sales and purchase invoices)
create type bill_kind as enum ('sale', 'purchase');
create type itc_status as enum ('unchecked', 'available', 'not_available', 'mismatch');

create table if not exists bills (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  kind             bill_kind not null,
  number           text not null check (length(trim(number)) > 0),
  bill_date        date not null,
  due_date         date not null,
  party_id         uuid not null references parties(id),
  fy               text not null check (fy ~ '^[0-9]{4}-[0-9]{2}$'),
  taxable_paise    bigint not null check (taxable_paise > 0),
  cgst_paise       bigint not null default 0 check (cgst_paise >= 0),
  sgst_paise       bigint not null default 0 check (sgst_paise >= 0),
  igst_paise       bigint not null default 0 check (igst_paise >= 0),
  total_paise      bigint not null check (total_paise > 0),
  itc_status       itc_status,
  itc_checked_on   date,
  itc_note         text,
  attachment_count integer not null default 0 check (attachment_count >= 0),
  created_at       timestamptz not null default now(),
  constraint bills_cgst_equals_sgst check (cgst_paise = sgst_paise),
  constraint bills_no_mixed_tax check (not (igst_paise > 0 and cgst_paise > 0)),
  constraint bills_total_matches check (total_paise = taxable_paise + cgst_paise + sgst_paise + igst_paise),
  constraint bills_due_after_bill check (due_date >= bill_date),
  constraint bills_itc_only_on_purchase check (kind = 'purchase' or itc_status is null),
  constraint bills_note_when_not_available check (
    itc_status not in ('not_available', 'mismatch') or (itc_note is not null and length(trim(itc_note)) > 0)
  )
);

-- Duplicate protection: the same invoice number cannot be entered twice for one party in one FY.
create unique index if not exists bills_unique_invoice
  on bills (company_id, kind, party_id, fy, upper(regexp_replace(number, '\s', '', 'g')));

create index if not exists bills_company_party on bills (company_id, party_id);
create index if not exists bills_company_fy_date on bills (company_id, fy, bill_date);
create index if not exists bills_itc on bills (company_id, itc_status) where kind = 'purchase';

-- ---------------------------------------------------------------- payments (receipts and payments)
create type payment_kind as enum ('receipt', 'payment');
create type payment_mode as enum ('NEFT', 'RTGS', 'IMPS', 'UPI', 'Cheque', 'Cash', 'Other');

create table if not exists payments (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  kind          payment_kind not null,
  payment_date  date not null,
  party_id      uuid not null references parties(id),
  amount_paise  bigint not null check (amount_paise > 0),
  mode          payment_mode not null,
  utr           text check (utr is null or length(trim(utr)) > 0),
  fy            text not null check (fy ~ '^[0-9]{4}-[0-9]{2}$'),
  created_at    timestamptz not null default now()
);

-- Duplicate bank reference protection. This is strict: a repeated UTR is rejected.
-- An admin override with a documented reason is NOT implemented yet; add it as a separate, audited step before enabling it.
create unique index if not exists payments_unique_utr
  on payments (company_id, kind, upper(regexp_replace(utr, '\s', '', 'g')))
  where utr is not null;

create index if not exists payments_company_party on payments (company_id, party_id);

-- ---------------------------------------------------------------- WhatsApp reminder log
create table if not exists reminder_logs (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references companies(id) on delete cascade,
  party_id          uuid not null references parties(id),
  sent_at           timestamptz not null default now(),
  outstanding_paise bigint not null check (outstanding_paise > 0),
  channel           text not null default 'whatsapp' check (channel = 'whatsapp')
);

create index if not exists reminder_logs_party_time on reminder_logs (company_id, party_id, sent_at desc);

-- ---------------------------------------------------------------- audit log (append-only)
create table if not exists audit_logs (
  id          bigint generated always as identity primary key,
  company_id  uuid not null references companies(id) on delete cascade,
  actor       text not null,
  action      text not null,
  record_id   uuid,
  detail      jsonb not null default '{}'::jsonb,
  at          timestamptz not null default now()
);

create or replace function audit_logs_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs is append-only';
end;
$$;

drop trigger if exists audit_logs_no_update on audit_logs;
create trigger audit_logs_no_update before update or delete on audit_logs
  for each row execute function audit_logs_immutable();

-- ---------------------------------------------------------------- row level security
alter table companies       enable row level security;
alter table company_members enable row level security;
alter table parties         enable row level security;
alter table bills           enable row level security;
alter table payments        enable row level security;
alter table reminder_logs   enable row level security;
alter table audit_logs      enable row level security;

-- Any member can read their company's data.
create policy companies_read on companies for select using (is_member(id));
create policy members_read on company_members for select using (user_id = auth.uid());

create policy parties_read on parties for select using (is_member(company_id));
create policy bills_read on bills for select using (is_member(company_id));
create policy payments_read on payments for select using (is_member(company_id));
create policy reminders_read on reminder_logs for select using (is_member(company_id));
create policy audit_read on audit_logs for select using (is_admin(company_id));

-- Operators and admins can enter masters, bills, payments and reminders.
create policy parties_write on parties for insert with check (is_member(company_id));
create policy bills_insert on bills for insert with check (is_member(company_id));
create policy payments_insert on payments for insert with check (is_member(company_id));
create policy reminders_insert on reminder_logs for insert with check (is_member(company_id));
create policy audit_insert on audit_logs for insert with check (is_member(company_id));

-- Only admins change existing bills (ITC checks are admin-reviewed in this version).
-- Operators record ITC checks through the server action, which the admin reviews.
create policy bills_update_admin on bills for update using (is_admin(company_id)) with check (is_admin(company_id));

-- No direct deletes of accounting records. Corrections are made by reversal entries.
-- (No delete policies exist, so deletes are denied for every role under RLS.)
