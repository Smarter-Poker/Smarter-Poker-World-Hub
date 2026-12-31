// Venue claim invitations (2026-12-30).
//
// An invitation is a row in growth_auto_outreach_queue like any other organizer
// email, sent by the same sender. Its dedupe key is the address, so one business
// has one row: one opt-out list, one history, one daily cap, and never both a cold
// email and an invitation. metadata.claim marks the row; the link is made only
// when the email is about to leave.
import { createHmac, randomBytes } from 'node:crypto';
import { contactOperation } from '../poker-near-me/organizerContactServer.mjs';
import { staffOperation } from '../poker-near-me/organizerInviteServer.mjs';
import { usingProAccount } from '../email/resendAccount.mjs';

// The platform's own account issues; the owner's personal accounts never do.
const ISSUER = '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
const PROBE = 'ef930f22-2df7-4c6d-aabf-deea41adcf0d';
export const CLAIMS_PER_DAY = 3;
const SITE = 'https://smarter.poker';
const VENUE_TYPES = ['casino', 'poker_room', 'poker_club', 'charity'];
// Launch area: Chicago and its suburbs. Widen it here once Chicago has steady games.
const LAUNCH = {
  IL: ['chicago', 'oak lawn', 'east hazel crest', 'joliet', 'crete', 'des plaines', 'schaumburg', 'willowbrook', 'rosemont',
    'waukegan', 'elgin', 'aurora', 'naperville', 'evanston', 'skokie', 'cicero', 'berwyn', 'arlington heights', 'bolingbrook',
    'orland park', 'tinley park', 'palatine', 'downers grove', 'lombard', 'elmhurst', 'romeoville', 'crystal lake', 'mchenry'],
  IN: ['hammond', 'gary', 'east chicago', 'michigan city', 'merrillville', 'crown point', 'valparaiso'],
};
export const inLaunchArea = (venue) =>
  (LAUNCH[String(venue?.state || '').trim().toUpperCase()] || []).includes(String(venue?.city || '').trim().toLowerCase());

const OUTREACH_DOMAIN = 'outreach.smarter.poker';
/** Organizer outreach leaves from its own domain, so a complaint cannot hurt sign-in and receipt mail. */
export function outreachSender(trackingToken, env = process.env) {
  if (!usingProAccount(env)) return { replyTo: 'organizers@smarter.poker' };
  const code = /^ao_([0-9a-f]{28})$/.exec(String(trackingToken || ''))?.[1];
  return { from: `Dan at Smarter.Poker <dan@${OUTREACH_DOMAIN}>`, replyTo: `organizers${code ? '+' + code : ''}@${OUTREACH_DOMAIN}` };
}
/** The queue row a reply belongs to, even when a colleague answers from another address. */
export function outreachTokenFromRecipients(to) {
  for (const item of Array.isArray(to) ? to : [to]) {
    const code = /organizers\+([0-9a-f]{28})@outreach\.smarter\.poker/i.exec(String(item?.email || item || ''))?.[1];
    if (code) return 'ao_' + code.toLowerCase();
  }
  return null;
}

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
    if (error) return { ok: false, step: error.code === 'PGRST202' ? 'not_installed' : 'database', error: String(error.message || error).slice(0, 200) };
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

/**
 * Queues at most CLAIMS_PER_DAY launch-area venues whose own website publishes an
 * address on its own domain and who have never been contacted by us in any way.
 */
export async function queueClaimInvitations(db, { now = Date.now(), check = checkClaimPath, limit = CLAIMS_PER_DAY } = {}) {
  const recent = await rows(db.from('growth_auto_outreach_queue').select('id, metadata')
    .gte('created_at', new Date(now - 20 * 3600000).toISOString()).not('metadata->claim', 'is', null).limit(limit));
  let room = limit - recent.length;
  if (room <= 0) return { queued: 0, reason: 'daily_limit' };

  const venues = (await rows(db.from('poker_venues').select('id, name, city, state, venue_type, website, slug')
    .in('state', ['IL', 'IN']).in('venue_type', ['casino', 'poker_room', 'poker_club', 'charity']).eq('is_active', true)
    .is('canonical_venue_id', null).is('retired_at', null).is('claimed_by', null).is('home_group_id', null)
    .not('website', 'is', null).order('id').limit(200))).filter((venue) => VENUE_TYPES.includes(venue.venue_type) && inLaunchArea(venue));
  if (!venues.length) return { queued: 0, reason: 'nobody_due' };

  // A venue already in the queue, under any address, has been or will be contacted.
  const known = new Set((await rows(db.from('growth_auto_outreach_queue').select('venue_id')
    // in-list: bounded by the launch area, at most 200 venues
    .in('venue_id', venues.map((venue) => venue.id)).limit(1000))).map((row) => Number(row.venue_id)));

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
    const listed = (await staffOperation(db, ISSUER, 'GET', { kind: 'venue', q: id })).body?.rows?.find((row) => row.id === id);
    if (!listed || listed.blocked || listed.invitation) continue;
    // A broken claim path would waste the one good first impression.
    checked ??= await check(db);
    if (!checked.ok) return { queued, reason: 'claim_path_failed', step: checked.step, error: checked.error };
    const domain = mail.value.split('@')[1];
    const { data, error } = await db.from('growth_auto_outreach_queue').upsert({
      dedupe_key: 'email:' + mail.value, tracking_token: 'ao_' + randomBytes(14).toString('hex'),
      prospect_email: mail.value, prospect_name: venue.name, organization_name: venue.name,
      vertical: venue.venue_type === 'charity' ? 'charities' : 'poker_clubs', source_type: 'poker_venue_website',
      source_url: mail.sourceUrl, website_url: venue.website, venue_id: venue.id, city: venue.city, state: venue.state,
      prebuilt_asset_url: SITE + '/hub/poker-near-me/claim-venue', demo_url: SITE + '/commander/demo',
      outreach_status: 'queued', touch_count: 0, recipient_domain: domain,
      metadata: { venueSlug: venue.slug || null, venueType: venue.venue_type, extractionMethod: 'mailto',
        claim: { evidence: `Automated: ${mail.value} is published on the venue website ${mail.sourceUrl}`.slice(0, 500) } },
    }, { onConflict: 'dedupe_key', ignoreDuplicates: true }).select('id').maybeSingle();
    if (error) throw new Error(error.message || 'Claim invitation could not be queued');
    if (!data?.id) continue;
    queued += 1;
    room -= 1;
  }
  return { queued };
}

/** 'ready' with a link, 'claimed' or 'gone' (never send), or 'later' (try the next run). */
export async function prepareClaimInvitation(db, row, env = process.env) {
  const code = proofFor(row.id, env);
  const evidence = row.metadata?.claim?.evidence;
  if (!code || !evidence || !row.venue_id) return { state: 'gone' };
  const { status, body } = await staffOperation(db, ISSUER, 'POST', { action: 'issue', kind: 'venue', id: String(row.venue_id),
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
  const name = plain(row.organization_name) || 'Your Poker Room';
  const place = plain([row.city, row.state].filter(Boolean).join(', '));
  const subject = touchNumber === 1 ? `${name}: your Smarter.Poker listing is ready to claim` : `Reminder: claim the ${name} listing`;
  const lines = touchNumber === 1 ? [
    `${name}${place ? ` in ${place}` : ''} is already listed on Smarter.Poker, where players look for live games nearby. I would like you to be the one who controls it.`,
    'The link below opens your listing with the details we have. Check them, add your name and phone number, and it is yours. It takes about a minute.',
  ] : [
    `A short reminder that the ${name} listing on Smarter.Poker is still waiting for someone from your team. This is the last note I will send about it.`,
  ];
  const close = [
    'Claiming the listing is free. Please open the link yourself or pass it to whoever runs your games: it works once, only for this email address, and expires 7 days after my first email.',
    'If something about the listing is wrong, or you would rather not be listed, just reply and I will fix it.',
  ];
  const label = `Review And Claim ${name}`;
  const p = (text) => `<p style="margin:0 0 14px;">${escapeHtml(text)}</p>`;
  const html = '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;margin:0 auto;padding:16px 12px;">'
    + p(`Hi ${name} team,`) + lines.map(p).join('')
    + `<p style="margin:0 0 16px;"><a href="${escapeHtml(link)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">${escapeHtml(label)}</a></p>`
    + close.map(p).join('') + '<p style="margin:0 0 22px;">Best,<br>Dan<br>Founder, Smarter.Poker</p>'
    + `<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">Sent to the public contact address on your website, ${escapeHtml(row.prospect_email)}. <a href="${escapeHtml(unsubUrl)}" style="color:#4b5563;">Unsubscribe</a><br>${escapeHtml(postalLine)}</p></div>`;
  const text = [`Hi ${name} team,`, ...lines, `${label}: ${link}`, ...close, 'Best,\nDan\nFounder, Smarter.Poker', `Unsubscribe: ${unsubUrl}\n${postalLine}`].join('\n\n');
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
