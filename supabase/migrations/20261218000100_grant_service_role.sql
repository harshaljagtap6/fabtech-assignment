-- Newer Supabase projects do not grant API roles access to new tables automatically.
-- The app talks to the database only from the server, with the service-role (secret) key,
-- so grant that role access. anon / authenticated get nothing (RLS is also on with no policies).

grant usage on schema public to service_role;

grant select, insert, update, delete on table
  contracts, contract_documents, clauses, extraction_runs, obligations, review_events
to service_role;

-- Tables added by future migrations get the same access.
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
