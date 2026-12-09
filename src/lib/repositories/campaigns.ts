import { campaignImageUrl, supabase } from '../db/client';
import type { Database } from '../db/types';
import { readLocalAssetBytes } from '../media/readAssetBytes';

type CampaignRow = Database['public']['Tables']['campaigns']['Row'];
export type CampaignStatus = Database['public']['Enums']['campaign_status'];

export interface Campaign {
  id: string;
  businessId: string;
  title: string;
  body: string;
  imageUrl: string | null;
  /** `YYYY-MM-DD`. */
  startsOn: string;
  /** `YYYY-MM-DD`, inclusive. */
  endsOn: string;
  budgetUsd: number;
  status: CampaignStatus;
  radiusKm: number;
}

export interface CampaignDraft {
  title: string;
  body: string;
  startsOn: string;
  endsOn: string;
  budgetUsd: number;
  radiusKm: number;
  status: CampaignStatus;
}

export interface CampaignImageSource {
  uri: string;
  mimeType: string | null;
}

/** Views and clicks of one campaign on one day (Buenos Aires dates). */
export interface CampaignDayStats {
  campaignId: string;
  /** `YYYY-MM-DD`. */
  day: string;
  impressions: number;
  clicks: number;
}

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function readableError(message: string): string {
  const normalized = message.toLowerCase();

  if (normalized.includes('has to be approved before running campaigns')) {
    return 'Tu comercio todavía no está aprobado, así que no puede crear campañas.';
  }
  if (normalized.includes('campaigns cannot be activated')) {
    return 'Tu comercio está pausado, así que sus campañas no se pueden activar.';
  }
  if (normalized.includes('campaigns_dates_check')) {
    return 'La fecha de fin no puede ser anterior a la de inicio.';
  }
  if (normalized.includes('budget_usd')) {
    return 'El presupuesto tiene que ser mayor a 0.';
  }
  if (normalized.includes('radius_km')) {
    return 'El radio tiene que estar entre 0,5 y 100 km.';
  }
  if (normalized.includes('row-level security') || normalized.includes('permission denied')) {
    return 'Tu sesión no tiene permiso para cambiar esta campaña.';
  }
  if (normalized.includes('exceeded the maximum allowed size') || normalized.includes('too large')) {
    return 'La imagen pesa más de 5 MB. Probá con otra.';
  }
  if (normalized.includes('mime type') || normalized.includes('not supported')) {
    return 'Ese formato de imagen no está soportado. Probá con JPG o PNG.';
  }

  return message;
}

function toCampaign(row: CampaignRow): Campaign {
  return {
    id: row.id,
    businessId: row.business_id,
    title: row.title,
    body: row.body,
    imageUrl: campaignImageUrl(row.image_path),
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    budgetUsd: Number(row.budget_usd),
    status: row.status,
    radiusKm: Number(row.radius_km),
  };
}

const toRow = (draft: CampaignDraft) => ({
  title: draft.title,
  body: draft.body,
  starts_on: draft.startsOn,
  ends_on: draft.endsOn,
  budget_usd: draft.budgetUsd,
  radius_km: draft.radiusKm,
  status: draft.status,
});

/** Campaigns of every business this account manages (RLS filters the rest). */
export async function listCampaigns(): Promise<Campaign[]> {
  const { data, error } = await supabase
    .from('campaigns')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error(readableError(error.message));
  return (data ?? []).map(toCampaign);
}

export async function createCampaign(
  businessId: string,
  draft: CampaignDraft,
  image: CampaignImageSource | null
): Promise<void> {
  const { data, error } = await supabase
    .from('campaigns')
    .insert({ business_id: businessId, ...toRow(draft) })
    .select('id')
    .single();

  if (error) throw new Error(readableError(error.message));
  if (!image) return;

  try {
    await attachImage(businessId, data.id, image);
  } catch (uploadError) {
    // Nothing half-saved: retrying from the form cannot duplicate the campaign.
    await supabase.from('campaigns').delete().eq('id', data.id);
    throw uploadError;
  }
}

export async function updateCampaign(
  campaign: Pick<Campaign, 'id' | 'businessId'>,
  draft: CampaignDraft,
  image: CampaignImageSource | null
): Promise<void> {
  const { error } = await supabase.from('campaigns').update(toRow(draft)).eq('id', campaign.id);
  if (error) throw new Error(readableError(error.message));

  if (image) await attachImage(campaign.businessId, campaign.id, image);
}

export async function setCampaignStatus(campaignId: string, status: CampaignStatus): Promise<void> {
  const { error } = await supabase.from('campaigns').update({ status }).eq('id', campaignId);
  if (error) throw new Error(readableError(error.message));
}

/** Deletes the campaign and its images. Its past events stay in ad_events, without campaign. */
export async function deleteCampaign(campaign: Pick<Campaign, 'id' | 'businessId'>): Promise<void> {
  const folder = `${campaign.businessId}/${campaign.id}`;
  const { data: files } = await supabase.storage.from('campaign-media').list(folder);
  if (files && files.length > 0) {
    await supabase.storage
      .from('campaign-media')
      .remove(files.map((file) => `${folder}/${file.name}`));
  }

  const { error } = await supabase.from('campaigns').delete().eq('id', campaign.id);
  if (error) throw new Error(readableError(error.message));
}

export async function fetchCampaignDailyStats(): Promise<CampaignDayStats[]> {
  const { data, error } = await supabase.rpc('campaign_daily_stats');
  if (error) throw new Error(readableError(error.message));
  return (data ?? []).map((row) => ({
    campaignId: row.campaign_id,
    day: row.day,
    impressions: Number(row.impressions),
    clicks: Number(row.clicks),
  }));
}

async function attachImage(
  businessId: string,
  campaignId: string,
  image: CampaignImageSource
): Promise<void> {
  const contentType = image.mimeType ?? 'image/jpeg';
  const extension = EXTENSION_BY_TYPE[contentType] ?? 'jpg';
  // A new name per upload, so a cached copy of the old image is never shown in its place.
  const path = `${businessId}/${campaignId}/image-${Date.now()}.${extension}`;

  let bytes: ArrayBuffer;
  try {
    bytes = await readLocalAssetBytes(image.uri);
  } catch {
    throw new Error('No pudimos leer la imagen. Probá con otra.');
  }

  const { error: uploadError } = await supabase.storage
    .from('campaign-media')
    .upload(path, bytes, { contentType, upsert: true });
  if (uploadError) throw new Error(readableError(uploadError.message));

  const { data: previous } = await supabase
    .from('campaigns')
    .select('image_path')
    .eq('id', campaignId)
    .maybeSingle();

  const { error: updateError } = await supabase
    .from('campaigns')
    .update({ image_path: path })
    .eq('id', campaignId);
  if (updateError) throw new Error(readableError(updateError.message));

  if (previous?.image_path && previous.image_path !== path) {
    await supabase.storage.from('campaign-media').remove([previous.image_path]);
  }
}
