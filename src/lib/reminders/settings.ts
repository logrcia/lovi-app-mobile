import { supabase } from '../db/client';

export interface ReminderSettings {
  /** Bell and phone notifications. */
  enabled: boolean;
}

/** What an account without a saved row gets: reminders on. */
export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = { enabled: true };

export async function fetchReminderSettings(profileId: string): Promise<ReminderSettings> {
  const { data, error } = await supabase
    .from('reminder_settings')
    .select('enabled')
    .eq('profile_id', profileId)
    .maybeSingle();
  if (error || !data) return DEFAULT_REMINDER_SETTINGS;
  return { enabled: data.enabled };
}

function saveError(message: string): Error {
  return new Error(
    message.toLowerCase().includes('row-level security')
      ? 'Tu sesión no puede cambiar estos ajustes. Volvé a entrar y probá de nuevo.'
      : 'No pudimos guardar el cambio. Revisá tu conexión y probá de nuevo.'
  );
}

/**
 * Updates the row, or creates it the first time. Not an upsert: an upsert also
 * rewrites profile_id, and accounts may only update the switches.
 */
export async function saveReminderSettings(
  profileId: string,
  settings: ReminderSettings
): Promise<void> {
  const { data: updated, error: updateError } = await supabase
    .from('reminder_settings')
    .update({ enabled: settings.enabled })
    .eq('profile_id', profileId)
    .select('profile_id');
  if (updateError) throw saveError(updateError.message);
  if (updated && updated.length > 0) return;

  const { error: insertError } = await supabase
    .from('reminder_settings')
    .insert({ profile_id: profileId, enabled: settings.enabled });
  if (!insertError) return;

  // Created meanwhile from another device: update it instead.
  if (insertError.code === '23505') {
    const { error: retryError } = await supabase
      .from('reminder_settings')
      .update({ enabled: settings.enabled })
      .eq('profile_id', profileId);
    if (!retryError) return;
    throw saveError(retryError.message);
  }
  throw saveError(insertError.message);
}
