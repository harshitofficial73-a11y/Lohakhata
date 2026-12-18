-- The fourth account is a cash credit (CC) limit facility, not a credit card.
alter table money_accounts drop constraint if exists money_accounts_kind_check;
update money_accounts set kind = 'cc_limit', name = 'CC limit' where kind = 'credit_card';
alter table money_accounts add constraint money_accounts_kind_check
  check (kind in ('savings', 'cash', 'cc_limit'));
