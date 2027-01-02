// Every email to a business that has not written to us first: what it says, who
// approved it, and the one place it leaves from (owner, December 31, 2026:
// "Before you ever send a message you should of asked me for approval").
import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { POSTAL_ADDRESS } from '../email/postalAddress.mjs';
import { verifyRecipientDomainMx } from './autonomousLeadScraper.server.mjs';
import { prepareClaimInvitation } from './claimInvitations.server.mjs';
import { buildGrowthUnsubscribeUrl, isWithinProspectLocalOutreachWindow, readColdOutreachOptOut, readOutreachAllowance } from './growthEventLifecycle.server.mjs';
import { emailFingerprint, outreachSender, ownerApproved } from './outreachIdentity.mjs';

export const LETTER = 'letter';
const TABLE = 'growth_auto_outreach_queue';

// The words the owner reads on Admin, Email Approvals. {{room}} becomes the business
// name. {{link}} becomes its own private claim link in the moment the letter leaves.
export const LETTERS = {
  room: { subject: 'Is this right for {{room}}?', text: [
    'Hi,',
    "I'm Dan. I run Smarter.Poker, where players look up live games near them. {{room}} is already listed, but I put it together from your website, so I'd like someone who works there to check it.",
    "Here's your listing: {{link}}",
    "Fix anything that's wrong and claim it, so you control it from now on. It's free.",
    "If you'd rather not be listed, just reply and I'll take it down.",
    'Dan',
  ].join('\n\n') },
  host: { subject: 'Want more players at your poker night?', text: [
    'Hi,',
    "I'm Dan, and I run Smarter.Poker, where players look for poker games near them. I'd love to help more of them find yours. Listing your game is free, and there are two easy ways to do it:",
    '1. We do it for you. Just reply with:\n- The name of your game\n- The city\n- The day and time\n- What you play, and the buy-in (or "free")',
    "We'll build the listing and send it to you to check before it goes live.",
    '2. Do it yourself. Create a free account and list it here:\nhttps://smarter.poker/hub/commander/home-games/create',
    'Either way, your street address stays private until you choose to share it with a player.',
    "Questions? Just reply. I'm happy to help.",
    'Dan\nFounder, Smarter.Poker',
  ].join('\n\n') },
  league: { subject: 'Helping players find {{room}} games', text: [
    'Hi,',
    "I'm Dan, and I run Smarter.Poker, where players look for poker games near them. I'd like to help more of them find {{room}} games.",
    'We can list each of your weekly locations for free, with the day, the time and a link back to your site. Just reply with your schedule, or tell me which page to use. We build the listings and send them to you to check before anything goes live.',
    "I haven't copied anything from your site, and I won't without your OK.",
    'Would you be open to it?',
    'Dan\nFounder, Smarter.Poker',
  ].join('\n\n') },
};
export const LINK = '{{link}}';
/** Strips any prior letter and owner approval when an address rotates so a new recipient requires fresh approval. */
export function clearOwnerLetterApproval(metadata) {
  const { ownerApproval, letter: _old, ...kept } =
    metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {};
  return kept;
}
/** A venue in our directory gets the listing letter, a poker night the host letter, a league its own, anyone else none. */
export const letterKind = (row) => (row?.venue_id ? 'room' : { home_games: 'host', bar_leagues: 'league' }[row?.vertical] || null);
/** The letter for one business, or null when the words cannot be used for it. */
export function writeLetter(row, { subject, text } = {}) {
  const kind = letterKind(row);
  const name = String(row?.organization_name || '').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
  const fill = (words) => String(words || '').replaceAll('{{room}}', name).trim();
  const letter = { subject: fill(subject).replace(/\s+/g, ' '), text: fill(text).replace(/\r\n/g, '\n') };
  if (!kind || !name || !letter.subject || letter.subject.length > 150 || letter.text.length < 40 || letter.text.length > 4000) return null;
  if (/\{\{|\}\}/.test((letter.subject + letter.text).replaceAll(LINK, '')) || letter.subject.includes(LINK)) return null;
  return (kind === 'room') === letter.text.includes(LINK) ? letter : null;
}

const COLUMNS = 'id, organization_name, prospect_email, city, state, vertical, venue_id, website_url, source_url, outreach_status, last_error, touch1_sent_at, created_at, metadata';
const WAITING = (row) => !row.touch1_sent_at && (row.outreach_status === 'queued' || row.last_error === 'owner_approval_required');
/** A mailbox run by another part of the building. It is shown to the owner, never decided for him. */
const OTHER_DESK = /^(?:hotel\w*|mobileapp|app|programs?|mythoughts|guest\w*|guest\.services|feedback|customer\w*|webcontact\w*|marketing|support|web\w*|events?|careers?|jobs?|hr|press|media)@/i;

function stateOf(row) {
  if (row.touch1_sent_at) return row.outreach_status === 'bounced' ? 'bounced' : row.outreach_status === 'replied' ? 'replied' : 'sent';
  if (row.last_error === 'owner_rejected') return 'rejected';
  if (!WAITING(row)) return null;
  const letter = row.metadata?.letter;
  return row.outreach_status === 'queued' && letter && ownerApproved(row, LETTER, emailFingerprint(letter)) ? 'approved' : 'waiting';
}

/** Everything the approval page shows. An unreadable list throws; it is never shown as empty. */
export async function listLetters(db, now = Date.now()) {
  const { data, error } = await db.from(TABLE).select(COLUMNS)
    .or('outreach_status.eq.queued,last_error.in.(owner_approval_required,owner_rejected),touch1_sent_at.not.is.null').order('organization_name').limit(1000);
  if (error || !Array.isArray(data)) throw new Error(error?.message || 'Email drafts could not be read');
  const letters = data.map((row) => ({ id: row.id, state: stateOf(row), kind: letterKind(row), room: row.organization_name, email: row.prospect_email,
    place: [row.city, row.state].filter(Boolean).join(', '), website: row.website_url, foundOn: row.source_url || row.website_url, venueId: row.venue_id,
    sentAt: row.touch1_sent_at, letter: row.metadata?.letter || null, checked: row.metadata?.addressCheck || null, otherDesk: OTHER_DESK.test(row.prospect_email || '') }))
    .filter((row) => row.state);
  return { templates: LETTERS, letters, sending: await readOutreachAllowance(db, now) };
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
/**
 * Saves the owner's yes or no. approve writes, for each business, the letter it will
 * get and his approval of exactly that letter to exactly that address. A row that was
 * sent, or that the words do not fit, is returned in refused and is not touched.
 */
export async function decideLetters(db, { decision, ids, subject, text, words, lettersByKind }, actor, now = new Date()) {
  const wanted = Array.isArray(ids) ? [...new Set(ids)].filter((id) => UUID.test(id)) : [];
  if (!UUID.test(actor || '') || !['approve', 'reject'].includes(decision) || !wanted.length || wanted.length > 100) return { ok: false, error: 'Choose At Least One Business.' };
  // in-list: bounded, 100 ids at most (checked above)
  const { data, error } = await db.from(TABLE).select(COLUMNS).in('id', wanted).limit(100);
  if (error || !Array.isArray(data)) throw new Error(error?.message || 'Email drafts could not be read');
  const at = now.toISOString();
  const done = []; const refused = [];
  for (const row of data) {
    const may = WAITING(row) || row.last_error === 'owner_rejected';
    const rowKind = letterKind(row);
    const kindTemplate =
      lettersByKind && typeof lettersByKind === 'object' && rowKind && lettersByKind[rowKind] && typeof lettersByKind[rowKind] === 'object'
        ? lettersByKind[rowKind]
        : { subject, text };
    const letter = decision === 'approve' && may ? writeLetter(row, kindTemplate) : null;
    if (!may || row.touch1_sent_at || (decision === 'approve' && !letter)) { refused.push(row.organization_name); continue; }
    const recipient = row.prospect_email.trim().toLowerCase();
    const { ownerApproval, letter: _old, ...kept } = row.metadata || {};
    const patch = decision === 'reject'
      ? { outreach_status: 'skipped', last_error: 'owner_rejected', next_touch_after: null, metadata: { ...kept, ownerRejected: { at, actor } } }
      : { outreach_status: 'queued', last_error: null, touch_count: 0, next_touch_after: null, metadata: { ...kept, letter,
        ...(letter.text.includes(LINK) && !kept.claim ? { claim: { evidence: `The owner approved ${recipient} for ${row.organization_name}. Found on ${row.source_url || row.website_url || 'its website'}`.slice(0, 500) } } : {}),
        ownerApproval: { recipient, touches: [LETTER], fingerprints: [emailFingerprint(letter)], at, actor, words: String(words || 'Approved On The Email Approvals Page').slice(0, 200) } } };
    const { data: saved, error: failed } = await db.from(TABLE).update({ ...patch, updated_at: at })
      .eq('id', row.id).eq('prospect_email', row.prospect_email).is('touch1_sent_at', null).neq('outreach_status', 'sending').select('id');
    if (failed) throw new Error(failed.message);
    (saved?.length === 1 ? done : refused).push(row.organization_name);
  }
  return { ok: true, done, refused };
}

// Letters: one email to one business, in the exact words the owner approved, once.
// The saved row holds the letter and his approval of it. A changed word, another
// address, an opt-out or a letter already sent stops it. Nothing here writes a
// letter, and no follow-up exists. The daily limit, the bounce and complaint stop
// and business hours are the ones every business email obeys.
const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const linked = (s) => escape(s).replace(/https:\/\/[^\s<]+/g, (url) => `<a href="${url}">${url.includes('/api/growth/capture') ? 'See Your Listing' : url}</a>`);

export async function sendApprovedLetters(db, { now = Date.now(), env = process.env, fetchImpl = globalThis.fetch, optedOut = readColdOutreachOptOut,
  allowance = readOutreachAllowance, mailbox = verifyRecipientDomainMx, invite = prepareClaimInvitation } = {}) {
  if (env.GROWTH_AUTO_OUTREACH_DISABLED === '1') return { sent: 0, reason: 'switched_off' };
  const { data, error } = await db.from(TABLE).select('id, tracking_token, prospect_email, prospect_phone, organization_name, venue_id, state, prospect_timezone, metadata')
    .eq('outreach_status', 'queued').is('touch1_sent_at', null).not('metadata->letter', 'is', null).order('created_at', { ascending: true }).limit(200);
  if (error) return { sent: 0, reason: 'unreadable' };
  const ready = (data || []).filter((row) => {
    const { subject, text } = row.metadata?.letter || {};
    return subject && text && ownerApproved(row, LETTER, emailFingerprint({ subject, text }))
      && isWithinProspectLocalOutreachWindow(row, new Date(now)).allowed;
  });
  if (!ready.length) return { sent: 0 };
  const { left, paused } = await allowance(db, now);
  if (!(left > 0)) return { sent: 0, reason: paused || 'daily_limit' };
  const at = new Date(now).toISOString();
  let sent = 0;
  for (const row of ready) {
    if (sent >= left) break;
    const sender = outreachSender(row.tracking_token, env);
    if (!sender.from) break; // Never from a no-reply address: the answer has to reach the owner.
    const to = row.prospect_email.trim().toLowerCase();
    const save = (patch, from) => db.from(TABLE).update({ ...patch, updated_at: at }).eq('id', row.id).eq('outreach_status', from).select('id');
    const refused = await optedOut(db, to, row.prospect_phone || null);
    if (refused === null) continue; // Unreadable is not permission; the next run asks again.
    if (refused) { await save({ outreach_status: 'unsubscribed' }, 'queued'); continue; }
    const mx = await Promise.resolve(mailbox(to, { adm: db, fetchImpl })).catch(() => null);
    if (mx?.valid === false) { await save({ outreach_status: 'skipped', last_error: 'mx_invalid' }, 'queued'); continue; }
    const { data: mine } = await save({ outreach_status: 'sending' }, 'queued');
    if (mine?.length !== 1) continue;
    const { subject } = row.metadata.letter;
    let { text } = row.metadata.letter;
    if (text.includes(LINK)) {
      const claim = await invite(db, row, env).catch(() => ({ state: 'later' }));
      if (claim.state !== 'ready') {
        await save({ outreach_status: claim.state === 'later' ? 'queued' : 'skipped', last_error: `claim_invitation_${claim.state}` }, 'sending');
        continue;
      }
      text = text.replaceAll(LINK, claim.link);
    }
    const stop = buildGrowthUnsubscribeUrl(`email:${to}`, `email:${to}`);
    const html = `<div style="color:#111827;font-family:Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;">${
      text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;">${linked(p).replace(/\n/g, '<br>')}</p>`).join('')
    }<p style="font-size:12px;color:#6b7280;margin:22px 0 0;">Smarter.Poker, ${escape(POSTAL_ADDRESS)}. <a href="${escape(stop)}" style="color:#6b7280;">Unsubscribe</a></p></div>`;
    const mail = await sendTransactionalEmail({ to, subject, html, text: `${text}\n\nSmarter.Poker, ${POSTAL_ADDRESS}. Unsubscribe: ${stop}`,
      idempotencyKey: `approved-letter-${row.id}`, ...sender, headers: { 'List-Unsubscribe': `<${stop}>` }, env, fetchImpl });
    // A letter whose sending is in doubt is never tried again by itself.
    await save(mail.ok ? { outreach_status: 'touch1_sent', touch_count: 1, touch1_sent_at: at, resend_message_id: mail.id, last_error: null, next_touch_after: null }
      : { outreach_status: 'failed', last_error: `letter_not_sent:${mail.error}`.slice(0, 160) }, 'sending');
    if (mail.ok) sent += 1;
  }
  return { sent };
}
