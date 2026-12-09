-- Back to businesses in the feed, without campaigns.
--
-- An approved business shows as "Patrocinado" to people within ad_settings.max_distance_km, as
-- it did before 20261209120000_business_panel. Account roles (user / business / superadmin)
-- stay. The business panel keeps only stats, now per business.
--
--   removed   campaigns, campaign_status, nearby_campaigns(), campaign_daily_stats(),
--             campaign_spend_usd(), lovi_today(), ad_events.campaign_id and the policies of the
--             campaign-media bucket (the empty bucket is deleted from the dashboard).
--   restored  ad_settings.max_distance_km, nearby_businesses(), ad_events by business_id.
--   new       business_daily_stats() for the business panel.

-- ---------------------------------------------------------------------------
-- ad_events — back to business_id
-- ---------------------------------------------------------------------------

drop trigger ad_events_fill_campaign on public.ad_events;
drop function public.ad_events_fill_campaign();

alter table public.ad_events drop column campaign_id;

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

-- ---------------------------------------------------------------------------
-- Campaigns — removed
-- ---------------------------------------------------------------------------

drop function public.nearby_campaigns(double precision, double precision);
drop function public.campaign_daily_stats();
drop function public.campaign_spend_usd(uuid);
drop function public.lovi_today();
drop table public.campaigns;
drop function public.campaigns_guard();
drop type public.campaign_status;

drop policy "campaign media is publicly readable" on storage.objects;
drop policy "business managers upload campaign media" on storage.objects;
drop policy "business managers update campaign media" on storage.objects;
drop policy "business managers delete campaign media" on storage.objects;

-- ---------------------------------------------------------------------------
-- nearby_businesses() — approved businesses within the radius, closest first
-- ---------------------------------------------------------------------------

alter table public.ad_settings
  add column max_distance_km numeric(6, 1) not null default 25
    check (max_distance_km between 1 and 500);

comment on column public.ad_settings.max_distance_km is
  'Businesses farther than this from the user are not shown.';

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
-- business_daily_stats() — views and clicks per business and day (Buenos Aires dates)
-- ---------------------------------------------------------------------------

create or replace function public.business_daily_stats()
returns table (
  business_id uuid,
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
    e.business_id,
    (e.created_at at time zone 'America/Argentina/Buenos_Aires')::date as day,
    count(*) filter (where e.kind = 'impression') as impressions,
    count(*) filter (where e.kind = 'click') as clicks
  from public.ad_events e
  where e.business_id is not null
    and public.can_manage_business(e.business_id)
  group by e.business_id, 2
  order by 2 desc;
$$;

revoke execute on function public.business_daily_stats() from public, anon;
grant execute on function public.business_daily_stats() to authenticated;
