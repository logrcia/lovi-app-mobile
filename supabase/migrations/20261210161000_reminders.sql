-- Reminders of turnos and vaccinations.
--
-- Run after 20261210160000_reminder_notification_type.
--
--   reminder_settings       per account: reminders on or off, and mails on or off. Private.
--   notifications           new type 'reminder', pointing at an appointment, with no actor.
--   sync_my_reminders()     the app calls it; adds to the bell the turnos that are close:
--                           vaccinations 3 days before, every other turno 1 day before.
--   reminder_emails         which reminders were already mailed, so a mail goes out once.
--   due_reminder_emails()   for the daily mail Edge Function only (service role).
--
-- Rescheduling a turno removes its pending reminders, so the next sync announces the new time.
-- Deleting it removes them through the foreign keys.

-- ---------------------------------------------------------------------------
-- reminder_settings
-- ---------------------------------------------------------------------------

create table public.reminder_settings (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  -- Bell and phone notifications.
  enabled boolean not null default true,
  -- Daily mail. Off unless the person turns it on.
  emails_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

comment on table public.reminder_settings is
  'No row means the defaults: reminders on, mails off.';

create trigger reminder_settings_set_updated_at
  before update on public.reminder_settings
  for each row execute function public.set_updated_at();

alter table public.reminder_settings enable row level security;

create policy "users read their reminder settings"
  on public.reminder_settings for select
  to authenticated
  using (profile_id = (select auth.uid()));

create policy "users create their reminder settings"
  on public.reminder_settings for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

create policy "users update their reminder settings"
  on public.reminder_settings for update
  to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));

revoke all on public.reminder_settings from anon, authenticated;
grant select on public.reminder_settings to authenticated;
grant insert (profile_id, enabled, emails_enabled) on public.reminder_settings to authenticated;
grant update (enabled, emails_enabled) on public.reminder_settings to authenticated;

-- ---------------------------------------------------------------------------
-- notifications — reminders have an appointment and no actor
-- ---------------------------------------------------------------------------

alter table public.notifications
  alter column actor_id drop not null,
  add column appointment_id uuid references public.appointments (id) on delete cascade,
  -- The start time the reminder announces; a rescheduled turno gets a new reminder.
  add column remind_for timestamptz;

alter table public.notifications drop constraint notifications_not_self;
alter table public.notifications add constraint notifications_not_self
  check (actor_id is null or recipient_id <> actor_id);

alter table public.notifications drop constraint notifications_shape;
alter table public.notifications add constraint notifications_shape check (
  (type = 'follow' and actor_id is not null and memory_id is null and comment_id is null
    and appointment_id is null)
  or (type = 'like' and actor_id is not null and memory_id is not null and comment_id is null
    and appointment_id is null)
  or (type = 'comment' and actor_id is not null and memory_id is not null
    and comment_id is not null and appointment_id is null)
  or (type = 'reminder' and actor_id is null and memory_id is null and comment_id is null
    and appointment_id is not null and remind_for is not null)
);

create unique index notifications_reminder_unique
  on public.notifications (recipient_id, appointment_id, remind_for)
  where type = 'reminder';

create index notifications_appointment_id_idx on public.notifications (appointment_id);

comment on table public.notifications is
  'Follow, like and comment rows are written by triggers; reminder rows by sync_my_reminders().';

-- How far ahead each kind of turno is announced.
create or replace function public.reminder_lead(kind public.appointment_type)
returns interval
language sql
immutable
as $$
  select case when kind = 'vaccination' then interval '3 days' else interval '1 day' end;
$$;

create or replace function public.sync_my_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := (select auth.uid());
  added integer;
begin
  if me is null then
    return 0;
  end if;

  if exists (
    select 1 from public.reminder_settings s where s.profile_id = me and not s.enabled
  ) then
    return 0;
  end if;

  insert into public.notifications (recipient_id, type, pet_id, appointment_id, remind_for)
  select me, 'reminder', a.pet_id, a.id, a.starts_at
  from public.appointments a
  join public.pets p on p.id = a.pet_id
  where p.owner_id = me
    and a.starts_at > now()
    and a.starts_at <= now() + public.reminder_lead(a.type)
  on conflict (recipient_id, appointment_id, remind_for) where type = 'reminder' do nothing;

  get diagnostics added = row_count;
  return added;
end;
$$;

revoke execute on function public.sync_my_reminders() from public, anon;
grant execute on function public.sync_my_reminders() to authenticated;

-- A rescheduled turno drops the reminders that announced the old time.
create or replace function public.forget_stale_reminders()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.notifications n
  where n.type = 'reminder'
    and n.appointment_id = new.id
    and n.remind_for is distinct from new.starts_at;
  return null;
end;
$$;

create trigger appointments_forget_stale_reminders
  after update of starts_at on public.appointments
  for each row execute function public.forget_stale_reminders();

-- ---------------------------------------------------------------------------
-- Mails — read and recorded only by the Edge Function (service role)
-- ---------------------------------------------------------------------------

create table public.reminder_emails (
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  starts_at timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (appointment_id, starts_at)
);

comment on table public.reminder_emails is
  'One row per reminder mail sent, so the daily job never mails the same turno twice.';

-- RLS on and no policies: only the service role (which bypasses RLS) reads or writes it.
alter table public.reminder_emails enable row level security;
revoke all on public.reminder_emails from anon, authenticated;
grant select, insert on public.reminder_emails to service_role;

create or replace function public.due_reminder_emails()
returns table (
  appointment_id uuid,
  starts_at timestamptz,
  title text,
  kind public.appointment_type,
  location text,
  pet_name text,
  owner_name text,
  owner_email text
)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.starts_at, a.title, a.type, a.location, p.name, pr.name, u.email
  from public.appointments a
  join public.pets p on p.id = a.pet_id
  join public.profiles pr on pr.id = p.owner_id
  join auth.users u on u.id = p.owner_id
  join public.reminder_settings s on s.profile_id = p.owner_id
  where s.enabled
    and s.emails_enabled
    and u.email is not null
    and a.starts_at > now()
    and a.starts_at <= now() + public.reminder_lead(a.type)
    and not exists (
      select 1 from public.reminder_emails e
      where e.appointment_id = a.id and e.starts_at = a.starts_at
    )
  order by a.starts_at;
$$;

revoke execute on function public.due_reminder_emails() from public, anon, authenticated;
grant execute on function public.due_reminder_emails() to service_role;
