import { createHash } from 'node:crypto';
import { stateCode } from './adFacts.mjs';
import { checkedSourceUrl } from './collectorSource.mjs';

// A player's suggestion is a support ticket holding a public link and a broad
// area. The link is never opened here. Tickets can also be written and edited
// by their own author, so staff only ever see one that passes these checks again.
export const SUGGESTION_SUBJECT = 'Public Game Suggestion';
const kinds = { home: 'Home Game', league: 'Poker League' };
const TICKETS = 'live_help_tickets';
const OPEN = ['open', 'in_progress'];
const OPEN_LIMIT = 5;
const TRIES = 5;
const cityName = /^[\p{L}][\p{L} .’'-]{0,59}$/u;

function publicLink(value) {
  const url = checkedSourceUrl(typeof value === 'string' ? value.trim() : '');
  if (url.length > 500 || /\/(?:invite|join)\//i.test(url) || /(^|\.)smarter\.poker$/i.test(new URL(url).hostname)) throw Error('Invalid Link');
  return url;
}

export function suggestionInput(body) {
  const city = typeof body?.city === 'string' ? body.city.trim() : '';
  const state = stateCode(body?.state);
  if (!cityName.test(city) || !state || typeof body.kind !== 'string' || !Object.hasOwn(kinds, body.kind)) return null;
  try { return { url: publicLink(body.url), kind: body.kind, city, state }; }
  catch { return null; }
}

const describe = ({ url, kind, city, state }) => ['Type: ' + kinds[kind], 'Area: ' + city + ', ' + state, 'Link: ' + url].join('\n');

export function readSuggestion(ticket) {
  const found = /^Type: (Home Game|Poker League)\nArea: ([^\n,]+), ([A-Z]{2})\nLink: (\S+)$/.exec(ticket?.description || '');
  if (!found) return null;
  const kind = Object.keys(kinds).find(key => kinds[key] === found[1]);
  const input = suggestionInput({ kind, city: found[2], state: found[3], url: found[4] });
  return input && { id: ticket.id, created_at: ticket.created_at, ...input, type: kinds[kind] };
}

// The ticket's own id is derived from the player, the link and the attempt.
// Two simultaneous sends therefore collide on the primary key, which is what
// keeps one open suggestion per link without a new index.
function ticketId(user, url, attempt) {
  const key = url.toLowerCase().replace(/^https:\/\/www\./, 'https://').replace(/\/+$/, '');
  const hex = createHash('sha256').update(JSON.stringify([SUGGESTION_SUBJECT, user, key, attempt])).digest('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), '8' + hex.slice(13, 16), 'a' + hex.slice(17, 20), hex.slice(20, 32)].join('-');
}

/** @returns {Promise<'saved'|'duplicate'|'reviewed'|'full'>} */
export async function saveSuggestion(db, user, input) {
  const idBatch = Array.from({ length: TRIES }, (_, attempt) => ticketId(user, input.url, attempt));
  const { data: earlier, error } = await db.from(TICKETS).select('id,status').in('id', idBatch);
  if (error) throw error;
  if (earlier.some(row => OPEN.includes(row.status))) return 'duplicate';
  const id = idBatch.find(candidate => !earlier.some(row => row.id === candidate));
  if (!id) return 'reviewed';
  const { data: waiting, error: failure } = await db.from(TICKETS).select('id').eq('user_id', user)
    .eq('subject', SUGGESTION_SUBJECT).in('status', ['open', 'in_progress']).limit(OPEN_LIMIT);
  if (failure) throw failure;
  if (waiting.length >= OPEN_LIMIT) return 'full';
  const { error: refused } = await db.from(TICKETS).insert({
    id, user_id: user, subject: SUGGESTION_SUBJECT, description: describe(input), priority: 'low', status: 'open',
  });
  if (refused?.code === '23505') return 'duplicate';
  if (refused) throw refused;
  return 'saved';
}

export async function openSuggestions(db, start) {
  const { data, error } = await db.from(TICKETS).select('id,description,created_at').eq('subject', SUGGESTION_SUBJECT)
    .in('status', ['open', 'in_progress']).order('created_at').order('id').range(start, start + 29);
  if (error) throw error;
  return data.map(ticket => readSuggestion(ticket) || { id: ticket.id, created_at: ticket.created_at, unreadable: true });
}

export async function closeSuggestion(db, id) {
  const { data, error } = await db.from(TICKETS).update({ status: 'resolved', resolved_at: new Date().toISOString() })
    .eq('id', id).eq('subject', SUGGESTION_SUBJECT).in('status', ['open', 'in_progress']).select('id').maybeSingle();
  if (error) throw error;
  return data?.id === id;
}
