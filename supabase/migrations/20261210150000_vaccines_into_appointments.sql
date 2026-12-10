-- Vaccinations become turnos of type 'vaccination'.
--
-- The app now records every vaccine as an appointment (consulta, peluquería or vacunación),
-- so the pet's health record and the calendar have a single source. This copies what the
-- vaccines table holds into appointments:
--   * applied_at   → a 'vaccination' turno on that day (the dose that was applied);
--   * next_due_at  → a 'vaccination' turno on that day (the dose that is coming).
-- Vaccines only stored a date, so these turnos get 12:00 Argentina time.
--
-- The vaccines table is NOT dropped: it stays as it is, unused by the app, until you check that
-- every vaccine shows up as a turno. Then it can be removed with:
--   drop table public.vaccines;

insert into public.appointments (pet_id, title, type, starts_at, notes)
select
  v.pet_id,
  v.name,
  'vaccination',
  (v.applied_at + time '12:00') at time zone 'America/Argentina/Buenos_Aires',
  v.notes
from public.vaccines v
where v.applied_at is not null;

insert into public.appointments (pet_id, title, type, starts_at, notes)
select
  v.pet_id,
  v.name,
  'vaccination',
  (v.next_due_at + time '12:00') at time zone 'America/Argentina/Buenos_Aires',
  v.notes
from public.vaccines v
where v.next_due_at is not null;

comment on table public.vaccines is
  'Legacy: copied into appointments (type vaccination) on 2026-12-10. The app no longer reads or writes it.';
