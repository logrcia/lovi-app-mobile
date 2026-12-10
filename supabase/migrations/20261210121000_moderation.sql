-- Superadmin moderation: community reports, hidden content and business review.
--
-- Run after 20261210120000_business_rejected_status (it adds the 'rejected' status used here).
--
-- The superadmin role already exists (account_roles, 20261209120000): ad_admins was merged
-- into it and is_ad_admin() means "is superadmin". Nobody can grant it from the app.
--
--   businesses.review_note     why a superadmin rejected or paused a business; owners read it.
--   memories.hidden_at         hidden by a superadmin: only the pet owner and superadmins see it.
--   memory_comments.hidden_at  same for comments: only the author and superadmins see it.
--   reports                    a user reports a memory or a comment, with a reason.
--   moderate_report()          superadmin: hide, delete or dismiss what was reported.
--   restore_content()          superadmin: show hidden content again.

-- ---------------------------------------------------------------------------
-- businesses — rejection and a note for the owner
-- ---------------------------------------------------------------------------

alter table public.businesses
  add column review_note text check (review_note is null or length(review_note) <= 300);

comment on column public.businesses.review_note is
  'Written by a superadmin when rejecting or pausing; the owner sees it. Owners cannot change it.';

grant update (review_note) on public.businesses to authenticated;

create or replace function public.businesses_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  -- No signed-in user means the dashboard SQL editor or the service role: the API roles can
  -- only write here with a session (see the grants and policies).
  admin boolean := (select auth.uid()) is null or public.is_ad_admin();
  content_changed boolean;
begin
  if tg_op = 'INSERT' then
    if not admin then
      new.status := 'pending';
      new.approved_at := null;
      new.review_note := null;
    elsif new.status = 'approved' then
      new.approved_at := now();
    else
      new.approved_at := null;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.owner_id is distinct from old.owner_id and not admin then
    raise exception 'A business cannot change owner' using errcode = '42501';
  end if;

  if admin then
    if new.status = 'approved' and old.status is distinct from 'approved' then
      new.approved_at := now();
      new.review_note := null;
    elsif new.status is distinct from old.status
          and new.status in ('pending', 'paused', 'rejected') then
      -- An admin's pause, rejection or send-back is final until an admin approves again.
      new.approved_at := null;
    else
      new.approved_at := old.approved_at;
    end if;
    return new;
  end if;

  new.approved_at := old.approved_at;
  new.review_note := old.review_note;

  content_changed :=
    new.name is distinct from old.name
    or new.category is distinct from old.category
    or new.address is distinct from old.address
    or new.phone is distinct from old.phone
    or new.website is distinct from old.website
    or new.logo_path is distinct from old.logo_path
    or new.latitude is distinct from old.latitude
    or new.longitude is distinct from old.longitude;

  -- Editing sends the business (also a rejected one) back to review.
  if content_changed then
    new.status := 'pending';
    new.approved_at := null;
    return new;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'paused' and old.status = 'approved' then
      return new;
    end if;
    if new.status = 'approved' and old.status = 'paused' and old.approved_at is not null then
      return new;
    end if;
    raise exception 'Only an ad admin can approve a business' using errcode = '42501';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Hidden content
-- ---------------------------------------------------------------------------

alter table public.memories add column hidden_at timestamptz;
alter table public.memory_comments add column hidden_at timestamptz;

comment on column public.memories.hidden_at is
  'Set by a superadmin. Hidden memories are visible only to the pet owner and superadmins.';
comment on column public.memory_comments.hidden_at is
  'Set by a superadmin. Hidden comments are visible only to their author and superadmins.';

-- Only a superadmin (or the dashboard) may hide or unhide. Owners keep editing everything else.
create or replace function public.guard_hidden_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (select auth.uid()) is null or public.is_ad_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.hidden_at := null;
  elsif new.hidden_at is distinct from old.hidden_at then
    raise exception 'Only a superadmin can hide or show content' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger memories_guard_hidden_at
  before insert or update on public.memories
  for each row execute function public.guard_hidden_at();

create trigger memory_comments_guard_hidden_at
  before insert or update on public.memory_comments
  for each row execute function public.guard_hidden_at();

-- The read policies below call is_ad_admin() for visitors without a session too; for them it
-- is simply false.
grant execute on function public.is_ad_admin() to anon;

drop policy "memories are publicly readable" on public.memories;

create policy "visible memories are publicly readable"
  on public.memories for select
  to anon, authenticated
  using (
    hidden_at is null
    or public.is_pet_owner(pet_id)
    or public.is_ad_admin()
  );

drop policy "comments are publicly readable" on public.memory_comments;

-- A comment is readable when its memory is (the subquery runs under the memories policy) and
-- the comment itself is not hidden, or you wrote it, or you are a superadmin.
create policy "visible comments are publicly readable"
  on public.memory_comments for select
  to anon, authenticated
  using (
    exists (select 1 from public.memories m where m.id = memory_comments.memory_id)
    and (
      hidden_at is null
      or author_id = (select auth.uid())
      or public.is_ad_admin()
    )
  );

-- ---------------------------------------------------------------------------
-- reports
-- ---------------------------------------------------------------------------

create type public.report_reason as enum ('spam', 'inappropriate', 'harassment', 'other');
create type public.report_target as enum ('memory', 'comment');
create type public.report_status as enum ('pending', 'hidden', 'deleted', 'dismissed');

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type public.report_target not null,
  -- Set null if the content is deleted; the excerpt keeps what it said.
  memory_id uuid references public.memories (id) on delete set null,
  comment_id uuid references public.memory_comments (id) on delete set null,
  reason public.report_reason not null,
  details text check (details is null or length(details) <= 500),
  -- Filled by the database when the report is made.
  content_excerpt text,
  content_owner_id uuid references public.profiles (id) on delete set null,
  status public.report_status not null default 'pending',
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint reports_target_shape check (
    (target_type = 'memory' and comment_id is null)
    or (target_type = 'comment' and memory_id is null)
  )
);

comment on table public.reports is
  'Community reports. Users create them; only superadmins read them all and resolve them through moderate_report().';

create index reports_status_idx on public.reports (status, created_at desc);
create index reports_memory_id_idx on public.reports (memory_id);
create index reports_comment_id_idx on public.reports (comment_id);

-- One pending report per person and target: a second tap does not pile up duplicates.
create unique index reports_one_pending_per_reporter
  on public.reports (reporter_id, target_type, coalesce(memory_id, comment_id))
  where status = 'pending';

create or replace function public.reports_fill()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  excerpt text;
  owner_id uuid;
begin
  new.reporter_id := (select auth.uid());
  new.status := 'pending';
  new.resolved_by := null;
  new.resolved_at := null;

  if new.target_type = 'memory' then
    if new.memory_id is null then
      raise exception 'A memory report needs memory_id' using errcode = '23502';
    end if;
    select concat_ws(' — ', m.title, m.description), p.owner_id
      into excerpt, owner_id
    from public.memories m
    join public.pets p on p.id = m.pet_id
    where m.id = new.memory_id and m.hidden_at is null;
  else
    if new.comment_id is null then
      raise exception 'A comment report needs comment_id' using errcode = '23502';
    end if;
    select c.body, c.author_id
      into excerpt, owner_id
    from public.memory_comments c
    where c.id = new.comment_id and c.hidden_at is null;
  end if;

  if owner_id is null then
    raise exception 'That content does not exist' using errcode = '23503';
  end if;
  if owner_id = new.reporter_id then
    raise exception 'You cannot report your own content' using errcode = '42501';
  end if;

  new.content_excerpt := left(excerpt, 500);
  new.content_owner_id := owner_id;
  return new;
end;
$$;

create trigger reports_fill
  before insert on public.reports
  for each row execute function public.reports_fill();

alter table public.reports enable row level security;

create policy "users report content"
  on public.reports for insert
  to authenticated
  with check (reporter_id = (select auth.uid()));

create policy "users read their reports, superadmins read all"
  on public.reports for select
  to authenticated
  using (reporter_id = (select auth.uid()) or public.is_ad_admin());

-- No update or delete grants: reports are resolved only through moderate_report().
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
grant insert (target_type, memory_id, comment_id, reason, details) on public.reports to authenticated;

-- ---------------------------------------------------------------------------
-- moderate_report() and restore_content() — superadmin only
-- ---------------------------------------------------------------------------
--
-- The decision applies to the reported content, so it resolves every pending report about it.
--   hide     sets hidden_at
--   delete   deletes the memory (with its comments) or the comment. Files in Storage are not
--            removed from SQL; the memory's media file stays orphaned in the bucket.
--   dismiss  leaves the content as it is

create or replace function public.moderate_report(target_report_id uuid, action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  report public.reports%rowtype;
  new_status public.report_status;
begin
  if not public.is_ad_admin() then
    raise exception 'Only a superadmin can moderate' using errcode = '42501';
  end if;

  select * into report from public.reports r where r.id = target_report_id;
  if not found then
    raise exception 'Report not found' using errcode = '23503';
  end if;
  if report.status <> 'pending' then
    raise exception 'That report was already resolved' using errcode = '22023';
  end if;

  if action = 'hide' then
    new_status := 'hidden';
    if report.target_type = 'memory' then
      update public.memories set hidden_at = now() where id = report.memory_id;
    else
      update public.memory_comments set hidden_at = now() where id = report.comment_id;
    end if;
  elsif action = 'delete' then
    new_status := 'deleted';
  elsif action = 'dismiss' then
    new_status := 'dismissed';
  else
    raise exception 'Unknown action %', action using errcode = '22023';
  end if;

  -- Resolve first: deleting the content sets memory_id / comment_id to null afterwards.
  update public.reports r
  set status = new_status, resolved_by = (select auth.uid()), resolved_at = now()
  where r.status = 'pending'
    and r.target_type = report.target_type
    and (
      (report.target_type = 'memory' and r.memory_id = report.memory_id)
      or (report.target_type = 'comment' and r.comment_id = report.comment_id)
    );

  if action = 'delete' then
    if report.target_type = 'memory' then
      delete from public.memories where id = report.memory_id;
    else
      delete from public.memory_comments where id = report.comment_id;
    end if;
  end if;
end;
$$;

revoke execute on function public.moderate_report(uuid, text) from public, anon;
grant execute on function public.moderate_report(uuid, text) to authenticated;

create or replace function public.restore_content(target_type public.report_target, target_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_ad_admin() then
    raise exception 'Only a superadmin can moderate' using errcode = '42501';
  end if;

  if target_type = 'memory' then
    update public.memories set hidden_at = null where id = target_id;
  else
    update public.memory_comments set hidden_at = null where id = target_id;
  end if;
end;
$$;

revoke execute on function public.restore_content(public.report_target, uuid) from public, anon;
grant execute on function public.restore_content(public.report_target, uuid) to authenticated;
