import { businessLogoUrl, supabase } from '../db/client';
import type { Database } from '../db/types';
import { readLocalAssetBytes } from '../media/readAssetBytes';

type BusinessRow = Database['public']['Tables']['businesses']['Row'];
export type BusinessCategory = Database['public']['Enums']['business_category'];
export type BusinessStatus = Database['public']['Enums']['business_status'];

export interface Business {
  id: string;
  ownerId: string;
  name: string;
  category: BusinessCategory;
  address: string;
  phone: string | null;
  website: string | null;
  logoUrl: string | null;
  latitude: number;
  longitude: number;
  status: BusinessStatus;
  /** True once an admin approved it and nothing changed since: the owner can resume it. */
  wasApproved: boolean;
  /** Why a superadmin rejected or paused it, for the owner. */
  reviewNote: string | null;
}

export interface BusinessDraft {
  name: string;
  category: BusinessCategory;
  address: string;
  phone: string | null;
  website: string | null;
  latitude: number;
  longitude: number;
}

/** Views and clicks of one business on one day (Buenos Aires dates). */
export interface BusinessDayStats {
  businessId: string;
  /** `YYYY-MM-DD`. */
  day: string;
  impressions: number;
  clicks: number;
}

export interface LogoSource {
  /** Local uri returned by the image picker. */
  uri: string;
  mimeType: string | null;
}

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function readableError(message: string): string {
  const normalized = message.toLowerCase();

  if (normalized.includes('only an ad admin can approve')) {
    return 'Solo un administrador puede aprobar un comercio.';
  }
  if (normalized.includes('row-level security') || normalized.includes('permission denied')) {
    return 'Tu sesión no tiene permiso para cambiar este comercio.';
  }
  if (normalized.includes('businesses_website_check')) {
    return 'El sitio web tiene que empezar con http:// o https://.';
  }
  if (normalized.includes('exceeded the maximum allowed size') || normalized.includes('too large')) {
    return 'El logo pesa más de 5 MB. Probá con otro.';
  }
  if (normalized.includes('mime type') || normalized.includes('not supported')) {
    return 'Ese formato de imagen no está soportado. Probá con JPG o PNG.';
  }

  return message;
}

function toBusiness(row: BusinessRow): Business {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    category: row.category,
    address: row.address,
    phone: row.phone,
    website: row.website,
    logoUrl: businessLogoUrl(row.logo_path),
    latitude: row.latitude,
    longitude: row.longitude,
    status: row.status,
    wasApproved: row.approved_at !== null,
    reviewNote: row.review_note,
  };
}

/**
 * Every business this session may manage: your own, plus everyone's when you are an ad admin
 * (RLS decides). Approved businesses of other owners also come back for everyone, so the
 * caller splits the list by owner.
 */
export async function listManageableBusinesses(): Promise<Business[]> {
  const { data, error } = await supabase
    .from('businesses')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error(readableError(error.message));
  return (data ?? []).map(toBusiness);
}

/**
 * Creates the business (always 'pending': the database forces it) and uploads the logo to
 * `business-logos/{id}/`. The row has to exist first, because the storage policy authorizes
 * the upload through it. A failed upload removes the row so a retry cannot duplicate it.
 */
export async function createBusiness(draft: BusinessDraft, logo: LogoSource | null): Promise<void> {
  const { data, error } = await supabase
    .from('businesses')
    .insert(draft)
    .select('id')
    .single();

  if (error) throw new Error(readableError(error.message));
  if (!logo) return;

  try {
    await attachLogo(data.id, logo);
  } catch (uploadError) {
    await supabase.from('businesses').delete().eq('id', data.id);
    throw uploadError;
  }
}

/** Saves the fields and, when a new file was picked, replaces the logo. Sends it back to review. */
export async function updateBusiness(
  businessId: string,
  draft: BusinessDraft,
  logo: LogoSource | null
): Promise<void> {
  const { error } = await supabase.from('businesses').update(draft).eq('id', businessId);
  if (error) throw new Error(readableError(error.message));

  if (logo) await attachLogo(businessId, logo);
}

/**
 * Changes the status. `reviewNote` is only kept by the database when a superadmin sends it
 * (to explain a rejection or a pause); for owners it is ignored.
 */
export async function setBusinessStatus(
  businessId: string,
  status: BusinessStatus,
  reviewNote?: string | null
): Promise<void> {
  const changes =
    reviewNote === undefined ? { status } : { status, review_note: reviewNote?.trim() || null };
  const { error } = await supabase.from('businesses').update(changes).eq('id', businessId);
  if (error) throw new Error(readableError(error.message));
}

/** Deletes the row and its logo folder. Past ad events stay, with the name they had. */
export async function deleteBusiness(businessId: string): Promise<void> {
  const { data: files } = await supabase.storage.from('business-logos').list(businessId);
  if (files && files.length > 0) {
    await supabase.storage
      .from('business-logos')
      .remove(files.map((file) => `${businessId}/${file.name}`));
  }

  const { error } = await supabase.from('businesses').delete().eq('id', businessId);
  if (error) throw new Error(readableError(error.message));
}

/** Per-day views and clicks of every business this account manages, newest day first. */
export async function fetchBusinessDailyStats(): Promise<BusinessDayStats[]> {
  const { data, error } = await supabase.rpc('business_daily_stats');
  if (error) throw new Error(readableError(error.message));
  return (data ?? []).map((row) => ({
    businessId: row.business_id,
    day: row.day,
    impressions: Number(row.impressions),
    clicks: Number(row.clicks),
  }));
}

async function attachLogo(businessId: string, logo: LogoSource): Promise<void> {
  const contentType = logo.mimeType ?? 'image/jpeg';
  const extension = EXTENSION_BY_TYPE[contentType] ?? 'jpg';
  // A new name per upload, so a cached copy of the old logo is never shown in its place.
  const path = `${businessId}/logo-${Date.now()}.${extension}`;

  let bytes: ArrayBuffer;
  try {
    bytes = await readLocalAssetBytes(logo.uri);
  } catch {
    throw new Error('No pudimos leer el logo. Probá con otra imagen.');
  }

  const { error: uploadError } = await supabase.storage
    .from('business-logos')
    .upload(path, bytes, { contentType, upsert: true });
  if (uploadError) throw new Error(readableError(uploadError.message));

  const { data: previous } = await supabase
    .from('businesses')
    .select('logo_path')
    .eq('id', businessId)
    .maybeSingle();

  const { error: updateError } = await supabase
    .from('businesses')
    .update({ logo_path: path })
    .eq('id', businessId);
  if (updateError) throw new Error(readableError(updateError.message));

  // Best effort: the old file is only clutter once the row points at the new one.
  if (previous?.logo_path && previous.logo_path !== path) {
    await supabase.storage.from('business-logos').remove([previous.logo_path]);
  }
}
