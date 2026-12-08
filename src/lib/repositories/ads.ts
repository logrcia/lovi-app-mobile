import { businessLogoUrl, supabase } from '../db/client';
import type { Database } from '../db/types';
import { BUSINESS_CATEGORY_LABEL } from '../labels';

export type AdSettings = Database['public']['Tables']['ad_settings']['Row'];

/** One sponsored business, as the feed card renders it. */
export interface SponsoredPlace {
  /** `businesses.id`. */
  id: string;
  name: string;
  category: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  /** Public URL of the logo in the `business-logos` bucket. */
  thumbnail: string | null;
  latitude: number;
  longitude: number;
  mapsUrl: string;
}

export interface NearbyAds {
  label: string;
  everyNPosts: number;
  places: SponsoredPlace[];
}

export interface AdStatRow {
  placeId: string;
  placeName: string;
  impressions: number;
  clicks: number;
  viewers: number;
}

/** ~1 km. The exact position never leaves the device; the card measures distance locally. */
const roundCoordinate = (value: number) => Math.round(value * 100) / 100;

/** Opens the business's own pin, not a name search, so it lands on the coordinates it registered. */
export function mapsUrlFor(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

export async function fetchAdSettings(): Promise<AdSettings | null> {
  const { data, error } = await supabase.from('ad_settings').select('*').eq('id', 1).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Approved businesses closest to the user, ordered by distance in Postgres
 * (`nearby_businesses`, Haversine). Empty when ads are off or nothing is within the radius
 * set in `ad_settings.max_distance_km`.
 */
export async function fetchNearbyAds(latitude: number, longitude: number): Promise<NearbyAds> {
  const settings = await fetchAdSettings();
  if (!settings || !settings.enabled) {
    return { label: settings?.label ?? 'Patrocinado', everyNPosts: 5, places: [] };
  }

  const { data, error } = await supabase.rpc('nearby_businesses', {
    user_lat: roundCoordinate(latitude),
    user_lng: roundCoordinate(longitude),
  });
  if (error) throw new Error(error.message);

  return {
    label: settings.label,
    everyNPosts: settings.every_n_posts,
    places: (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      category: BUSINESS_CATEGORY_LABEL[row.category],
      address: row.address,
      phone: row.phone,
      website: row.website,
      thumbnail: businessLogoUrl(row.logo_path),
      latitude: row.latitude,
      longitude: row.longitude,
      mapsUrl: mapsUrlFor(row.latitude, row.longitude),
    })),
  };
}

/**
 * Fire-and-forget: a lost impression must never break the feed, so failures are only logged.
 * Only the business id is sent; the database fills in its name and checks it is approved.
 */
export function logAdEvent(kind: 'impression' | 'click', place: Pick<SponsoredPlace, 'id'>): void {
  void supabase
    .from('ad_events')
    .insert({ kind, business_id: place.id })
    .then(({ error }) => {
      if (error) console.warn('[lovi] No se pudo registrar el evento de publicidad:', error.message);
    });
}

export async function isAdAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_ad_admin');
  if (error) return false;
  return data === true;
}

export async function fetchAdStats(): Promise<AdStatRow[]> {
  const { data, error } = await supabase.rpc('ad_stats');
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    placeId: row.place_id,
    placeName: row.place_name,
    impressions: Number(row.impressions),
    clicks: Number(row.clicks),
    viewers: Number(row.viewers),
  }));
}
