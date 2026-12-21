/**
 * Pure Node-safe Meta CAPI database idempotency receipt helpers and Meta Lead
 * Ads CRM matching + automatic Day 1 / Day 3 Resend follow-up cancellation.
 *
 * Re-exported by `capiServer.mjs` so API routes keep one import surface while
 * unit/law tests can execute these functions directly under bare Node ESM.
 */
import { hashEmailForCrm } from './conversionsApi.mjs';
import { hashPhoneForLeadMatch } from './leadPhoneMatch.mjs';
import { resendApiKey } from '../email/resendAccount.mjs';

export async function cancelScheduledResendEmail(emailId, fetchImpl = globalThis.fetch, env = process.env) {
  const cleanId = typeof emailId === 'string' ? emailId.trim() : '';
  const apiKey = resendApiKey(env);
  if (!cleanId || !apiKey || typeof fetchImpl !== 'function') return false;
  try {
    const resp = await fetchImpl(`https://api.resend.com/emails/${encodeURIComponent(cleanId)}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
    });
    return Boolean(resp && resp.ok);
  } catch {
    return false;
  }
}

/**
 * Look up the most recent Meta Lead Ad `leadgen_id` matching this player's
 * normalized email SHA-256 (Meta Conversions API for CRM). When found, stamps
 * matched_user_id + matched_at on the intake row and cancels any scheduled
 * Day 1 / Day 3 Resend follow-up emails so converted players are never nagged.
 */
export async function lookupAndMatchLeadId(supabase, { email, phone = '', userId, fetchImpl = globalThis.fetch, env = process.env }) {
  if (!supabase || (!email && !phone)) return '';
  const emailHash = email ? hashEmailForCrm(email) : '';
  const phoneHash = phone ? hashPhoneForLeadMatch(phone) : '';
  if (!emailHash && !phoneHash) return '';
  try {
    let data = null;
    if (emailHash) {
      const res = await supabase
        .from('meta_lead_ads_intake')
        .select('leadgen_id, matched_user_id, followup_24h_email_id, followup_72h_email_id, followups_cancelled_at')
        .eq('email_sha256', emailHash)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!res.error && res.data?.leadgen_id) data = res.data;
    }
    if (!data && phoneHash) {
      const res = await supabase
        .from('meta_lead_ads_intake')
        .select('leadgen_id, matched_user_id, followup_24h_email_id, followup_72h_email_id, followups_cancelled_at')
        .eq('phone_sha256', phoneHash)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!res.error && res.data?.leadgen_id) data = res.data;
    }
    if (!data?.leadgen_id) return '';
    const nowIso = new Date().toISOString();
    let cancelledAny = false;
    if (!data.followups_cancelled_at) {
      const ids = [data.followup_24h_email_id, data.followup_72h_email_id].filter(Boolean);
      for (const id of ids) {
        const ok = await cancelScheduledResendEmail(id, fetchImpl, env);
        if (ok) cancelledAny = true;
      }
    }
    if ((userId && !data.matched_user_id) || cancelledAny) {
      const patch = {};
      if (userId && !data.matched_user_id) {
        patch.matched_user_id = userId;
        patch.matched_at = nowIso;
      }
      if (cancelledAny && !data.followups_cancelled_at) {
        patch.followups_cancelled_at = nowIso;
      }
      if (Object.keys(patch).length > 0) {
        await supabase
          .from('meta_lead_ads_intake')
          .update(patch)
          .eq('leadgen_id', data.leadgen_id)
          .select('leadgen_id');
      }
      if (userId && typeof supabase.rpc === 'function') {
        try {
          await supabase.rpc('fn_sync_lead_contact_match', {
            p_leadgen_id: data.leadgen_id,
            p_user_id: userId,
          });
        } catch {
          /* non-blocking mirror to smarter_private.lead_contacts */
        }
      }
    }
    return data.leadgen_id;
  } catch {
    return '';
  }
}

/**
 * Atomically claim a `(user_id, event_name, dedupe_key)` conversion receipt
 * in `public.meta_conversion_receipts` so bots, retries, or multi-device
 * replays can never double-count conversions in Meta Dataset 1146750628163022.
 */
export async function claimMetaConversionReceipt(
  supabase,
  { userId, eventName, dedupeKey = 'once', eventId, leadId = null }
) {
  if (!supabase || !userId || !eventName || !eventId) {
    return { claimed: true, duplicate: false, skippedDb: true };
  }
  const cleanKey = String(dedupeKey || 'once').trim().slice(0, 120) || 'once';
  try {
    const { error } = await supabase
      .from('meta_conversion_receipts')
      .insert({
        user_id: userId,
        event_name: eventName,
        dedupe_key: cleanKey,
        event_id: String(eventId).slice(0, 80),
        meta_sent: false,
        lead_id: leadId || null,
      });
    if (error) {
      const code = String(error.code || '');
      const msg = String(error.message || '').toLowerCase();
      if (code === '23505' || msg.includes('duplicate key') || msg.includes('unique constraint')) {
        // Only treat the receipt as an immutable duplicate if Meta already
        // confirmed delivery (`meta_sent = true`). An unsent row from a
        // transient 5xx or temporarily unset token remains safely retryable.
        try {
          const { data: existing } = await supabase
            .from('meta_conversion_receipts')
            .select('meta_sent, event_id')
            .eq('user_id', userId)
            .eq('event_name', eventName)
            .eq('dedupe_key', cleanKey)
            .maybeSingle();
          if (existing && existing.meta_sent === false) {
            return { claimed: true, duplicate: false, retryUnsent: true, existingEventId: existing.event_id || eventId };
          }
        } catch {
          /* fall through to duplicate */
        }
        return { claimed: false, duplicate: true };
      }
      return { claimed: true, duplicate: false, dbError: error.message };
    }
    return { claimed: true, duplicate: false };
  } catch {
    return { claimed: true, duplicate: false, skippedDb: true };
  }
}

export async function markMetaConversionReceiptSent(
  supabase,
  { userId, eventName, dedupeKey = 'once' }
) {
  if (!supabase || !userId || !eventName) return;
  const cleanKey = String(dedupeKey || 'once').trim().slice(0, 120) || 'once';
  try {
    await supabase
      .from('meta_conversion_receipts')
      .update({ meta_sent: true })
      .eq('user_id', userId)
      .eq('event_name', eventName)
      .eq('dedupe_key', cleanKey)
      .select('event_id');
  } catch {
    /* non-fatal audit flag */
  }
}
