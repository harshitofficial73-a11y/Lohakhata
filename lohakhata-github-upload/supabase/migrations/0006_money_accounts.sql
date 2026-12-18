-- Lohakhata migration 6: money accounts (two savings, one cash, one credit card) for the bank ledger.
-- Run after 0005_bill_delivery_location.sql.

create table if not exists money_accounts (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references companies(id) on delete cascade,
  name                  text not null,
  kind                  text not null check (kind in ('savings', 'cash', 'credit_card')),
  opening_balance_paise bigint not null default 0,
  active                boolean not null default true,
  created_at            timestamptz not null default now(),
  unique (company_id, name)
);
alter table money_accounts enable row level security;

-- Every payment and expense records the account it moved money through.
alter table payments add column if not exists account_id uuid references money_accounts(id);
alter table expenses add column if not exists account_id uuid references money_accounts(id);

-- Provision the four default accounts for every company. Safe to run again.
insert into money_accounts (company_id, name, kind)
select c.id, v.name, v.kind
from companies c
cross join (values
  ('Savings account 1', 'savings'),
  ('Savings account 2', 'savings'),
  ('Cash', 'cash'),
  ('Credit card', 'credit_card')
) as v(name, kind)
where not exists (
  select 1 from money_accounts m where m.company_id = c.id and m.name = v.name
);

-- Existing payments and expenses go to the first savings account of their company.
update payments p set account_id = (
  select m.id from money_accounts m
  where m.company_id = p.company_id and m.kind = 'savings'
  order by m.created_at, m.name limit 1
) where p.account_id is null;

update expenses e set account_id = (
  select m.id from money_accounts m
  where m.company_id = e.company_id and m.kind = 'savings'
  order by m.created_at, m.name limit 1
) where e.account_id is null;
