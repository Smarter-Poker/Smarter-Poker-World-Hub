/**
 * "I Need Help With This Task" opens the platform's own Help Ticket.
 *
 * A row in live_help_tickets is delivered to the owner's Messenger and phone by
 * the database (trigger zz_bug_report_reaches_owner). The player writes only a
 * note: the task, its partner, when it was started and where it stands are read
 * here. A player has one open ticket per task (index
 * live_help_tickets_one_open_micro_task).
 *
 * A picture may come with it (proof.mjs). A picture that is refused or cannot be
 * stored never costs the player the ticket: the answer says what happened to it.
 */

import { randomUUID } from 'node:crypto';
import { buildUserOfferHistory } from './feed/aggregate.mjs';
import { rawOfferId } from './listedTerms.mjs';
import { loadActivityRows, loadLedgerRows } from './playerRows.mjs';
import { dropProof, readProof, storeProof } from './proof.mjs';
import { PROOF_LINE, hasProof } from './proofLine.mjs';
import { cleanMicroTaskTitle } from './ratings.mjs';

export const HELP_SUBJECT = 'Micro Task Help:';
export const HELP_NOTE_MAX = 1000;
const PART_RE = /^[^\s[\]]{1,200}$/;
const REFERENCE_RE = /\[([^[\]]+)\]$/;

const STAGE_WORDS = Object.freeze({
  started: 'Started', waiting: 'Waiting For The Partner', held: 'Held', paid: 'Paid', not_paid: 'Not Paid', screened_out: 'Screened Out', reversed: 'Reversed',
});

const chicagoTime = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' });

function when(raw) {
  const at = Date.parse(raw || '');
  return Number.isFinite(at) ? `${chicagoTime.format(new Date(at))} Central` : 'Not Recorded';
}

function ticketReference(id) {
  return `HELP-${String(id).slice(0, 8).toUpperCase()}`;
}

async function openTicketFor(supabase, userId, key) {
  const { data, error } = await supabase
    .from('live_help_tickets')
    .select('id, subject, description')
    .eq('user_id', userId)
    .in('status', ['open', 'in_progress'])
    .like('subject', `${HELP_SUBJECT}%`)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data || []).find((row) => REFERENCE_RE.exec(String(row.subject || ''))?.[1] === key) || null;
}

/** The answer for a ticket that is already open. A picture sent now is added to it. */
async function alreadyOpen(supabase, ticket, picture) {
  const body = { ok: true, ticket: ticketReference(ticket.id), duplicate: true };
  if (!picture) return { statusCode: 200, body };
  if (!picture.ok) return { statusCode: 200, body: { ...body, proof: { stored: false, error: picture.error } } };
  let proof = await storeProof(supabase, ticket.id, picture);
  if (proof.stored && !hasProof(ticket.description)) {
    const { error } = await supabase
      .from('live_help_tickets')
      .update({ description: `${ticket.description || ''}\n${PROOF_LINE}` })
      .eq('id', ticket.id);
    if (error) {
      // Staff find a picture by that line, so one without it is not kept.
      await dropProof(supabase, ticket.id);
      proof = { stored: false, error: 'Your Picture Could Not Be Saved Right Now.' };
    }
  }
  return { statusCode: 200, body: { ...body, proof } };
}

/**
 * @param {{ mayOpen?: () => Promise<boolean> }} options asked just before a new
 *   ticket is written; when it answers false it has already answered the request
 * @returns {Promise<{ statusCode: number, body: object } | null>} null after mayOpen said no
 */
export async function openTaskHelpTicket(supabase, { userId, provider: rawProvider, offerId: rawId, note, proof: rawProof }, { mayOpen = async () => true } = {}) {
  const provider = String(rawProvider || '').trim().toLowerCase();
  const offerId = rawOfferId(provider, rawId);
  if (!userId || !PART_RE.test(provider) || !PART_RE.test(offerId)) {
    return { statusCode: 400, body: { ok: false, ticket: null, error: 'Choose The Task You Need Help With.' } };
  }
  const key = `${provider}:${offerId}`;
  const failed = { statusCode: 503, body: { ok: false, ticket: null, error: 'Your Help Ticket Could Not Be Opened Right Now. Please Try Again.' } };
  const picture = rawProof ? readProof(rawProof) : null;
  try {
    const existing = await openTicketFor(supabase, userId, key);
    if (existing) return alreadyOpen(supabase, existing, picture);

    const [catalog, ledgerRows, activityRows] = await Promise.all([
      supabase
        .from('micro_task_offers')
        .select('provider, offer_id, title, category, payout_diamonds, milestones')
        .eq('id', key)
        .maybeSingle(),
      loadLedgerRows(supabase, userId),
      loadActivityRows(supabase, userId),
    ]);
    const catalogRow = catalog?.data || null;
    const history = buildUserOfferHistory({ ledgerRows, activityRows, catalogRows: catalogRow ? [catalogRow] : [] });
    const item = [...history.inProgress, ...history.completed].find((row) => row.id === key) || null;
    if (!item && !catalogRow) {
      return { statusCode: 404, body: { ok: false, ticket: null, error: 'Open This Task First, Then Ask For Help With It.' } };
    }
    const firstStart = (activityRows || [])
      .filter((row) => (row.event === 'start' || row.event === 'click')
        && String(row.provider).toLowerCase() === provider && rawOfferId(provider, row.offer_id) === offerId)
      .map((row) => row.created_at)
      .sort()[0];

    if (!(await mayOpen())) return null;

    // The picture is stored under the ticket's id before the ticket is written,
    // so the message that reaches staff already says it is there.
    const id = randomUUID();
    let proof = null;
    if (picture) proof = picture.ok ? await storeProof(supabase, id, picture) : { stored: false, error: picture.error };

    // The subject ends with the task's own key, so a bracket in a title cannot be read as one.
    const title = cleanMicroTaskTitle(item?.title || catalogRow?.title).slice(0, 120);
    const words = String(note || '').trim().slice(0, HELP_NOTE_MAX);
    const { data, error } = await supabase
      .from('live_help_tickets')
      .insert({
        id,
        user_id: userId,
        subject: `${HELP_SUBJECT} ${title} [${key}]`,
        description: [
          words || 'The Player Left No Note.',
          '',
          `Task: ${title}`,
          `Partner: ${provider}`,
          `Task Reference: ${key}`,
          `Listed Reward: ${Number(item?.payoutDiamonds ?? catalogRow?.payout_diamonds ?? 0).toLocaleString('en-US')} Diamonds`,
          `Started: ${firstStart ? when(firstStart) : 'Not Started'}`,
          `Stage: ${item ? STAGE_WORDS[item.stage] || item.stage : 'Not Started'}${item?.stageNote ? ` (${item.stageNote})` : ''}`,
          `Player: ${userId}`,
          ...(proof?.stored ? [PROOF_LINE] : []),
        ].join('\n'),
        priority: 'medium',
        status: 'open',
      })
      .select('id')
      .maybeSingle();
    if ((error || !data?.id) && proof?.stored) await dropProof(supabase, id);
    if (error?.code === '23505') {
      const other = await openTicketFor(supabase, userId, key);
      return other ? alreadyOpen(supabase, other, picture) : failed;
    }
    if (error || !data?.id) {
      console.error('[offerwall/help] ticket not written', error?.message || 'no row');
      return failed;
    }
    return { statusCode: 200, body: { ok: true, ticket: ticketReference(data.id), ...(proof ? { proof } : {}) } };
  } catch (error) {
    console.error('[offerwall/help] ticket not opened', error?.message || error);
    return failed;
  }
}
