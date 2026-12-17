-- Lohakhata migration 3: free-text description on bills and payments.
-- Expenses already store a description in the "note" column.
alter table bills add column if not exists description text;
alter table payments add column if not exists description text;
