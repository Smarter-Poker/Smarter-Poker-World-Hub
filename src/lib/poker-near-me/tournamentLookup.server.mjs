/** Where and when a tournament id is, for the page that then reads the public schedule. */
import { createClient } from '../supabaseServerClient';
import { serviceRoleKeyOrNull } from '../server/serviceRoleKey';

let client = null;

/** The room and date; undefined when there is no such tournament, null when it could not be read. */
export async function lookupTournament(id) {
  const key = serviceRoleKeyOrNull('poker-near-me/tournament');
  if (!key) return null;
  client ||= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co', key, { auth: { persistSession: false } });
  const { data, error } = await client.from('venue_daily_tournaments').select('venue_id, event_date').eq('id', id).maybeSingle();
  return error ? null : data || undefined;
}
