-- New kind of bell notification: a reminder of a coming turno or vaccination.
-- Its own migration (and its own run in the SQL Editor) because Postgres cannot use a new enum
-- value in the same transaction that adds it.

alter type public.notification_type add value if not exists 'reminder';
