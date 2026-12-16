-- Lohakhata migration 2: approvals, expenses, evidence attachments, WhatsApp API reminders.
-- Run after 0001_init.sql.

-- ---------------------------------------------------------------- approval workflow
-- Every bill, receipt/payment and expense carries an approval state.
-- Operator entries start pending; only approved entries reach the ledger.
create type approval_status as enum ('pending', 'approved', 'rejected', 'returned');

alter table bills
  add column if not exists approval approval_status not null default 'approved',
  add column if not exists created_by text not null default 'system',
  add column if not exists approved_by text,
  add column if not exists approved_at timestamptz,
  add column if not exists remark text;

alter table payments
  add column if not exists approval approval_status not null default 'approved',
  add column if not exists created_by text not null default 'system',
  add column if not exists approved_by text,
  add column if not exists approved_at timestamptz,
  add column if not exists remark text;

-- Reversing entries (admin only) point at the original record they undo.
alter table payments add column if not exists reversal_of uuid references payments(id);

-- Attachment counts are now derived from the attachments table, not stored on the bill.
alter table bills drop column if exists attachment_count;

-- Who may approve is decided by the server action: only admins approve, so an operator
-- can never approve their own entry. Admins may approve their own entries (direct posting).

-- Rejections and returns need a reason.
alter table bills add constraint bills_remark_required
  check (approval not in ('rejected', 'returned') or (remark is not null and length(trim(remark)) > 0));
alter table payments add constraint payments_remark_required
  check (approval not in ('rejected', 'returned') or (remark is not null and length(trim(remark)) > 0));

-- ---------------------------------------------------------------- expenses
create table if not exists expenses (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  expense_date  date not null,
  fy            text not null check (fy ~ '^[0-9]{4}-[0-9]{2}$'),
  category      text not null check (length(trim(category)) > 0),
  payee         text not null check (length(trim(payee)) > 0),
  amount_paise  bigint not null check (amount_paise > 0),
  mode          payment_mode not null,
  note          text,
  reversal_of   uuid references expenses(id),
  approval      approval_status not null default 'approved',
  created_by    text not null,
  approved_by   text,
  approved_at   timestamptz,
  remark        text,
  created_at    timestamptz not null default now(),
  constraint expenses_remark_required check (approval not in ('rejected', 'returned') or (remark is not null and length(trim(remark)) > 0))
);

create index if not exists expenses_company_fy on expenses (company_id, fy, expense_date);

-- ---------------------------------------------------------------- evidence attachments
create table if not exists attachments (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  target_type   text not null check (target_type in ('bill', 'payment', 'expense')),
  target_id     uuid not null,
  storage_path  text not null unique,
  filename      text not null,
  mime          text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')),
  size_bytes    bigint not null check (size_bytes > 0 and size_bytes <= 15728640),
  sha256        text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  category      text not null,
  uploaded_by   text not null,
  uploaded_at   timestamptz not null default now()
);

create index if not exists attachments_target on attachments (company_id, target_type, target_id);

-- Attachments are never deleted: no delete policy exists, and the app does not expose deletion.
-- Each file's checksum is stored so a changed file can be detected.

-- Private bucket. Files are read only through short-lived signed URLs created by the server.
insert into storage.buckets (id, name, public, file_size_limit)
values ('evidence', 'evidence', false, 15728640)
on conflict (id) do nothing;

-- ---------------------------------------------------------------- reminders: API channel
alter table reminder_logs drop constraint if exists reminder_logs_channel_check;
alter table reminder_logs add constraint reminder_logs_channel_check
  check (channel in ('whatsapp', 'whatsapp_api'));

-- ---------------------------------------------------------------- RLS for new tables
alter table expenses    enable row level security;
alter table attachments enable row level security;

create policy expenses_read on expenses for select using (is_member(company_id));
create policy expenses_insert on expenses for insert with check (is_member(company_id));
create policy expenses_update_admin on expenses for update using (is_admin(company_id)) with check (is_admin(company_id));

create policy attachments_read on attachments for select using (is_member(company_id));
create policy attachments_insert on attachments for insert with check (is_member(company_id));

-- Payments approval is admin-only at the database level too.
create policy payments_update_admin on payments for update using (is_admin(company_id)) with check (is_admin(company_id));

-- Opening balances are changed by admins only.
create policy parties_update_admin on parties for update using (is_admin(company_id)) with check (is_admin(company_id));
