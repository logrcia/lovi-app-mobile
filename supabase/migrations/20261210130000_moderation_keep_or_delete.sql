-- Moderation without hiding: a reported memory or comment is either deleted or kept.
--
-- Run after 20261210121000_moderation. Undoes the hidden-content part of it:
--   * memories.hidden_at and memory_comments.hidden_at are dropped, with their guard triggers;
--     the read policies are public again, as they were before;
--   * restore_content() is dropped;
--   * moderate_report() takes 'delete' or 'keep';
--   * report_status 'dismissed' is renamed 'kept'. The value 'hidden' stays in the type
--     (Postgres cannot remove enum values) but nothing writes it any more.

-- ---------------------------------------------------------------------------
-- Read policies back to public, hidden_at removed
-- ---------------------------------------------------------------------------

drop policy "visible memories are publicly readable" on public.memories;
create policy "memories are publicly readable"
  on public.memories for select
  to anon, authenticated
  using (true);

drop policy "visible comments are publicly readable" on public.memory_comments;
create policy "comments are publicly readable"
  on public.memory_comments for select
  to anon, authenticated
  using (true);

revoke execute on function public.is_ad_admin() from anon;

drop trigger memories_guard_hidden_at on public.memories;
drop trigger memory_comments_guard_hidden_at on public.memory_comments;
drop function public.guard_hidden_at();
drop function public.restore_content(public.report_target, uuid);

-- Reports that ended as "hidden" before this change count as kept: the content stays.
update public.reports set status = 'dismissed' where status = 'hidden';

alter table public.memories drop column hidden_at;
alter table public.memory_comments drop column hidden_at;

alter type public.report_status rename value 'dismissed' to 'kept';

-- ---------------------------------------------------------------------------
-- reports_fill() without hidden_at
-- ---------------------------------------------------------------------------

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
    where m.id = new.memory_id;
  else
    if new.comment_id is null then
      raise exception 'A comment report needs comment_id' using errcode = '23502';
    end if;
    select c.body, c.author_id
      into excerpt, owner_id
    from public.memory_comments c
    where c.id = new.comment_id;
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

-- ---------------------------------------------------------------------------
-- moderate_report(): 'delete' or 'keep'
-- ---------------------------------------------------------------------------
--
-- The decision applies to the reported content, so it resolves every pending report about it.
--   delete  deletes the memory (with its comments) or the comment. The memory's media file
--           stays in Storage: files cannot be removed from SQL.
--   keep    leaves the content as it is.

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

  if action = 'delete' then
    new_status := 'deleted';
  elsif action = 'keep' then
    new_status := 'kept';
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

-- ---------------------------------------------------------------------------
-- Content deleted any other way closes its pending reports
-- ---------------------------------------------------------------------------
--
-- When the owner deletes a memory or comment (or a memory goes and takes its comments with
-- it), its pending reports would be left without content. They are closed as 'deleted'.

create or replace function public.close_reports_of_deleted_content()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'memories' then
    update public.reports
    set status = 'deleted', resolved_at = now()
    where status = 'pending' and memory_id = old.id;
  else
    update public.reports
    set status = 'deleted', resolved_at = now()
    where status = 'pending' and comment_id = old.id;
  end if;
  return old;
end;
$$;

create trigger memories_close_reports
  before delete on public.memories
  for each row execute function public.close_reports_of_deleted_content();

create trigger memory_comments_close_reports
  before delete on public.memory_comments
  for each row execute function public.close_reports_of_deleted_content();

-- Pending reports already left without content.
update public.reports
set status = 'deleted', resolved_at = now()
where status = 'pending' and memory_id is null and comment_id is null;
