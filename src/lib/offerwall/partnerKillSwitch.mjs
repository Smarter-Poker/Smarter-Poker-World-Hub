/**
 * Per-partner kill switch. A killed network is hidden from every player
 * surface. Catalog rows, ledger history and pending credits are not rewritten.
 * The Player Survey is first party and cannot be killed.
 */
import { MICRO_TASK_PROVIDERS } from './engine/registry.mjs';

export const FIRST_PARTY_PROVIDERS = Object.freeze(['smarterpoker', 'smarter']);
export const KILL_SELECT = 'provider,killed,reason,killed_at,killed_by,restored_at,restored_by,updated_at';
export const KILL_AUDIT_SELECT = 'id,provider,action,reason,actor,created_at';
export const PARTNER_KILLED = Object.freeze({
  error: 'This Partner Is Not Available Right Now.',
  code: 'partner_killed',
});

export function normalizeProviderId(value) {
  return String(value || '').trim().toLowerCase();
}

export function isFirstPartyProvider(provider) {
  return FIRST_PARTY_PROVIDERS.includes(normalizeProviderId(provider));
}

export function knownPartnerIds(providers = MICRO_TASK_PROVIDERS) {
  return (Array.isArray(providers) ? providers : MICRO_TASK_PROVIDERS)
    .map((item) => normalizeProviderId(item?.id || item))
    .filter(Boolean);
}

export function emptyKillState({ readable = true } = {}) {
  return { readable, killed: new Set(), rows: [] };
}

export function killStateFromRows(rows, { readable = true } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const killed = new Set();
  for (const row of list) {
    const provider = normalizeProviderId(row?.provider);
    if (provider && row?.killed === true && !isFirstPartyProvider(provider)) killed.add(provider);
  }
  return { readable, killed, rows: list };
}

export async function loadPartnerKillState(supabase) {
  if (typeof supabase?.from !== 'function') return emptyKillState({ readable: false });
  try {
    const { data, error } = await supabase.from('micro_task_partner_kills').select(KILL_SELECT);
    if (error) {
      const missing = error.code === '42P01' || /does not exist|schema cache/i.test(String(error.message || ''));
      return emptyKillState({ readable: missing });
    }
    if (data == null) return emptyKillState({ readable: true });
    if (!Array.isArray(data)) return emptyKillState({ readable: false });
    return killStateFromRows(data, { readable: true });
  } catch {
    return emptyKillState({ readable: false });
  }
}

export function offerHiddenByKill(offer, killState) {
  const provider = normalizeProviderId(offer?.provider);
  if (!provider || isFirstPartyProvider(provider)) return false;
  if (!killState || killState.readable !== true) return true;
  return killState.killed instanceof Set && killState.killed.has(provider);
}

export function filterOffersByKill(offers, killState) {
  return (Array.isArray(offers) ? offers : []).filter((offer) => !offerHiddenByKill(offer, killState));
}

export function partnerIsKilled(provider, killState) {
  return offerHiddenByKill({ provider }, killState);
}

export function killCacheStamp(killState) {
  if (!killState || killState.readable !== true) return 'kill:unreadable';
  return `kill:${[...killState.killed].sort().join(',')}`;
}

export function parseKillInput(body = {}) {
  const provider = normalizeProviderId(body.provider);
  if (!provider) return { error: 'provider is required' };
  if (isFirstPartyProvider(provider)) return { error: 'the Player Survey cannot be killed' };
  if (!knownPartnerIds().includes(provider)) return { error: 'unknown partner' };
  if (typeof body.killed !== 'boolean') return { error: 'killed must be true or false' };
  const reason = String(body.reason || '').trim().slice(0, 500);
  if (body.killed && !reason) return { error: 'a kill needs a reason' };
  return { provider, killed: body.killed, reason };
}

export function killedProviderSet(killState) {
  if (!killState || killState.readable !== true) return new Set(knownPartnerIds());
  return new Set(killState.killed);
}
