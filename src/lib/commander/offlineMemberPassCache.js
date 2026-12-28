/**
 * Zero-Signal Offline Concrete-Casino-Floor Member QR Pass Cache (P4-27).
 *
 * Persists per-user scannable Club Commander member QR pass credentials in
 * browser storage under `commander_offline_member_pass_v1:<userId>` with:
 *   - Maximum 30-day TTL (`OFFLINE_MEMBER_PASS_MAX_TTL_MS`)
 *   - Strict `user_id` ownership verification on load so User B never sees
 *     User A's cached member card on a shared device
 *   - Automatic exclusion of restricted (`banned`, `suspended`, `self_excluded`)
 *     memberships from offline QR caching
 *   - Explicit `clearAllOfflineMemberPasses()` helper for sign-out cleanup
 */

export const OFFLINE_MEMBER_PASS_KEY_PREFIX = 'commander_offline_member_pass_v1:';
export const OFFLINE_MEMBER_PASS_MAX_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const RESTRICTED_STATUSES = new Set(['banned', 'suspended', 'self_excluded']);

function resolveStorage(explicitStorage) {
  if (explicitStorage !== undefined) return explicitStorage;
  if (typeof window !== 'undefined' && window?.localStorage) {
    return window.localStorage;
  }
  return null;
}

function sanitizeText(val, maxLen = 80) {
  const cleaned = String(val ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, maxLen) : '';
}

export function buildOfflineMemberPassKey(userId) {
  const cleanId = String(userId ?? '').trim();
  if (!cleanId) return '';
  return `${OFFLINE_MEMBER_PASS_KEY_PREFIX}${cleanId}`;
}

export function sanitizeMembershipForOfflineCache(membership) {
  if (!membership || typeof membership !== 'object') return null;
  const status = String(membership.membership_status || 'active').trim().toLowerCase();
  if (membership.restricted === true || RESTRICTED_STATUSES.has(status)) return null;
  const qrPayload = sanitizeText(membership.qr_code || membership.member_number || '', 180);
  if (!qrPayload) return null;
  const holderName = sanitizeText(
    [membership.first_name, membership.last_name].filter(Boolean).join(' ')
      || membership.player_name
      || '',
    80
  );
  return {
    venue_id: membership.venue_id != null ? String(membership.venue_id) : '',
    venue_name: sanitizeText(membership.venue_name || 'Club Commander Room', 80),
    member_number: sanitizeText(membership.member_number || '', 48) || null,
    qr_code: qrPayload,
    membership_tier: sanitizeText(membership.membership_tier || 'bronze', 24).toLowerCase(),
    player_name: holderName || null,
  };
}

export function saveOfflineMemberPass(
  userId,
  passData = {},
  { storage: explicitStorage, nowMs = Date.now() } = {}
) {
  const cleanUserId = String(userId ?? '').trim();
  if (!cleanUserId || !passData || typeof passData !== 'object') return null;
  const store = resolveStorage(explicitStorage);
  if (!store) return null;

  const rawMemberships = Array.isArray(passData.memberships) ? passData.memberships : [];
  const memberships = rawMemberships
    .map(sanitizeMembershipForOfflineCache)
    .filter(Boolean)
    .slice(0, 25);

  const primary = memberships[0] || null;
  const directQr = sanitizeText(
    passData.qr_code || primary?.qr_code || passData.member_number || primary?.member_number || '',
    180
  );
  if (!directQr && memberships.length === 0) return null;

  const safeNow = Number.isFinite(Number(nowMs)) ? Math.trunc(Number(nowMs)) : Date.now();
  const record = {
    version: 1,
    user_id: cleanUserId,
    cached_at_ms: safeNow,
    expires_at_ms: safeNow + OFFLINE_MEMBER_PASS_MAX_TTL_MS,
    player_name:
      sanitizeText(passData.player_name || primary?.player_name || 'Commander Member', 80)
      || 'Commander Member',
    member_number:
      sanitizeText(passData.member_number || primary?.member_number || '', 48) || null,
    qr_code: directQr || primary.qr_code,
    venue_id:
      passData.venue_id != null
        ? String(passData.venue_id)
        : (primary?.venue_id || ''),
    venue_name:
      sanitizeText(passData.venue_name || primary?.venue_name || 'Smarter.Poker Club Pass', 80)
      || 'Smarter.Poker Club Pass',
    membership_tier:
      sanitizeText(passData.membership_tier || primary?.membership_tier || 'bronze', 24).toLowerCase(),
    memberships,
  };

  try {
    store.setItem(buildOfflineMemberPassKey(cleanUserId), JSON.stringify(record));
    return record;
  } catch {
    return null;
  }
}

export function loadOfflineMemberPass(
  userId,
  { storage: explicitStorage, nowMs = Date.now(), venueId = null } = {}
) {
  const cleanUserId = String(userId ?? '').trim();
  if (!cleanUserId) return null;
  const store = resolveStorage(explicitStorage);
  if (!store) return null;

  const key = buildOfflineMemberPassKey(cleanUserId);
  let raw = null;
  try {
    raw = store.getItem(key);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'string') return null;

  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    try { store.removeItem(key); } catch { /* ignore */ }
    return null;
  }

  if (
    !parsed
    || typeof parsed !== 'object'
    || parsed.version !== 1
    || String(parsed.user_id || '').trim() !== cleanUserId
  ) {
    // Strict cross-user isolation: never expose a mismatched user_id record
    try { store.removeItem(key); } catch { /* ignore */ }
    return null;
  }

  const safeNow = Number.isFinite(Number(nowMs)) ? Math.trunc(Number(nowMs)) : Date.now();
  const cachedAt = Number(parsed.cached_at_ms);
  const expiresAt = Number(parsed.expires_at_ms);
  if (
    !Number.isFinite(cachedAt)
    || !Number.isFinite(expiresAt)
    || safeNow > expiresAt
    || safeNow - cachedAt > OFFLINE_MEMBER_PASS_MAX_TTL_MS
  ) {
    try { store.removeItem(key); } catch { /* ignore */ }
    return null;
  }

  const memberships = Array.isArray(parsed.memberships)
    ? parsed.memberships.map(sanitizeMembershipForOfflineCache).filter(Boolean)
    : [];

  let active = null;
  if (venueId != null && String(venueId).trim() !== '') {
    active = memberships.find((m) => String(m.venue_id) === String(venueId).trim()) || null;
  }
  if (!active && memberships.length > 0) {
    active = memberships[0];
  }

  const qrCode = sanitizeText(active?.qr_code || parsed.qr_code || '', 180);
  if (!qrCode) return null;

  return {
    version: 1,
    user_id: cleanUserId,
    cached_at_ms: cachedAt,
    expires_at_ms: expiresAt,
    player_name: sanitizeText(active?.player_name || parsed.player_name || 'Commander Member', 80),
    member_number: active?.member_number || parsed.member_number || null,
    qr_code: qrCode,
    venue_id: active?.venue_id || String(parsed.venue_id || ''),
    venue_name: sanitizeText(active?.venue_name || parsed.venue_name || 'Smarter.Poker Club Pass', 80),
    membership_tier: sanitizeText(active?.membership_tier || parsed.membership_tier || 'bronze', 24).toLowerCase(),
    memberships,
  };
}

export function clearOfflineMemberPass(userId, { storage: explicitStorage } = {}) {
  const cleanUserId = String(userId ?? '').trim();
  if (!cleanUserId) return false;
  const store = resolveStorage(explicitStorage);
  if (!store) return false;
  try {
    store.removeItem(buildOfflineMemberPassKey(cleanUserId));
    return true;
  } catch {
    return false;
  }
}

export function clearAllOfflineMemberPasses({ storage: explicitStorage } = {}) {
  const store = resolveStorage(explicitStorage);
  if (!store) return 0;
  const keysToRemove = [];
  try {
    if (typeof store.length === 'number' && typeof store.key === 'function') {
      for (let i = 0; i < store.length; i += 1) {
        const k = store.key(i);
        if (typeof k === 'string' && k.startsWith(OFFLINE_MEMBER_PASS_KEY_PREFIX)) {
          keysToRemove.push(k);
        }
      }
    } else {
      for (const k of Object.keys(store)) {
        if (k.startsWith(OFFLINE_MEMBER_PASS_KEY_PREFIX)) {
          keysToRemove.push(k);
        }
      }
    }
    for (const k of keysToRemove) {
      store.removeItem(k);
    }
  } catch {
    return 0;
  }
  return keysToRemove.length;
}
