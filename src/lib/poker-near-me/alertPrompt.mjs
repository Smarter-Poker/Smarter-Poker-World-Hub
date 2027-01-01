/**
 * Whether Explore may suggest tournament alerts on this device: only to a signed-in player
 * who has none and has not said no in the last 30 days.
 */
const key = (account) => `sp:pnm:alerts:${account}`;
const QUIET_MS = 30 * 24 * 60 * 60 * 1000;

/** 'on' has alerts, 'no' was asked and declined, null has none (and keeps an earlier no). */
export function rememberAlerts(account, state, now = Date.now()) {
  try {
    if (state) window.localStorage.setItem(key(account), `${state}:${now}`);
    else if (window.localStorage.getItem(key(account))?.startsWith('on:')) window.localStorage.removeItem(key(account));
  } catch { /* the prompt simply shows again */ }
}

export function suggestAlerts(account, now = Date.now()) {
  if (!account) return false;
  try {
    const [state, at] = String(window.localStorage.getItem(key(account)) || '').split(':');
    return state !== 'on' && !(state === 'no' && now - Number(at) < QUIET_MS);
  } catch { return true; }
}
