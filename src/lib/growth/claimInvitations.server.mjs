// Claim invitations for venues (2026-12-30) and public games and leagues (2026-12-31).
//
// An invitation is a row in growth_auto_outreach_queue like any other organizer
// email, sent by the same sender. Its dedupe key is the address, so one business
// has one row: one opt-out list, one history, one daily cap, and never both a cold
// email and an invitation. metadata.claim marks the row; the link is made only
// when the email is about to leave.
//
// A game read from a public calendar (pnm_game_imports) is invited the same way,
// from the same daily limit, only through the role mailbox its organization
// publishes on that same website. A page about a home or private game, a social
// profile and a personal address are refused by the contact reader, so a private
// host is never written to here. They are reached inside the app instead.
import { createHmac, randomBytes } from 'node:crypto';
import { idBatches } from '../inBatches.mjs';
import { contactOperation } from '../poker-near-me/organizerContactServer.mjs';
import { collectOrganizerContacts } from '../poker-near-me/organizerContacts.mjs';
import { staffOperation } from '../poker-near-me/organizerInviteServer.mjs';
import { STARTER_CONTACTS, STARTER_SOURCES } from '../home-games/starterSources.mjs';
import { SHARED_PAGES } from '../home-games/foundGames.mjs';

// The platform's own account issues; the owner's personal accounts never do.
const ISSUER = '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
const PROBE = 'ef930f22-2df7-4c6d-aabf-deea41adcf0d';
export const CLAIMS_PER_DAY = 3;
const SITE = 'https://smarter.poker';
const VENUE_TYPES = ['casino', 'poker_room', 'poker_club', 'charity'];
// Nearest first: Illinois, then its neighbors in this order. Within a state the
// Chicago launch area leads. A venue without a known city and state is never invited.
const STATES = ['IL', 'IN', 'WI', 'IA', 'MO', 'MI', 'KY'];
const LAUNCH = {
  IL: ['chicago', 'oak lawn', 'east hazel crest', 'joliet', 'crete', 'des plaines', 'schaumburg', 'willowbrook', 'rosemont',
    'waukegan', 'elgin', 'aurora', 'naperville', 'evanston', 'skokie', 'cicero', 'berwyn', 'arlington heights', 'bolingbrook',
    'orland park', 'tinley park', 'palatine', 'downers grove', 'lombard', 'elmhurst', 'romeoville', 'crystal lake', 'mchenry'],
  IN: ['hammond', 'gary', 'east chicago', 'michigan city', 'merrillville', 'crown point', 'valparaiso'],
};
const invitationRank = (venue) => {
  const state = String(venue?.state || '').trim().toUpperCase();
  const city = String(venue?.city || '').trim().toLowerCase();
  const index = STATES.indexOf(state);
  return index < 0 || !/[a-z]/.test(city) || /^(?:unknown|n\/a|none|tbd|null|various|multiple)\b/.test(city) ? -1
    : index * 2 + ((LAUNCH[state] || []).includes(city) ? 0 : 1);
};

function proofFor(rowId, env = process.env) {
  const secret = [env.GROWTH_CAPTURE_SECRET, env.ADMIN_ROUTE_SECRET, env.SUPABASE_SECRET_KEY, env.SUPABASE_SERVICE_ROLE_KEY]
    .map((value) => String(value || '').trim()).find((value) => value.length >= 16);
  // No secret, no invitation. A guessable proof would give a venue away.
  return secret ? createHmac('sha256', secret).update('organizer-claim-v1|' + rowId).digest('hex') : null;
}

/** Runs the real claim path end to end and undoes it. { ok } or { ok:false, step, error }. */
export async function checkClaimPath(db) {
  try {
    const { data, error } = await db.rpc('organizer_invite_canary', { p_actor: ISSUER, p_user: PROBE });
    if (error) return { ok: false, step: 'database', error: String(error.message || error).slice(0, 200) };
    return data?.ok === true ? { ok: true } : { ok: false, step: data?.step || 'unknown', error: data?.error || 'No answer' };
  } catch (error) {
    return { ok: false, step: 'database', error: String(error?.message || error).slice(0, 200) };
  }
}

const rows = async (query) => {
  const { data, error } = await query;
  if (error || !Array.isArray(data)) throw new Error(error?.message || 'Claim invitations could not be read');
  return data;
};

/** How many invitations of either kind may still be queued today. */
async function roomToday(db, now, limit) {
  const recent = await rows(db.from('growth_auto_outreach_queue').select('id, metadata')
    .gte('created_at', new Date(now - 20 * 3600000).toISOString()).not('metadata->claim', 'is', null).limit(limit));
  return limit - recent.length;
}

/** Adds one row, or answers false when this address is already in the queue. */
async function enqueue(db, email, row) {
  const { data, error } = await db.from('growth_auto_outreach_queue').upsert({
    dedupe_key: 'email:' + email, tracking_token: 'ao_' + randomBytes(14).toString('hex'), prospect_email: email,
    prebuilt_asset_url: SITE + '/hub/poker-near-me/claim-venue', demo_url: SITE + '/commander/demo',
    outreach_status: 'queued', touch_count: 0, recipient_domain: email.split('@')[1], ...row,
  }, { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('id').maybeSingle();
  if (error) throw new Error(error.message || 'Claim invitation could not be queued');
  return Boolean(data?.id);
}

const freeToInvite = async (db, kind, id) => {
  const listed = (await staffOperation(db, ISSUER, 'GET', { kind, q: id })).body?.rows?.find((row) => row.id === id);
  return Boolean(listed && !listed.blocked && !listed.invitation);
};

/**
 * Queues at most CLAIMS_PER_DAY venues, nearest first, whose own website publishes an
 * address on its own domain and who have never been contacted by us in any way.
 */
export async function queueClaimInvitations(db, { now = Date.now(), check = checkClaimPath, limit = CLAIMS_PER_DAY } = {}) {
  let room = await roomToday(db, now, limit);
  if (room <= 0) return { queued: 0, reason: 'daily_limit' };

  const venues = (await rows(db.from('poker_venues').select('id, name, city, state, venue_type, website, slug')
    .in('state', ['IL', 'IN', 'WI', 'IA', 'MO', 'MI', 'KY']).in('venue_type', ['casino', 'poker_room', 'poker_club', 'charity']).eq('is_active', true)
    .is('canonical_venue_id', null).is('retired_at', null).is('claimed_by', null).is('home_group_id', null)
    .not('website', 'is', null).order('id').limit(1000)))
    .filter((venue) => VENUE_TYPES.includes(venue.venue_type) && invitationRank(venue) >= 0)
    .sort((a, b) => invitationRank(a) - invitationRank(b) || a.id - b.id);
  if (!venues.length) return { queued: 0, reason: 'nobody_due' };

  // A venue already in the queue, under any address, has been or will be contacted.
  const known = new Set();
  for (const batch of idBatches(venues.map((venue) => venue.id))) {
    for (const row of await rows(db.from('growth_auto_outreach_queue').select('venue_id').in('venue_id', batch).limit(1000))) known.add(Number(row.venue_id));
  }

  let queued = 0;
  let checked = null;
  for (const venue of venues) {
    if (room <= 0) break;
    if (known.has(Number(venue.id))) continue;
    const id = String(venue.id);
    const contact = (await contactOperation(db, ISSUER, 'GET', { kind: 'venue', id })).body;
    if (!contact?.success || contact.blocked) continue;
    const mail = contact.contacts.find((item) => item.type === 'email');
    if (!mail) continue;
    if (!await freeToInvite(db, 'venue', id)) continue;
    // A broken claim path would waste the one good first impression.
    checked ??= await check(db);
    if (!checked.ok) return { queued, reason: 'claim_path_failed', step: checked.step, error: checked.error };
    if (!await enqueue(db, mail.value, {
      prospect_name: venue.name, organization_name: venue.name,
      vertical: venue.venue_type === 'charity' ? 'charities' : 'poker_clubs', source_type: 'poker_venue_website',
      source_url: mail.sourceUrl, website_url: venue.website, venue_id: venue.id, city: venue.city, state: venue.state,
      metadata: { venueSlug: venue.slug || null, venueType: venue.venue_type, extractionMethod: 'mailto',
        claim: { evidence: `Automated: ${mail.value} is published on the venue website ${mail.sourceUrl}`.slice(0, 500) } },
    })) continue;
    queued += 1;
    room -= 1;
  }
  return { queued };
}

const DAY = 86400000;
// The link lives seven days from the first email, so the listing must too.
const LISTING_DAYS = 8;
const WEBSITES_PER_DAY = 3;
const PAGE = 1000;
const PRIVATE_GAME = /\b(?:home|private|residence|invite[ -]?only|members[ -]?only)\b/i;
const FREE_MAIL = /@(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|aol|icloud|me|mac|comcast|att|sbcglobal|verizon|protonmail|proton)\./i;
const hostOf = (url) => (URL.canParse(url || '') ? new URL(url).hostname.toLowerCase().replace(/^www\./, '') : '');

const contactOf = (listing) => [listing.pnm_game_contacts].flat()[0] || null;
const readByPerson = (listing) => listing.pnm_game_sources?.read_by === 'person';
// Who a game belongs to. A page a person read is often on a website many organizers
// share, so that organizer is known by the address it publishes, never by the website.
const organizationOf = (listing) => {
  if (!readByPerson(listing)) return hostOf(listing.pnm_game_sources?.url);
  const contact = contactOf(listing);
  return contact?.email && contact.kind !== 'home_group' ? contact.email : '';
};

/**
 * Queues launch-area public games and leagues, one per organization, from what is
 * left of the same daily limit. Runs once a day beside the claim check, because it
 * reads up to WEBSITES_PER_DAY organizer websites and keeps no copy of them.
 */
export async function queueGameInvitations(db, { now = Date.now(), check = checkClaimPath, limit = CLAIMS_PER_DAY,
  collect = collectOrganizerContacts, env = process.env } = {}) {
  if (env.GROWTH_AUTO_OUTREACH_DISABLED === '1') return { queued: 0, reason: 'paused' };
  let room = await roomToday(db, now, limit);
  if (room <= 0) return { queued: 0, reason: 'daily_limit' };

  // A repeating game keeps its listing. A dated one is a new listing each time, so its link would break.
  // Every listing in the launch states is read. The first 200 by id, as it was, left most organizers out for good.
  const found = [];
  for (let from = 0, page; !page || page.length === PAGE; from += PAGE) {
    page = await rows(db.from('pnm_game_imports').select('id, name, city, state, frequency, pnm_game_sources!inner(url, enabled, read_by), pnm_game_contacts(organizer, kind, email, proof_url, checked_on)')
      .eq('status', 'published').eq('pnm_game_sources.enabled', true).is('group_id', null).not('frequency', 'is', null).in('state', ['IL', 'IN', 'WI', 'IA', 'MO', 'MI', 'KY'])
      .gt('expires_at', new Date(now + LISTING_DAYS * DAY).toISOString()).order('id').range(from, from + PAGE - 1));
    found.push(...page);
  }
  const listings = found
    .filter((listing) => invitationRank(listing) >= 0 && !PRIVATE_GAME.test(listing.name) && organizationOf(listing))
    .sort((a, b) => invitationRank(a) - invitationRank(b));
  const organizations = new Map();
  for (const listing of listings) {
    const host = organizationOf(listing);
    if (!organizations.has(host)) organizations.set(host, listing);
  }
  if (!organizations.size) return { queued: 0, reason: 'nobody_due' };

  // An organization written to at any address on its domain has been introduced already.
  const hosts = [...organizations.keys()];
  const domainOf = (key) => (key.includes('@') ? key.split('@')[1] : key);
  // A free mailbox's domain belongs to everybody, so only the address itself is known.
  const shared = (key) => FREE_MAIL.test('@' + domainOf(key));
  const written = [];
  for (const batch of idBatches(hosts.filter((key) => !shared(key)).map(domainOf))) {
    written.push(...await rows(db.from('growth_auto_outreach_queue').select('recipient_domain').in('recipient_domain', batch).limit(1000)));
  }
  for (const batch of idBatches(hosts.filter((key) => key.includes('@')).map((key) => 'email:' + key))) {
    written.push(...await rows(db.from('growth_auto_outreach_queue').select('dedupe_key').in('dedupe_key', batch).limit(1000)));
  }
  const seen = new Set(written.flatMap((row) => [row.recipient_domain, row.dedupe_key]).filter(Boolean));
  const known = new Set(hosts.filter((key) => seen.has('email:' + key) || (!shared(key) && seen.has(domainOf(key)))));
  const asked = new Set();
  for (const batch of idBatches(listings.map((listing) => listing.id))) {
    for (const row of await rows(db.from('pnm_game_requests').select('listing_id').eq('action', 'claim').in('listing_id', batch).limit(1000))) asked.add(row.listing_id);
  }
  const answered = new Set(listings.filter((listing) => asked.has(listing.id)).map(organizationOf));
  const due = hosts.filter((host) => !known.has(host) && !answered.has(host));
  if (!due.length) return { queued: 0, reason: 'nobody_due' };

  // A website that publishes no address must not hold the place of the next one.
  const turn = (Math.floor(now / DAY) * WEBSITES_PER_DAY) % due.length;
  let queued = 0;
  let checked = null;
  for (const host of [...due.slice(turn), ...due.slice(0, turn)].slice(0, WEBSITES_PER_DAY)) {
    if (room <= 0) break;
    const listing = organizations.get(host);
    const person = readByPerson(listing);
    const contact = contactOf(listing);
    const page = person ? hostOf(contact.proof_url) : host;
    const owned = !page || SHARED_PAGES.test(page) ? [] : await rows(db.from('poker_venues').select('id').ilike('website', `%${page}%`).not('claimed_by', 'is', null).limit(1));
    if (owned.length || !await freeToInvite(db, 'import', listing.id)) continue;
    checked ??= await check(db);
    if (!checked.ok) return { queued, reason: 'claim_path_failed', step: checked.step, error: checked.error };
    const website = new URL(listing.pnm_game_sources.url).origin + '/';
    // A website that refuses to be read is an ordinary answer, never a reason to look elsewhere.
    // A person already read the address on this organizer's own page.
    const contacts = person ? [] : await collect({ website, kind: 'lead', type: 'bar_leagues' }).then((found) => found.contacts, () => null);
    if (!contacts) continue;
    const read = person ? { email: contact.email, proof: contact.proof_url, checked: contact.checked_on }
      : Object.hasOwn(STARTER_CONTACTS, host) ? STARTER_CONTACTS[host] : null;
    const mail = contacts.find((item) => item.type === 'email' && item.value.split('@')[1] === host) || (read && { value: read.email, sourceUrl: read.proof, read: read.checked });
    if (!mail) continue;
    const organizer = person ? contact.organizer : STARTER_SOURCES.find((source) => hostOf(source.url) === host)?.organizer || host;
    if (!await enqueue(db, mail.value, {
      prospect_name: organizer, organization_name: organizer, vertical: 'bar_leagues', source_type: 'league_website',
      source_url: mail.sourceUrl, website_url: website, city: listing.city, state: listing.state,
      metadata: { extractionMethod: 'mailto', claim: { kind: 'import', id: listing.id, listing: listing.name, ...(person && { page: true }),
        evidence: (mail.read ? `Read ${mail.read}: ${mail.value} is published at ${mail.sourceUrl}`
          : `Automated: ${mail.value} is published on the organizer website ${mail.sourceUrl}`).slice(0, 500) } },
    })) continue;
    queued += 1;
    room -= 1;
  }
  return { queued };
}

/** 'ready', 'gone' when the listing left the directory or was claimed, 'later' when that cannot be read. */
async function gameStillListed(db, id) {
  const { data, error } = await db.from('pnm_game_imports').select('id, status, group_id, expires_at').eq('id', id).maybeSingle();
  if (error) return 'later';
  return data?.status === 'published' && !data.group_id && Date.parse(data.expires_at) > Date.now() ? 'ready' : 'gone';
}

/** 'ready' with a link, 'claimed' or 'gone' (never send), or 'later' (try the next run). */
export async function prepareClaimInvitation(db, row, env = process.env) {
  const code = proofFor(row.id, env);
  const { evidence, kind = 'venue', id = row.venue_id } = row.metadata?.claim || {};
  if (!code || !evidence || !id) return { state: 'gone' };
  if (kind === 'import') {
    const listed = await gameStillListed(db, id);
    if (listed !== 'ready') return { state: listed };
  }
  const { status, body } = await staffOperation(db, ISSUER, 'POST', { action: 'issue', kind, id: String(id),
    email: row.prospect_email, evidence, verified: true, requestId: row.id, code });
  if (status === 200 && body?.link) {
    const link = new URL(body.link);
    const tracked = `${SITE}/api/growth/capture?outreach=${encodeURIComponent(row.tracking_token)}&dest=${encodeURIComponent(link.pathname + link.search)}`;
    // The proof stays in the fragment: browsers carry it across the redirect and never send it to a server.
    return { state: 'ready', link: tracked + link.hash, expiresAt: body.expiresAt };
  }
  return { state: status === 409 ? 'gone' : 'later' };
}

const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (value) => String(value || '').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();

export function buildClaimInvitationEmail(row, { touchNumber = 1, link, unsubUrl, postalLine }) {
  const game = row.metadata?.claim?.kind === 'import' ? plain(row.metadata.claim.listing) || 'Your Poker Game' : null;
  const team = plain(row.organization_name) || 'Your Poker Room';
  const name = game || team;
  const place = plain([row.city, row.state].filter(Boolean).join(', '));
  const subject = touchNumber === 1 ? `${name}: your Smarter.Poker listing is ready to claim` : `Reminder: claim the ${name} listing`;
  const lines = touchNumber === 1 && game ? [
    `${game}${place ? ` in ${place}` : ''} is listed on Smarter.Poker, where players look for live games nearby, because ${row.metadata.claim.page ? 'you advertise it on a public page' : 'your website publishes it on a public calendar'}. I would like whoever runs it to control the listing.`,
    'The link below opens the listing with the details we have. Add your name and phone number, and we check the claim and connect the listing to your account.',
  ] : touchNumber === 1 ? [
    `${name}${place ? ` in ${place}` : ''} is already listed on Smarter.Poker, where players look for live games nearby. I would like you to be the one who controls it.`,
    'The link below opens your listing with the details we have. Check them, add your name and phone number, and it is yours. It takes about a minute.',
  ] : [
    `A short reminder that the ${name} listing on Smarter.Poker is still waiting for someone from your team. This is the last note I will send about it.`,
  ];
  const close = [
    'Claiming the listing is free. Please open the link yourself or pass it to whoever runs your games: it works once, only for this email address, and expires 7 days after my first email.',
    ...(game ? [] : ['Our game-running software, Club Commander, is optional and paid. You do not need it to own your listing.']),
    'If something about the listing is wrong, or you would rather not be listed, just reply and I will fix it.',
  ];
  const label = `Review And Claim ${name}`;
  const p = (text) => `<p style="margin:0 0 14px;">${escapeHtml(text)}</p>`;
  const html = '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;margin:0 auto;padding:16px 12px;">'
    + p(`Hi ${team} team,`) + lines.map(p).join('')
    + `<p style="margin:0 0 16px;"><a href="${escapeHtml(link)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">${escapeHtml(label)}</a></p>`
    + close.map(p).join('') + '<p style="margin:0 0 22px;">Best,<br>Dan<br>Founder, Smarter.Poker</p>'
    + `<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">Sent to the public contact address on your website, ${escapeHtml(row.prospect_email)}. <a href="${escapeHtml(unsubUrl)}" style="color:#4b5563;">Unsubscribe</a><br>${escapeHtml(postalLine)}</p></div>`;
  const text = [`Hi ${team} team,`, ...lines, `${label}: ${link}`, ...close, 'Best,\nDan\nFounder, Smarter.Poker', `Unsubscribe: ${unsubUrl}\n${postalLine}`].join('\n\n');
  return { subject, html, text, segment: 'claim_invitation' };
}

/** After a claim is accepted, the outreach history says so and nothing more is sent. */
export async function markInvitationClaimed(db, email) {
  await db.from('growth_auto_outreach_queue').update({ outreach_status: 'claimed', next_touch_after: null, updated_at: new Date().toISOString() })
    .eq('dedupe_key', 'email:' + String(email || '').trim().toLowerCase()).not('metadata->claim', 'is', null).select('id');
}

export async function invitationFunnel(db, day) {
  const { data, error } = await db.rpc('organizer_invite_funnel', { p_day: day });
  if (error || !data) throw new Error(error?.message || 'Invitation figures unavailable');
  return data;
}
