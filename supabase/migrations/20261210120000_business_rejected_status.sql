-- A business request a superadmin turns down. Its own migration (and its own run in the SQL
-- Editor) because Postgres cannot use a new enum value in the same transaction that adds it.

alter type public.business_status add value if not exists 'rejected';
