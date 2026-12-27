/**
 * Surveys are asked for with each player's feed, and no list waits for them.
 *
 * A survey partner may take seconds. The page gets what arrived within GRACE_MS;
 * a slower answer keeps loading after the page has its list and is there for the
 * next read, which `surveysPending` in the feed asks the page to make.
 */
import { waitUntil } from '@vercel/functions';

export const GRACE_MS = 300;
/** With the feed's own two minutes counted from the same moment (feed/aggregate.mjs). */
const KEEP_MS = 60_000;
const answers = new Map();

export function clearPlayerSurveys() {
  answers.clear();
}

/** `{ offers, at, pending }`. A partner that failed throws, and is not asked again for KEEP_MS. */
export async function playerSurveys(adapter, ctx, { graceMs = GRACE_MS } = {}) {
  const match = ctx?.partnerMatch
    ? [ctx.partnerMatch.country, ctx.partnerMatch.zip, ctx.partnerMatch.genderCpx, ctx.partnerMatch.genderBitlabs].join(':')
    : 'nomatch';
  const key = [adapter.id, ctx.userId, ctx.ip, ctx.country, ctx.city, match].join('|');
  let entry = answers.get(key);
  if (!entry || (entry.at && Date.now() - entry.at >= KEEP_MS)) {
    const asked = { at: 0, offers: [], error: null };
    asked.done = Promise.resolve()
      .then(() => adapter.fetchOffers(ctx))
      .then((offers) => { asked.offers = Array.isArray(offers) ? offers : []; }, (error) => { asked.error = error; })
      .then(() => { asked.at = Date.now(); });
    entry = asked;
    if (answers.size > 1000) answers.clear();
    answers.set(key, asked);
    waitUntil(asked.done);
  }
  if (!entry.at) {
    let timer;
    await Promise.race([entry.done, new Promise((resolve) => { timer = setTimeout(resolve, graceMs); })]);
    clearTimeout(timer);
  }
  if (!entry.at) return { offers: [], at: 0, pending: true };
  if (entry.error) throw entry.error;
  return { offers: entry.offers, at: entry.at, pending: false };
}
