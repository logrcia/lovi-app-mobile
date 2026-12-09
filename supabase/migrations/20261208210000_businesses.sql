-- Own directory of businesses (comercios y veterinarias) replaces the SerpAPI search.
--
--   businesses           one row per business, with real coordinates, managed by its owner and
--                        approved by an ad admin. Anyone reads the approved ones.
--   business-logos       public storage bucket, one folder per business: {business_id}/{file}.
--   nearby_businesses()  approved businesses ordered by Haversine distance to a point.
--   ad_events            keeps every past row; new rows point at businesses.id.
--
-- Removed: ad_zones (the SerpAPI cache) and the ad_settings columns only the search used.

-- ---------------------------------------------------------------------------
-- businesses
-- ---------------------------------------------------------------------------

create type public.business_category as enum ('vet', 'pet_shop', 'grooming', 'other');
create type public.business_status as enum ('pending', 'approved', 'paused');

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  category public.business_category not null,
  address text not null check (length(trim(address)) between 1 and 200),
  phone text check (phone is null or length(trim(phone)) between 3 and 40),
  website text check (
    website is null or (website ~* '^https?://[^\s]+$' and length(website) <= 300)
  ),
  logo_path text check (logo_path is null or length(logo_path) <= 300),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  status public.business_status not null default 'pending',
  -- Set when an admin approves; cleared when the owner changes what was approved. It is what
  -- lets an owner resume a paused business without asking for a new review.
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.businesses is
  'Comercios y veterinarias que aparecen como Patrocinado. Approve them by setting status = approved (ad admins only).';
comment on column public.businesses.logo_path is
  'Object path inside the business-logos bucket, not a URL.';

create index businesses_owner_id_idx on public.businesses (owner_id);
create index businesses_status_idx on public.businesses (status);

create trigger businesses_set_updated_at
  before update on public.businesses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Status rules, enforced in the database so no client can skip them
-- ---------------------------------------------------------------------------
--
-- Owner (not an ad admin):
--   * creates businesses as 'pending', never 'approved';
--   * can pause an approved business, and resume a paused one only if it was approved and
--     nothing has changed since;
--   * any change to name, category, address, contact, logo or coordinates sends the business
--     back to 'pending' for a new review.
-- Ad admin (or the dashboard / service role): may set any status; approving stamps approved_at,
--   pausing clears it so only an admin can bring the business back.

create or replace function public.businesses_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  -- No signed-in user means the dashboard SQL editor or the service role: the API roles can
  -- only write here with a session (see the grants and policies below).
  admin boolean := (select auth.uid()) is null or public.is_ad_admin();
  content_changed boolean;
begin
  if tg_op = 'INSERT' then
    if not admin then
      new.status := 'pending';
      new.approved_at := null;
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
    elsif new.status is distinct from old.status and new.status in ('pending', 'paused') then
      -- An admin's pause or send-back is final until an admin approves again: the owner
      -- cannot resume it on their own.
      new.approved_at := null;
    else
      new.approved_at := old.approved_at;
    end if;
    return new;
  end if;

  new.approved_at := old.approved_at;

  content_changed :=
    new.name is distinct from old.name
    or new.category is distinct from old.category
    or new.address is distinct from old.address
    or new.phone is distinct from old.phone
    or new.website is distinct from old.website
    or new.logo_path is distinct from old.logo_path
    or new.latitude is distinct from old.latitude
    or new.longitude is distinct from old.longitude;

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

create trigger businesses_guard
  before insert or update on public.businesses
  for each row execute function public.businesses_guard();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.businesses enable row level security;

create policy "approved businesses are publicly readable"
  on public.businesses for select
  to anon, authenticated
  using (status = 'approved');

create policy "owners and admins read every business they manage"
  on public.businesses for select
  to authenticated
  using (owner_id = (select auth.uid()) or public.is_ad_admin());

create policy "users create their own businesses"
  on public.businesses for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "owners and admins update businesses"
  on public.businesses for update
  to authenticated
  using (owner_id = (select auth.uid()) or public.is_ad_admin())
  with check (owner_id = (select auth.uid()) or public.is_ad_admin());

create policy "owners and admins delete businesses"
  on public.businesses for delete
  to authenticated
  using (owner_id = (select auth.uid()) or public.is_ad_admin());

revoke all on public.businesses from anon, authenticated;
grant select on public.businesses to anon, authenticated;
-- No status, owner or approval columns on insert: the defaults and the guard decide them.
grant insert (name, category, address, phone, website, logo_path, latitude, longitude)
  on public.businesses to authenticated;
grant update (name, category, address, phone, website, logo_path, latitude, longitude, status)
  on public.businesses to authenticated;
grant delete on public.businesses to authenticated;

-- ---------------------------------------------------------------------------
-- Storage — business-logos bucket, one folder per business
-- ---------------------------------------------------------------------------

create or replace function public.can_manage_business(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.businesses b
    where b.id = target_business_id
      and (b.owner_id = (select auth.uid()) or public.is_ad_admin())
  );
$$;

revoke execute on function public.can_manage_business(uuid) from public, anon;
grant execute on function public.can_manage_business(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'business-logos',
  'business-logos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- `path_pet_id` only reads the first folder as a uuid; here that folder is the business id.
create policy "business logos are publicly readable"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'business-logos');

create policy "business managers upload logos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'business-logos'
    and public.can_manage_business(public.path_pet_id(name))
  );

create policy "business managers update logos"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'business-logos'
    and public.can_manage_business(public.path_pet_id(name))
  )
  with check (
    bucket_id = 'business-logos'
    and public.can_manage_business(public.path_pet_id(name))
  );

create policy "business managers delete logos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'business-logos'
    and public.can_manage_business(public.path_pet_id(name))
  );

-- ---------------------------------------------------------------------------
-- ad_settings — drop what only the SerpAPI search used, add a radius
-- ---------------------------------------------------------------------------

alter table public.ad_settings
  drop column search_query,
  drop column cache_ttl_hours,
  drop column use_demo_fallback,
  add column max_distance_km numeric(6, 1) not null default 25
    check (max_distance_km between 1 and 500);

alter table public.ad_settings alter column label set default 'Patrocinado';

-- The old default announced a demo; these are real businesses now. A label edited by hand is
-- left alone.
update public.ad_settings set label = 'Patrocinado' where label = 'Patrocinado · demo';

comment on column public.ad_settings.max_results is
  'How many nearby businesses the feed rotates through.';
comment on column public.ad_settings.max_distance_km is
  'Businesses farther than this from the user are not shown.';

-- ---------------------------------------------------------------------------
-- nearby_businesses() — Haversine distance, no PostGIS
-- ---------------------------------------------------------------------------

create or replace function public.nearby_businesses(user_lat double precision, user_lng double precision)
returns table (
  id uuid,
  name text,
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
security invoker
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
    select *
    from (
      select
        b.id,
        b.name,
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
      from public.businesses b
      where b.status = 'approved'
    ) nearby
    where nearby.distance_km <= settings.max_distance_km
    order by nearby.distance_km, nearby.name
    limit settings.max_results;
end;
$$;

revoke execute on function public.nearby_businesses(double precision, double precision) from public;
grant execute on function public.nearby_businesses(double precision, double precision)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- ad_events — keep history, point new rows at the business
-- ---------------------------------------------------------------------------
--
-- Old rows keep their SerpAPI place_id, place_name and zone_key untouched. New rows only send
-- kind and business_id; the trigger copies the id into place_id and snapshots the name, so the
-- panel can still group every row by place_id and a deleted business keeps its stats.

alter table public.ad_events
  add column business_id uuid references public.businesses (id) on delete set null,
  alter column zone_key drop not null;

create index ad_events_business_id_idx on public.ad_events (business_id);

create or replace function public.ad_events_fill_business()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  business_name text;
begin
  if new.business_id is null then
    raise exception 'ad_events need a business_id' using errcode = '23502';
  end if;

  select b.name into business_name
  from public.businesses b
  where b.id = new.business_id and b.status = 'approved';

  if business_name is null then
    raise exception 'That business is not running ads' using errcode = '42501';
  end if;

  new.place_id := new.business_id::text;
  new.place_name := left(business_name, 200);
  new.zone_key := null;
  return new;
end;
$$;

create trigger ad_events_fill_business
  before insert on public.ad_events
  for each row execute function public.ad_events_fill_business();

revoke insert on public.ad_events from authenticated;
grant insert (kind, business_id) on public.ad_events to authenticated;

-- Same columns as before; the name now prefers the business's current name.
create or replace function public.ad_stats()
returns table (
  place_id text,
  place_name text,
  impressions bigint,
  clicks bigint,
  viewers bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_ad_admin() then
    raise exception 'Only ad admins can read ad stats' using errcode = '42501';
  end if;

  return query
    select
      e.place_id,
      coalesce(max(b.name), max(e.place_name)) as place_name,
      count(*) filter (where e.kind = 'impression') as impressions,
      count(*) filter (where e.kind = 'click') as clicks,
      count(distinct e.profile_id) as viewers
    from public.ad_events e
    left join public.businesses b on b.id = e.business_id
    group by e.place_id
    order by count(*) filter (where e.kind = 'impression') desc, 2;
end;
$$;

-- ---------------------------------------------------------------------------
-- ad_zones — the SerpAPI cache, no longer used
-- ---------------------------------------------------------------------------

drop table public.ad_zones;
