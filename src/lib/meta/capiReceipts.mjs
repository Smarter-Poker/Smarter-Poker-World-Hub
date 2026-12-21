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
export async function lookupAndMatchLeadId(supabase, { email, phone = '', leadId = '', userId, fetchImpl = globalThis.fetch, env = process.env }) {
  const cleanLeadId = typeof leadId === 'string' && /^[0-9]{5,32}$/.test(leadId.trim()) ? leadId.trim() : '';
  if (!supabase || (!email && !phone && !cleanLeadId)) return cleanLeadId || '';
  const emailHash = email ? hashEmailForCrm(email) : '';
  const phoneHash = phone ? hashPhoneForLeadMatch(phone) : '';
  if (!emailHash && !phoneHash && !cleanLeadId) return '';
  const cols = 'leadgen_id, matched_user_id, followup_24h_email_id, followup_72h_email_id, followups_cancelled_at';
  const fetchMany = async (builder) => {
    try {
      const res = typeof builder?.then === 'function'
        ? await builder
        : (typeof builder?.maybeSingle === 'function' ? await builder.maybeSingle() : await builder);
      if (res?.error || !res?.data) return [];
      return Array.isArray(res.data) ? res.data : [res.data];
    } catch {
      return [];
    }
  };
  try {
    const matchedMap = new Map();
    const addRows = (rows) => {
      for (const r of rows) {
        if (r?.leadgen_id && !matchedMap.has(r.leadgen_id)) {
          matchedMap.set(r.leadgen_id, r);
        }
      }
    };
    if (cleanLeadId) {
      addRows(await fetchMany(
        supabase.from('meta_lead_ads_intake').select(cols).eq('leadgen_id', cleanLeadId).limit(1)
      ));
    }
    if (emailHash) {
      addRows(await fetchMany(
        supabase.from('meta_lead_ads_intake').select(cols).eq('email_sha256', emailHash).order('created_at', { ascending: false }).limit(10)
      ));
    }
    if (phoneHash) {
      addRows(await fetchMany(
        supabase.from('meta_lead_ads_intake').select(cols).eq('phone_sha256', phoneHash).order('created_at', { ascending: false }).limit(10)
      ));
    }
    const rows = Array.from(matchedMap.values());
    if (rows.length === 0) return cleanLeadId || '';

    const nowIso = new Date().toISOString();
    for (const row of rows) {
      let allCancelled = false;
      if (!row.followups_cancelled_at) {
        const ids = [row.followup_24h_email_id, row.followup_72h_email_id].filter(Boolean);
        if (ids.length > 0) {
          let okCount = 0;
          for (const id of ids) {
            const ok = await cancelScheduledResendEmail(id, fetchImpl, env);
            if (ok) okCount += 1;
          }
          // Only stamp followups_cancelled_at when EVERY scheduled email for this row
          // was actually cancelled so partial failures remain retryable.
          allCancelled = okCount === ids.length;
        }
      }
      const patch = {};
      if (userId && !row.matched_user_id) {
        patch.matched_user_id = userId;
        patch.matched_at = nowIso;
      }
      if (allCancelled && !row.followups_cancelled_at) {
        patch.followups_cancelled_at = nowIso;
      }
      if (Object.keys(patch).length > 0) {
        await supabase
          .from('meta_lead_ads_intake')
          .update(patch)
          .eq('leadgen_id', row.leadgen_id)
          .select('leadgen_id');
      }
      if (userId && typeof supabase.rpc === 'function') {
        try {
          await supabase.rpc('fn_sync_lead_contact_match', {
            p_leadgen_id: row.leadgen_id,
            p_user_id: userId,
          });
        } catch {
          /* non-blocking mirror to smarter_private.lead_contacts */
        }
      }
    }
    return rows[0].leadgen_id;
  } catch {
    return cleanLeadId || '';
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
