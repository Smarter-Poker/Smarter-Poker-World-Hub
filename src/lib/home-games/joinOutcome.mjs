import { homeGameErrorMessage } from './dbRefusal.mjs';
import { trustErrorMessage } from './trustMessages.mjs';

// A room that does not exist and one whose host blocked the player, or was
// blocked by them, read the same.
export const NO_SUCH_GAME = 'Home Game Not Found. Check The Code With Your Host.';

// HTTP acceptance is not a membership decision. Only canonical stored statuses
// can unlock a member view; unknown acknowledgments remain explicitly unknown.
export function homeGameJoinOutcome(payload) {
  const result = payload?.data?.membership || payload?.membership || payload?.data || payload || {};
  const status = payload?.status || result.status;
  const error = payload?.error || result.error;
  if (payload?.success === false || result.success === false || error) {
    const trust = trustErrorMessage({ error, code: payload?.code || result.code,
      hint: payload?.hint || result.hint || error?.hint, details: payload?.details || result.details || error?.details });
    if (trust) return { state: 'error', message: trust };
    const said = [payload?.code, result.code, error?.code, error?.message, error].filter(value => typeof value === 'string');
    if (said.some(value => value.trim() === 'GROUP_NOT_FOUND' || /^(home game |group )not found\.?$/i.test(value.trim()))) return { state: 'error', message: NO_SUCH_GAME };
    // A bare database code is never shown to a player.
    const refusal = said.find(value => /^[A-Z][A-Z0-9_]{2,63}$/.test(value.trim()));
    if (refusal && (!error?.message || error.message === refusal)) return { state: 'error', message: homeGameErrorMessage({ code: 'P0001', message: refusal.trim() }) };
    return { state: 'error', message: error?.message || (typeof error === 'string' ? error : '') || 'This Membership Request Was Not Accepted.' };
  }
  if (status === 'pending') return { state: 'pending', message: 'Request Sent. The Host Will Let You Know When You Are Approved.' };
  if (status === 'approved') return { state: 'joined', message: 'You Are In.' };
  if (status === 'banned' || status === 'declined') {
    return { state: 'error', message: 'The Host Has Not Granted You Access To This Group.' };
  }
  return { state: 'unknown', message: 'Your Membership Could Not Be Confirmed. Review Your Home Games Before Retrying This Request.' };
}

export function createHomeGameJoinOperation(makeKey) {
  let active = false;
  const keys = new Map();
  return {
    async run(code, submit) {
      if (active) return null;
      active = true;
      try {
        if (!keys.has(code)) keys.set(code, makeKey());
        return await submit(keys.get(code));
      } finally {
        active = false;
      }
    },
  };
}
