import { supabase } from '../db/client';

export interface ReminderSettings {
  /** Bell and phone notifications. */
  enabled: boolean;
  /** Daily mail. */
  emailsEnabled: boolean;
}

/** What an account without a saved row gets: reminders on, mails off. */
export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = { enabled: true, emailsEnabled: false };

export async function fetchReminderSettings(profileId: string): Promise<ReminderSettings> {
  const { data, error } = await supabase
    .from('reminder_settings')
    .select('enabled, emails_enabled')
    .eq('profile_id', profileId)
    .maybeSingle();
  if (error || !data) return DEFAULT_REMINDER_SETTINGS;
  return { enabled: data.enabled, emailsEnabled: data.emails_enabled };
}

export async function saveReminderSettings(
  profileId: string,
  settings: ReminderSettings
): Promise<void> {
  const { error } = await supabase.from('reminder_settings').upsert(
    {
      profile_id: profileId,
      enabled: settings.enabled,
      emails_enabled: settings.emailsEnabled,
    },
    { onConflict: 'profile_id' }
  );
  if (error) {
    throw new Error(
      error.message.toLowerCase().includes('row-level security')
        ? 'Tu sesión no puede cambiar estos ajustes. Volvé a entrar y probá de nuevo.'
        : 'No pudimos guardar el cambio. Revisá tu conexión y probá de nuevo.'
    );
  }
}
