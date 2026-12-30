/**
 * Kings Club weekly top earners from Micro Tasks. Usernames only. A player who
 * opts out is omitted. Email, phone, user id and balances never leave this file.
 */
import { chicagoDay } from './streakBonus.mjs';

export const LEADERBOARD_LIMIT = 20;

export function chicagoWeekStart(now = Date.now()) {
  const day = chicagoDay(now);
  const utc = Date.parse(`${day}T12:00:00Z`);
  const weekday = new Date(utc).getUTCDay();
  const mondayOffset = weekday === 0 ? 6 : weekday - 1;
  return chicagoDay(utc - mondayOffset * 86_400_000);
}

export function creditedTaskDiamonds(row) {
  const kind = String(row?.kind || 'credit').trim().toLowerCase();
  const status = String(row?.status || '').trim().toLowerCase();
  if (kind !== 'credit' || status !== 'credited') return 0;
  return Math.max(0, Math.floor(Number(row?.diamonds) || 0));
}

export function buildWeeklyLeaderboard({ ledgerRows = [], profiles = [], optOutIds = new Set(), weekStart, limit = LEADERBOARD_LIMIT } = {}) {
  const opted = optOutIds instanceof Set ? optOutIds : new Set(optOutIds || []);
  const names = new Map();
  for (const row of Array.isArray(profiles) ? profiles : []) {
    const id = String(row?.id || '').trim();
    const username = String(row?.username || '').trim();
    if (id && username) names.set(id, username);
  }
  const totals = new Map();
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    const userId = String(row?.user_id || '').trim();
    if (!userId || opted.has(userId)) continue;
    const day = chicagoDay(Date.parse(row?.created_at || '') || 0);
    if (weekStart && day < weekStart) continue;
    const diamonds = creditedTaskDiamonds(row);
    if (diamonds < 1) continue;
    totals.set(userId, (totals.get(userId) || 0) + diamonds);
  }
  return [...totals.entries()]
    .map(([userId, diamonds]) => ({ username: names.get(userId) || '', diamonds }))
    .filter((row) => row.username)
    .sort((a, b) => b.diamonds - a.diamonds || a.username.localeCompare(b.username))
    .slice(0, Math.max(1, Math.min(50, limit)))
    .map((row, index) => ({ rank: index + 1, username: row.username, diamonds: row.diamonds }));
}

export async function loadWeeklyEarnLeaderboard(supabase, { now = Date.now(), limit = LEADERBOARD_LIMIT } = {}) {
  const weekStart = chicagoWeekStart(now);
  const empty = { weekStart, entries: [], known: false };
  if (typeof supabase?.from !== 'function') return empty;
  try {
    const since = new Date(Date.parse(`${weekStart}T00:00:00Z`) - 12 * 3_600_000).toISOString();
    const [{ data: ledger, error: ledgerError }, { data: consent, error: consentError }] = await Promise.all([
      supabase.from('offerwall_ledger')
        .select('user_id, kind, status, diamonds, created_at')
        .eq('kind', 'credit')
        .eq('status', 'credited')
        .gte('created_at', since)
        .limit(5000),
      supabase.from('earn_diamonds_consent')
        .select('user_id, leaderboard_opt_out')
        .eq('leaderboard_opt_out', true)
        .limit(5000),
    ]);
    if (ledgerError || consentError) return empty;
    const optOutIds = new Set((consent || []).map((row) => String(row.user_id)));
    const ids = [...new Set((ledger || []).map((row) => String(row.user_id)).filter(Boolean))].slice(0, 500);
    let profiles = [];
    if (ids.length) {
      // in-list: bounded by the 500-id slice above
      const { data, error } = await supabase.from('hub_listed_profiles').select('id, username').in('id', ids).limit(500);
      if (error) return empty;
      profiles = Array.isArray(data) ? data : [];
    }
    return {
      weekStart,
      known: true,
      entries: buildWeeklyLeaderboard({
        ledgerRows: ledger || [], profiles, optOutIds, weekStart, limit,
      }),
    };
  } catch {
    return empty;
  }
}
