-- Sanctioned limit for CC limit (cash credit) facilities, in paise. Rs 30,00,000 for the existing CC limit account.
alter table money_accounts add column if not exists sanctioned_limit_paise bigint;
update money_accounts set sanctioned_limit_paise = 300000000 where kind = 'cc_limit' and sanctioned_limit_paise is null;
