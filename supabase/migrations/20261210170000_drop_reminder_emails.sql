-- Lovi does not send reminder mails: remove what the daily mail used.
--
--   due_reminder_emails()            function for the mail Edge Function
--   reminder_emails                  which reminders had been mailed
--   reminder_settings.emails_enabled the "Recibirlos también por mail" switch
--
-- Reminders in the bell and on the phone are unchanged.

drop function if exists public.due_reminder_emails();

drop table if exists public.reminder_emails;

alter table public.reminder_settings drop column if exists emails_enabled;

-- Column grants on the dropped column go away with it. Restated so the permissions are explicit:
-- each account can create its own row and only change the switch.
revoke all on public.reminder_settings from anon, authenticated;
grant select on public.reminder_settings to authenticated;
grant insert (profile_id, enabled) on public.reminder_settings to authenticated;
grant update (enabled) on public.reminder_settings to authenticated;
