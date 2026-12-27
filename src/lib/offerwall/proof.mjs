/**
 * The picture a player adds to a Micro Task help ticket.
 *
 * It is kept in a private bucket under the ticket's own id. No player and no
 * public address can read it: staff open it from the ticket list through a link
 * that lasts five minutes (stable-admin, action ticket_proof). It is deleted 30
 * days after the ticket is closed, or when the ticket is gone, by the daily
 * upload cleanup.
 */
import { stripImageExif, validateBase64Image } from '../security/uploadValidation.mjs';

export const PROOF_BUCKET = 'help-ticket-proof';
export const PROOF_MAX_BYTES = 3 * 1024 * 1024;
export const PROOF_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);
export const PROOF_LINK_SECONDS = 300;
export const PROOF_KEEP_DAYS = 30;

const DAY_MS = 86_400_000;
const PAGE = 1000;
const MAX_PAGES = 10;
const ID_CHUNK = 100;
const TICKET_ID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOT_STORED = 'Your Picture Could Not Be Saved Right Now.';

/** @returns {{ ok: true, buffer: Buffer, mime: string } | { ok: false, error: string }} */
export function readProof(proof) {
  const checked = validateBase64Image(proof?.dataUrl, { allowedMimes: PROOF_TYPES, maxBytes: PROOF_MAX_BYTES });
  if (checked.ok) return { ok: true, buffer: checked.buffer, mime: checked.mime };
  return {
    ok: false,
    error: checked.code === 'FILE_TOO_LARGE' ? 'Your Picture Is Larger Than 3 MB.' : 'Your Picture Must Be A JPEG, PNG Or WebP.',
  };
}

/** Store one picture for one ticket. Never throws and never replaces a picture. */
export async function storeProof(supabase, ticketId, picture) {
  try {
    const { buffer, stripped } = await stripImageExif(picture.buffer, picture.mime);
    const { error } = await supabase.storage.from(PROOF_BUCKET)
      .upload(ticketId, buffer, { contentType: picture.mime, upsert: false, cacheControl: '0' });
    if (error) {
      const taken = String(error.statusCode || error.status || '') === '409' || /already exists|duplicate/i.test(String(error.message || ''));
      if (!taken) console.error('[offerwall/help] picture not stored', error.message);
      return { stored: false, error: taken ? 'This Ticket Already Has A Picture.' : NOT_STORED };
    }
    return {
      stored: true,
      note: `${stripped ? 'Location And Camera Details Were Removed From Your Picture. ' : 'Your Picture Was Kept As You Sent It. '}Only Our Staff Can Open It. It Is Deleted ${PROOF_KEEP_DAYS} Days After Your Ticket Is Closed.`,
    };
  } catch (error) {
    console.error('[offerwall/help] picture not stored', error?.message || error);
    return { stored: false, error: NOT_STORED };
  }
}

/** Take back a picture whose ticket was not written. The daily cleanup is the second chance. */
export async function dropProof(supabase, ticketId) {
  try {
    await supabase.storage.from(PROOF_BUCKET).remove([ticketId]);
  } catch (error) {
    console.error('[offerwall/help] picture not removed', error?.message || error);
  }
}

/** A link staff can open for five minutes, or '' when there is no picture. */
export async function proofLink(supabase, ticketId) {
  if (!TICKET_ID_RE.test(String(ticketId || ''))) return '';
  const { data, error } = await supabase.storage.from(PROOF_BUCKET).createSignedUrl(ticketId, PROOF_LINK_SECONDS);
  return error ? '' : data?.signedUrl || '';
}

/**
 * Delete each picture whose ticket has been closed for 30 days or no longer
 * exists. A read that fails deletes nothing.
 */
export async function deleteOldProofs(supabase, { now = Date.now(), dryRun = false } = {}) {
  const bucket = supabase.storage.from(PROOF_BUCKET);
  const pictures = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, error } = await bucket.list('', { limit: PAGE, offset: page * PAGE, sortBy: { column: 'created_at', order: 'asc' } });
    if (error) throw new Error(`help ticket pictures could not be listed: ${error.message}`);
    // A picture is stored moments before its ticket is written.
    pictures.push(...(data || []).filter((item) => TICKET_ID_RE.test(item.name) && now - Date.parse(item.created_at) > DAY_MS).map((item) => item.name));
    if ((data || []).length < PAGE) break;
  }
  const old = [];
  for (let i = 0; i < pictures.length; i += ID_CHUNK) {
    const chunk = pictures.slice(i, i + ID_CHUNK);
    const { data, error } = await supabase
      .from('live_help_tickets')
      .select('id, status, resolved_at, updated_at')
      // in-list: bounded by ID_CHUNK (100)
      .in('id', chunk)
      .limit(ID_CHUNK);
    if (error || !Array.isArray(data)) throw new Error(`help tickets could not be read: ${error?.message || 'no answer'}`);
    const tickets = new Map(data.map((row) => [row.id, row]));
    old.push(...chunk.filter((id) => {
      const ticket = tickets.get(id);
      if (!ticket) return true;
      if (ticket.status !== 'resolved' && ticket.status !== 'closed') return false;
      return now - Date.parse(ticket.resolved_at || ticket.updated_at) > PROOF_KEEP_DAYS * DAY_MS;
    }));
  }
  if (dryRun) return { kept: pictures.length - old.length, deleted: 0, due: old.length };
  for (let i = 0; i < old.length; i += ID_CHUNK) {
    const { error } = await bucket.remove(old.slice(i, i + ID_CHUNK));
    if (error) throw new Error(`help ticket pictures could not be deleted: ${error.message}`);
  }
  return { kept: pictures.length - old.length, deleted: old.length, due: old.length };
}
