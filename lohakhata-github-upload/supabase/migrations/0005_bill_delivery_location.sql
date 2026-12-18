-- Sales bills: free-text delivery location, shown under the bill and on the edit form.
alter table bills add column if not exists delivery_location text;
