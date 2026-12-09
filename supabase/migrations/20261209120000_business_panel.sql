-- Panel de comercios: account roles, campaigns and per-campaign stats.
--
--   account_roles          one role per account: user (default), business or superadmin.
--                          Clients can read their own role and never write it.
--   ad_admins              replaced by the superadmin role (rows are copied, then dropped).
--   campaigns              ads a business runs; only active ones, within their dates, inside
--                          their radius and with budget left reach the feed.
--   campaign-media         public storage bucket: {business_id}/{campaign_id}/{file}.
--   nearby_campaigns()     what the feed shows, replacing nearby_businesses().
--   ad_events.campaign_id  new rows point at the campaign; older rows are kept as they are.
--   campaign_daily_stats() views and clicks per campaign and day for its business.

-- ---------------------------------------------------------------------------
-- account_roles
-- ---------------------------------------------------------------------------

create type public.account_role as enum ('user', 'business', 'superadmin');

create table public.account_roles (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  role public.account_role not null default 'user',
  updated_at timestamptz not null default now()
);

comment on table public.account_roles is
  'Account role. No row means user. business is set by the database when a business of the account is approved; superadmin is assigned from the dashboard.';

create trigger account_roles_set_updated_at
  before update on public.account_roles
  for each row execute function public.set_updated_at();

alter table public.account_roles enable row level security;

create policy "users read their own role"
  on public.account_roles for select
  to authenticated
  using (profile_id = (select auth.uid()));

-- Read-only for the API: no insert, update or delete grants, so nobody can promote themselves.
revoke all on public.account_roles from anon, authenticated;
grant select on public.account_roles to authenticated;

create or replace function public.current_account_role()
returns public.account_role
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select r.role from public.account_roles r where r.profile_id = (select auth.uid())),
    'user'::public.account_role
  );
$$;

revoke execute on function public.current_account_role() from public, anon;
grant execute on function public.current_account_role() to authenticated;

-- Every existing ad admin becomes a superadmin.
insert into public.account_roles (profile_id, role)
select a.profile_id, 'superadmin'
from public.ad_admins a
on conflict (profile_id) do update set role = 'superadmin';

-- Same name and signature, so every policy and function that calls it keeps working.
create or replace function public.is_ad_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.account_roles r
    where r.profile_id = (select auth.uid()) and r.role = 'superadmin'
  );
$$;

drop table public.ad_admins;

-- ---------------------------------------------------------------------------
-- The business role follows the account's businesses
-- ---------------------------------------------------------------------------
--
-- An account is a business while it has at least one business an admin approved (running or
-- paused). A pending request alone does not make it one. Superadmins are never touched.

create or replace function public.sync_business_role(target_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  is_business boolean;
begin
  if target_profile_id is null then
    return;
  end if;

  if exists (
    select 1 from public.account_roles r
    where r.profile_id = target_profile_id and r.role = 'superadmin'
  ) then
    return;
  end if;

  select exists (
    select 1 from public.businesses b
    where b.owner_id = target_profile_id and b.status in ('approved', 'paused')
  ) into is_business;

  if is_business then
    insert into public.account_roles (profile_id, role)
    values (target_profile_id, 'business')
    on conflict (profile_id) do update set role = 'business';
  else
    delete from public.account_roles r where r.profile_id = target_profile_id;
  end if;
end;
$$;

revoke execute on function public.sync_business_role(uuid) from public, anon, authenticated;

create or replace function public.businesses_sync_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.sync_business_role(old.owner_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    perform public.sync_business_role(new.owner_id);
  end if;
  return null;
end;
$$;

create trigger businesses_sync_role
  after insert or update of status, owner_id or delete on public.businesses
  for each row execute function public.businesses_sync_role();

-- Accounts that already have an approved or paused business.
select public.sync_business_role(owner_id)
from (select distinct owner_id from public.businesses) owners;

-- ---------------------------------------------------------------------------
-- campaigns
-- ---------------------------------------------------------------------------

create type public.campaign_status as enum ('draft', 'active', 'paused', 'ended');

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 80),
  body text not null default '' check (length(body) <= 280),
  image_path text check (image_path is null or length(image_path) <= 300),
  starts_on date not null,
  ends_on date not null,
  budget_usd numeric(10, 2) not null check (budget_usd > 0 and budget_usd <= 1000000),
  status public.campaign_status not null default 'draft',
  radius_km numeric(5, 1) not null default 5 check (radius_km between 0.5 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaigns_dates_check check (ends_on >= starts_on)
);

comment on table public.campaigns is
  'Ads a business runs in the feed. Shown only when active, within starts_on..ends_on (Buenos Aires dates), inside radius_km and while the estimated spend is under budget_usd.';
comment on column public.campaigns.image_path is
  'Object path inside the campaign-media bucket, not a URL.';

create index campaigns_business_id_idx on public.campaigns (business_id);
create index campaigns_status_idx on public.campaigns (status);

create trigger campaigns_set_updated_at
  before update on public.campaigns
  for each row execute function public.set_updated_at();

-- A campaign can only be created by an approved (or paused) business, and only turned on while
-- the business is approved. Superadmins and the dashboard skip the check.
create or replace function public.campaigns_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  business_status public.business_status;
begin
  if (select auth.uid()) is null or public.is_ad_admin() then
    return new;
  end if;

  select b.status into business_status from public.businesses b where b.id = new.business_id;

  if business_status is null or business_status = 'pending' then
    raise exception 'The business has to be approved before running campaigns'
      using errcode = '42501';
  end if;

  if new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active')
     and business_status <> 'approved' then
    raise exception 'The business is paused, so its campaigns cannot be activated'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger campaigns_guard
  before insert or update on public.campaigns
  for each row execute function public.campaigns_guard();

alter table public.campaigns enable row level security;

-- Budgets and drafts are private: only the business's owner and superadmins read campaigns.
-- The feed reads them through nearby_campaigns(), which exposes only what the card shows.
create policy "business managers read their campaigns"
  on public.campaigns for select
  to authenticated
  using (public.can_manage_business(business_id));

create policy "business managers create campaigns"
  on public.campaigns for insert
  to authenticated
  with check (public.can_manage_business(business_id));

create policy "business managers update campaigns"
  on public.campaigns for update
  to authenticated
  using (public.can_manage_business(business_id))
  with check (public.can_manage_business(business_id));

create policy "business managers delete campaigns"
  on public.campaigns for delete
  to authenticated
  using (public.can_manage_business(business_id));

revoke all on public.campaigns from anon, authenticated;
grant select on public.campaigns to authenticated;
grant insert (business_id, title, body, image_path, starts_on, ends_on, budget_usd, status, radius_km)
  on public.campaigns to authenticated;
-- business_id is left out: a campaign never moves to another business.
grant update (title, body, image_path, starts_on, ends_on, budget_usd, status, radius_km)
  on public.campaigns to authenticated;
grant delete on public.campaigns to authenticated;

-- ---------------------------------------------------------------------------
-- Storage — campaign-media bucket, {business_id}/{campaign_id}/{file}
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'campaign-media',
  'campaign-media',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- `path_pet_id` reads the first folder as a uuid; here it is the business id.
create policy "campaign media is publicly readable"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'campaign-media');

create policy "business managers upload campaign media"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'campaign-media'
    and public.can_manage_business(public.path_pet_id(name))
  );

create policy "business managers update campaign media"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'campaign-media'
    and public.can_manage_business(public.path_pet_id(name))
  )
  with check (
    bucket_id = 'campaign-media'
    and public.can_manage_business(public.path_pet_id(name))
  );

create policy "business managers delete campaign media"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'campaign-media'
    and public.can_manage_business(public.path_pet_id(name))
  );

-- ---------------------------------------------------------------------------
-- ad_events — point new rows at the campaign
-- ---------------------------------------------------------------------------
--
-- business_id, place_id and place_name keep being filled, so the monetization panel and the
-- history of deleted campaigns keep working. Deleting a campaign leaves its events with
-- campaign_id = null.

alter table public.ad_events
  add column campaign_id uuid references public.campaigns (id) on delete set null;

create index ad_events_campaign_id_idx on public.ad_events (campaign_id);

-- Campaign dates follow the app's audience, in Argentina.
create or replace function public.lovi_today()
returns date
language sql
stable
as $$
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date;
$$;

-- Estimated spend of a campaign with today's prices: CPM per thousand views plus CPC per click.
create or replace function public.campaign_spend_usd(target_campaign_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (count(*) filter (where e.kind = 'impression')) / 1000.0 * s.cpm_usd
    + (count(*) filter (where e.kind = 'click')) * s.cpc_usd,
    0
  )
  from public.ad_settings s
  left join public.ad_events e on e.campaign_id = target_campaign_id
  where s.id = 1
  group by s.cpm_usd, s.cpc_usd;
$$;

revoke execute on function public.campaign_spend_usd(uuid) from public, anon, authenticated;

drop trigger ad_events_fill_business on public.ad_events;
drop function public.ad_events_fill_business();

create or replace function public.ad_events_fill_campaign()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target record;
begin
  if new.campaign_id is null then
    raise exception 'ad_events need a campaign_id' using errcode = '23502';
  end if;

  select b.id as business_id, b.name as business_name
  into target
  from public.campaigns c
  join public.businesses b on b.id = c.business_id
  where c.id = new.campaign_id
    and c.status = 'active'
    and b.status = 'approved'
    and public.lovi_today() between c.starts_on and c.ends_on;

  if target.business_id is null then
    raise exception 'That campaign is not running' using errcode = '42501';
  end if;

  new.business_id := target.business_id;
  new.place_id := target.business_id::text;
  new.place_name := left(target.business_name, 200);
  new.zone_key := null;
  return new;
end;
$$;

create trigger ad_events_fill_campaign
  before insert on public.ad_events
  for each row execute function public.ad_events_fill_campaign();

revoke insert on public.ad_events from authenticated;
grant insert (kind, campaign_id) on public.ad_events to authenticated;

-- ---------------------------------------------------------------------------
-- nearby_campaigns() — what the feed shows
-- ---------------------------------------------------------------------------

drop function public.nearby_businesses(double precision, double precision);

-- The radius now belongs to each campaign.
alter table public.ad_settings drop column max_distance_km;

create or replace function public.nearby_campaigns(user_lat double precision, user_lng double precision)
returns table (
  campaign_id uuid,
  title text,
  body text,
  image_path text,
  business_id uuid,
  business_name text,
  category public.business_category,
  address text,
  phone text,
  website text,
  logo_path text,
  latitude double precision,
  longitude double precision,
  distance_km double precision
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  settings public.ad_settings%rowtype;
begin
  if user_lat is null or user_lng is null
     or user_lat not between -90 and 90
     or user_lng not between -180 and 180 then
    raise exception 'Invalid coordinates' using errcode = '22023';
  end if;

  select * into settings from public.ad_settings s where s.id = 1;
  if not found or not settings.enabled then
    return;
  end if;

  return query
    select
      running.id,
      running.title,
      running.body,
      running.image_path,
      running.business_id,
      running.business_name,
      running.category,
      running.address,
      running.phone,
      running.website,
      running.logo_path,
      running.latitude,
      running.longitude,
      running.distance_km
    from (
      select
        c.id,
        c.title,
        c.body,
        c.image_path,
        c.radius_km,
        c.budget_usd,
        b.id as business_id,
        b.name as business_name,
        b.category,
        b.address,
        b.phone,
        b.website,
        b.logo_path,
        b.latitude,
        b.longitude,
        6371 * 2 * asin(least(1, sqrt(
          power(sin(radians(b.latitude - user_lat) / 2), 2)
          + cos(radians(user_lat)) * cos(radians(b.latitude))
            * power(sin(radians(b.longitude - user_lng) / 2), 2)
        ))) as distance_km
      from public.campaigns c
      join public.businesses b on b.id = c.business_id
      where c.status = 'active'
        and b.status = 'approved'
        and public.lovi_today() between c.starts_on and c.ends_on
    ) running
    where running.distance_km <= running.radius_km
      and public.campaign_spend_usd(running.id) < running.budget_usd
    order by running.distance_km, running.title
    limit settings.max_results;
end;
$$;

revoke execute on function public.nearby_campaigns(double precision, double precision) from public;
grant execute on function public.nearby_campaigns(double precision, double precision)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- campaign_daily_stats() — for the business panel
-- ---------------------------------------------------------------------------

create or replace function public.campaign_daily_stats()
returns table (
  campaign_id uuid,
  day date,
  impressions bigint,
  clicks bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    e.campaign_id,
    (e.created_at at time zone 'America/Argentina/Buenos_Aires')::date as day,
    count(*) filter (where e.kind = 'impression') as impressions,
    count(*) filter (where e.kind = 'click') as clicks
  from public.ad_events e
  join public.campaigns c on c.id = e.campaign_id
  where public.can_manage_business(c.business_id)
  group by e.campaign_id, 2
  order by 2 desc;
$$;

revoke execute on function public.campaign_daily_stats() from public, anon;
grant execute on function public.campaign_daily_stats() to authenticated;
