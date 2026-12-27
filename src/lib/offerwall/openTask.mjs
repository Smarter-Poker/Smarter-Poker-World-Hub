/**
 * Opening one task. The start is recorded first and the task opens second: a
 * partner's payment is matched to that record, so a task opened without one can
 * be finished and never paid.
 */
import {
  ACTIVITY_PATH,
  LAUNCH_PATH,
  isFeaturedPlayerSurvey,
  isHostedWallOffer,
  isOfferwallGgHostedWallUrl,
  taskLink,
} from './unifiedEarnFeed.mjs';
import { microTaskDeviceHeaders } from './deviceId.mjs';

export const PLAYER_SURVEY_PATH = '/hub/player-survey';
export const TASK_ENDED = 'This Task Has Ended. Please Pick Another One.';
export const NOT_OPENED = 'This Task Could Not Be Opened. Please Try Again.';
/** The same words as the Club Arena page. */
export const OPENS_IN_TAB = 'This Task Opens In Its Own Tab. Your Diamonds Come Back Here.';
export const NOT_HERE = 'This Task Does Not Open In This Browser. Please Pick Another One.';

/** The partner's own id, without the provider in front. */
export function rawOfferIdOf(offer) {
  const provider = String(offer?.provider || '').trim();
  const id = String(offer?.offerId || offer?.id || '').trim();
  return provider && id.startsWith(`${provider}:`) ? id.slice(provider.length + 1) : id;
}

function pageUrlOf(raw) {
  try {
    const url = new URL(String(raw || ''));
    return url.protocol === 'https:' && !isOfferwallGgHostedWallUrl(url.toString()) ? url.toString() : '';
  } catch {
    return '';
  }
}

/**
 * `outboundPath` is offerwallOutboundPath: a store address becomes our own exit
 * path, anything else null. Answers one of
 *   { mode: 'internal' | 'store', path }, { mode: 'frame' | 'tab', url },
 *   { mode: 'refused', error, ended, retry }.
 * 'tab' is a link for the player to press: a browser blocks a tab that opens by
 * itself after a request, and an iPhone always does.
 */
export async function openTask(offer, { token, outboundPath, fetchImpl = fetch }) {
  if (isFeaturedPlayerSurvey(offer)) return { mode: 'internal', path: PLAYER_SURVEY_PATH };

  const refused = (error, { ended = false, retry = !ended } = {}) => ({
    mode: 'refused', ended, retry, error: error && !/^[A-Z0-9_]+$/i.test(error) ? error : ended ? TASK_ENDED : NOT_OPENED,
  });
  const ask = async (path, init = {}) => {
    const response = await fetchImpl(path, {
      ...init, headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(typeof window !== 'undefined' && window.Capacitor ? { 'X-Smarter-Native-App': '1' } : {}), ...microTaskDeviceHeaders(), ...init.headers },
    });
    const body = (await response.json().catch(() => null)) || {};
    if (response.ok) return { body };
    // Over for this player, so asking again changes nothing.
    const ended = response.status === 410 || body.code === 'task_ended' || body.code === 'not_in_your_country';
    return { refusal: refused(body.error, { ended, retry: !ended && response.status !== 403 }) };
  };

  if (!token || isHostedWallOffer(offer)) return refused('');
  const clickUrl = String(offer?.clickUrl || '');
  const offerId = rawOfferIdOf(offer);
  try {
    let answer = { mode: 'store', path: outboundPath(clickUrl) };
    if (!answer.path) {
      const params = new URLSearchParams({ provider: String(offer.provider || ''), offerId, u: clickUrl, mode: 'json' });
      const launch = await ask(`${LAUNCH_PATH}?${params}`);
      if (launch.refusal) return launch.refusal;
      if (launch.body.mode === 'store') {
        answer = { mode: 'store', path: outboundPath(launch.body.storeUrl) };
      } else if (launch.body.mode === 'frame') {
        // Before frameBlocked: a page that refuses a frame still opens in a tab.
        if (launch.body.openIn === 'tab') answer = { mode: 'tab', url: pageUrlOf(launch.body.tabUrl) };
        else if (launch.body.frameBlocked) return refused(NOT_HERE, { retry: false });
        else answer = { mode: 'frame', url: pageUrlOf(clickUrl) };
      }
      if (!answer.path && !answer.url) return refused('');
    }
    const start = await ask(ACTIVITY_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: offer.provider,
        offerId,
        event: 'start',
        title: offer.title,
        category: offer.category,
        listingProof: offer.listingProof || undefined,
        repeatable: Boolean(offer.repeatable),
      }),
    });
    if (start.refusal) return start.refusal;
    return start.body.ok === true ? answer : refused('');
  } catch {
    return refused('');
  }
}

// ---------------------------------------------------------------------------
// A task for a phone, looked at on a computer
// ---------------------------------------------------------------------------

export const SEND_TO_PHONE_PATH = '/api/offerwall/send-to-phone';

/** Never ends with nothing to do: with no notification sent, the same address is there to scan. */
export async function sendTaskToPhone(offer, { token, origin, fetchImpl = fetch }) {
  const scan = 'Scan This With Your Phone To Open The Task.';
  let body = {};
  let status = 0;
  try {
    const response = await fetchImpl(SEND_TO_PHONE_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(typeof window !== 'undefined' && window.Capacitor ? { 'X-Smarter-Native-App': '1' } : {}) },
      body: JSON.stringify({ offerId: offer.id }),
    });
    status = response.status;
    body = (await response.json().catch(() => null)) || {};
  } catch {
    // The code below still opens the task.
  }
  const ours = /^\/hub\//.test(String(body.link || '')) ? body.link : taskLink(offer);
  const link = `${origin}${ours}`;
  if (body.ok === true) return { sent: body.sent === true, words: body.sent === true ? 'Sent To Your Phone. Open The Notification There.' : scan, link };
  const why = status === 429 ? 'You Have Sent Many Tasks This Hour.' : 'The Notification Was Not Sent.';
  return { sent: false, words: `${why} ${scan}`, link };
}
