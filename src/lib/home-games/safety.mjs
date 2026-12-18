// Game-night safety for players (2026-12-18).
//
// "Share With Someone I Trust" hands the device share sheet the game's name,
// start time and general area only. It never carries the address, the arrival
// details or a link that reveals them, and nothing is stored on the server.
// "Report A Problem" records a safety alert through hg_safety_alert, which the
// database routes to staff ahead of ordinary reports.
//
// Pinned by __tests__/home-game-safety.test.mjs.

export const SAFETY_KINDS = Object.freeze({
  unsafe: 'I Feel Unsafe',
  emergency: 'Emergency At The Game',
  other: 'Something Else Is Wrong',
});
export const SAFETY_NOTE_LIMIT = 500;

// Shown from twelve hours before the start until twelve hours after it.
export function isGameNight(starts, now = Date.now()) {
  const at = Date.parse(starts);
  if (!Number.isFinite(at)) return false;
  return now >= at - 12 * 3600e3 && now <= at + 12 * 3600e3;
}

// The general area is a city and state at most; anything that looks like a
// street address is dropped rather than shared.
export function generalArea(area) {
  const text = String(area || '').replace(/\s+/g, ' ').trim();
  if (!text || /\d/.test(text) || text.length > 60) return '';
  return text;
}

export function shareMessage({ title, starts, area, locale = 'en-US' }) {
  const when = Number.isFinite(Date.parse(starts))
    ? new Date(starts).toLocaleString(locale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : '';
  const place = generalArea(area);
  const name = String(title || 'A Home Poker Game').trim().slice(0, 80);
  if (String(locale).toLowerCase().startsWith('es')) {
    return {
      title: 'Mi Noche De Póker',
      text: `Voy A Jugar ${name}${when ? ' El ' + when : ''}${place ? ' Cerca De ' + place : ''}. Te Aviso Cuando Termine.`,
    };
  }
  return {
    title: 'My Poker Night',
    text: `I Am Playing ${name}${when ? ' On ' + when : ''}${place ? ' Near ' + place : ''}. I Will Check In With You After.`,
  };
}

// Returns 'shared', 'copied' or 'cancelled'. Never throws for a cancelled sheet.
export async function shareWithSomeoneITrust(game, nav = globalThis.navigator) {
  const message = shareMessage(game);
  try {
    if (nav?.share) { await nav.share(message); return 'shared'; }
    if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(message.text); return 'copied'; }
  } catch (error) {
    if (error?.name === 'AbortError') return 'cancelled';
    throw error;
  }
  return 'cancelled';
}

export async function reportSafetyProblem(db, { game, kind, note }) {
  if (!Object.prototype.hasOwnProperty.call(SAFETY_KINDS, kind)) throw Object.assign(new Error('Choose What Is Wrong'), { code: 'INVALID_SAFETY_KIND' });
  const text = String(note || '').trim().slice(0, SAFETY_NOTE_LIMIT);
  const { data, error } = await db.rpc('hg_safety_alert', { p_game: game, p_kind: kind, p_note: text || null });
  if (error) throw error;
  return data;
}
