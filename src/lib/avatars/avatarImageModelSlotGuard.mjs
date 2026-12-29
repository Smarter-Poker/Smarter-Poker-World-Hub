/**
 * Shared client-side pace guard for durable `avatar-image-model:min` (server limit: 3/60s).
 *
 * Coordinates `/api/avatar/generate-from-text`, `/api/avatar/generate-from-photo`,
 * and `/api/avatar/edit-avatar` across tabs via `localStorage` plus an in-flight
 * per-user mutex so double-clicks or 4th-in-a-minute retries surface an immediate
 * countdown instead of burning durable `avatar-image-model:min` refusals.
 */

export const AVATAR_IMAGE_MODEL_MAX_PER_MIN = 3;
export const AVATAR_IMAGE_MODEL_WINDOW_MS = 60_000;

const _avatarModelMemSlots = new Map();
const _avatarModelInFlight = new Set();

function avatarModelKey(userId) {
  return `sp_avatar_image_model_slots_v1:${String(userId || 'anon').trim() || 'anon'}`;
}

function avatarInFlightKey(userId) {
  return `sp_avatar_image_model_inflight_v1:${String(userId || 'anon').trim() || 'anon'}`;
}

const INFLIGHT_LEASE_TTL_MS = 95_000;

function hasActiveCrossTabInFlight(owner, nowMs) {
  if (_avatarModelInFlight.has(owner)) return true;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = Number(localStorage.getItem(avatarInFlightKey(owner)) || '0');
      if (raw > 0 && nowMs - raw < INFLIGHT_LEASE_TTL_MS) return true;
    }
  } catch (_) {
    /* SSR / private-mode Safari */
  }
  return false;
}

function setCrossTabInFlight(owner, nowMs) {
  _avatarModelInFlight.add(owner);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(avatarInFlightKey(owner), String(nowMs));
    }
  } catch (_) {
    /* SSR / private-mode Safari */
  }
}

function clearCrossTabInFlight(owner) {
  _avatarModelInFlight.delete(owner);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(avatarInFlightKey(owner));
    }
  } catch (_) {
    /* SSR / private-mode Safari */
  }
}

function readAvatarModelSlots(userId, nowMs) {
  const key = avatarModelKey(userId);
  const cutoff = nowMs - AVATAR_IMAGE_MODEL_WINDOW_MS;
  const merged = new Set(
    (_avatarModelMemSlots.get(key) || []).filter((ts) => Number.isFinite(ts) && ts > cutoff)
  );
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const ts of parsed) {
            const n = Number(ts);
            if (Number.isFinite(n) && n > cutoff) merged.add(n);
          }
        }
      }
    }
  } catch (_) {
    /* SSR / private-mode Safari */
  }
  return [...merged].sort((a, b) => a - b);
}

function writeAvatarModelSlots(userId, slots) {
  const key = avatarModelKey(userId);
  _avatarModelMemSlots.set(key, slots);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(slots));
    }
  } catch (_) {
    /* SSR / private-mode Safari */
  }
}

export function claimAvatarImageModelSlot(userId = 'anon', nowMs = Date.now()) {
  const owner = String(userId || 'anon').trim() || 'anon';
  if (hasActiveCrossTabInFlight(owner, nowMs)) {
    return {
      allowed: false,
      inFlight: true,
      retryAfterSec: 5,
      message: 'An AI avatar request is already in progress. Please wait for it to finish.',
      release: () => {},
    };
  }
  const recent = readAvatarModelSlots(owner, nowMs);
  if (recent.length >= AVATAR_IMAGE_MODEL_MAX_PER_MIN) {
    const oldest = recent[0];
    const retryAfterMs = Math.max(1_000, oldest + AVATAR_IMAGE_MODEL_WINDOW_MS - nowMs);
    const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1_000));
    return {
      allowed: false,
      inFlight: false,
      retryAfterSec,
      message: `AI avatar limit reached (3 per minute). Please wait ${retryAfterSec}s before trying again.`,
      release: () => {},
    };
  }
  const updated = [...recent, nowMs];
  writeAvatarModelSlots(owner, updated);
  setCrossTabInFlight(owner, nowMs);
  let released = false;
  return {
    allowed: true,
    inFlight: false,
    retryAfterSec: 0,
    message: '',
    release: () => {
      if (!released) {
        released = true;
        clearCrossTabInFlight(owner);
      }
    },
  };
}

export function noteAvatarImageModelRateLimited(
  userId = 'anon',
  retryAfterHeader = null,
  nowMs = Date.now()
) {
  const owner = String(userId || 'anon').trim() || 'anon';
  const parsedRetrySec = Number(retryAfterHeader);
  const waitMs =
    Number.isFinite(parsedRetrySec) && parsedRetrySec > 0
      ? Math.min(AVATAR_IMAGE_MODEL_WINDOW_MS, parsedRetrySec * 1_000)
      : AVATAR_IMAGE_MODEL_WINDOW_MS;
  const syntheticTs = nowMs - AVATAR_IMAGE_MODEL_WINDOW_MS + waitMs;
  const slots = Array.from({ length: AVATAR_IMAGE_MODEL_MAX_PER_MIN }, (_, i) => syntheticTs + i);
  writeAvatarModelSlots(owner, slots);
}

export function resetAvatarImageModelBudgetForTests() {
  _avatarModelMemSlots.clear();
  _avatarModelInFlight.clear();
}
