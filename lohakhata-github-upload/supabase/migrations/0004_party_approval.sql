-- Party approval. Operator-created parties (and their opening balances) wait for admin approval
-- and do not reach the books until approved. Existing parties were created by admin, so they are approved.

alter table parties
  add column if not exists approval    text not null default 'approved'
    check (approval in ('pending', 'approved', 'rejected', 'returned')),
  add column if not exists created_by  text not null default 'system',
  add column if not exists approved_by text,
  add column if not exists approved_at timestamptz,
  add column if not exists remark      text;

create index if not exists parties_company_approval_idx on parties (company_id, approval);
