import { supabase } from '../db/client';
import type { Database } from '../db/types';

export type AccountRole = Database['public']['Enums']['account_role'];

/**
 * The signed-in account's role. "business" is set by the database when one of the account's
 * businesses is approved; "superadmin" is assigned from the dashboard. Falls back to "user"
 * when the lookup fails, so a network error never shows panels the account may not use.
 */
export async function fetchAccountRole(): Promise<AccountRole> {
  const { data, error } = await supabase.rpc('current_account_role');
  if (error || !data) return 'user';
  return data;
}
