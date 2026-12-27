/**
 * One payout per person: has a linked account of this player already finished
 * this one-time task?
 *
 * Who is one person is the platform's own answer, fn_ca_promo_linked_accounts:
 * the same verified phone, the same email, or the same browser. That function
 * exempts nobody, so platform admins (is_admin, or role admin, superadmin or
 * god) are exempt here, both as the player and as the linked account. The
 * owner's test accounts carry the admin role.
 *
 * A task with steps counts as done once any step was paid: opening it on a second
 * account would pay the same steps again.
 *
 * It only decides whether a task may be opened. A payout the partner has sent
 * is never refused or taken back here, and a check that cannot be read answers
 * false, so a player is never stopped by our own failure.
 */
import { PLATFORM_ADMIN_ROLES } from '../adminSecondFactor.js';
import { rawOfferId } from './listedTerms.mjs';

const isAdmin = (profile) => profile?.is_admin === true
  || PLATFORM_ADMIN_ROLES.includes(String(profile?.role || '').toLowerCase());

export async function linkedAccountFinished(supabase, { userId, provider, offerId: rawId }) {
  const offerId = rawOfferId(provider, rawId);
  if (!userId || !provider || !offerId || offerId === 'wall' || typeof supabase?.rpc !== 'function') return false;
  try {
    const linked = await supabase.rpc('fn_ca_promo_linked_accounts', { p_user_id: userId });
    if (linked.error) throw linked.error;
    // A set of uuids arrives as plain values.
    const others = [...new Set((linked.data || []).map(String))].filter((id) => id !== userId).slice(0, 50);
    if (!others.length) return false;

    const profiles = await supabase.from('profiles').select('id, role, is_admin').in('id', [userId, ...others]);
    if (profiles.error) throw profiles.error;
    const admins = new Set((profiles.data || []).filter(isAdmin).map((row) => row.id));
    if (admins.has(userId)) return false;
    const accounts = others.filter((id) => !admins.has(id));
    if (!accounts.length) return false;

    // Starts are stored with and without the provider prefix.
    const history = await supabase
      .from('offerwall_user_activity')
      .select('user_id, event, repeatable, created_at')
      .eq('provider', provider)
      .in('offer_id', [offerId, `${provider}:${offerId}`])
      .in('user_id', [userId, ...accounts])
      .order('created_at', { ascending: true })
      .limit(1000);
    if (history.error) throw history.error;
    const rows = history.data || [];
    if (rows.some((row) => row.repeatable)) return false;
    const finished = new Set();
    for (const row of rows) {
      if (row.user_id === userId) continue;
      if (row.event === 'credit' || row.event === 'completion') finished.add(row.user_id);
      if (row.event === 'reversal') finished.delete(row.user_id);
    }
    return finished.size > 0;
  } catch (error) {
    console.error('[offerwall/launch] linked accounts could not be checked', error?.message || error);
    return false;
  }
}
