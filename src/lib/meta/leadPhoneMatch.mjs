/**
 * Route B Phone Number Match Prefill (Dan Dec 19, 2026 Addendum).
 *
 * Strictly zero raw PII in Postgres:
 *   - Phones are normalized to canonical digits and hashed with SHA-256 (`phone_sha256`).
 *   - Lead details (`firstName`, `lastName`, `email`, `phone`) are stored only as
 *     AES-256-GCM ciphertext (`encrypted_prefill`) produced by `sealPrefillToken`.
 *   - On `/auth/signup`, a lead entering the phone number they used on Facebook
 *     matches `phone_sha256`, decrypts their own sealed prefill payload server-side,
 *     and populates the signup form cleanly without exposing any non-matching records.
 */
import { createHash } from 'node:crypto';
import { inferKingsClubAdOfferFromCampaign } from '../acquisition/kingsClubAdOffers.mjs';

// One network address may ask for a lead's details this many times an hour,
// counted across every server instance (2026-12-20). A person signing up needs
// one lookup, or a few after a mistyped number; a matched lookup hands a
// signed-out caller a name and an email, so the allowance is small. It is 20
// and not lower because phones on one mobile carrier or one card room's Wi-Fi
// share an address, and a refused real lead loses the automatic ad-offer
// binding. The route counts BEFORE it looks anything up and refuses when it
// cannot count.
export const LEAD_PHONE_LOOKUPS_PER_WINDOW = 20;
export const LEAD_PHONE_LOOKUP_WINDOW_SECONDS = 3600;

export function normalizeLeadPhoneDigits(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1);
  return digits.length >= 7 && digits.length <= 15 ? digits : '';
}

export function hashPhoneForLeadMatch(raw) {
  const digits = normalizeLeadPhoneDigits(raw);
  if (!digits || digits.length < 7) return '';
  return createHash('sha256').update(`sp_lead_phone_v1:${digits}`).digest('hex');
}

export async function lookupLeadPrefillByPhone(
  supabase,
  { phone, openTokenFn, maxAgeDays = 30 } = {},
) {
  const phoneHash = hashPhoneForLeadMatch(phone);
  if (!supabase || !phoneHash || typeof openTokenFn !== 'function') {
    return { matched: false };
  }
  const cutoffIso = new Date(Date.now() - Math.max(1, maxAgeDays) * 24 * 60 * 60 * 1000).toISOString();
  try {
    const { data, error } = await supabase
      .from('meta_lead_ads_intake')
      .select('leadgen_id, first_name, encrypted_prefill, offer_type, ad_name, ad_id, form_id, created_at')
      .eq('phone_sha256', phoneHash)
      .gte('created_at', cutoffIso)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data?.leadgen_id) return { matched: false };

    let decrypted = null;
    if (typeof data.encrypted_prefill === 'string' && data.encrypted_prefill.trim()) {
      try {
        decrypted = openTokenFn(data.encrypted_prefill.trim());
      } catch {
        decrypted = null;
      }
    }

    const firstName = (decrypted?.firstName || data.first_name || '').trim();
    const lastName = (decrypted?.lastName || '').trim();
    const email = (decrypted?.email || '').trim();
    const cleanPhone = normalizeLeadPhoneDigits(decrypted?.phone || phone);

    if (!firstName && !email) {
      return { matched: false };
    }

    let offerType = inferKingsClubAdOfferFromCampaign({
      offer: decrypted?.offer || data.offer_type,
      adName: data.ad_name,
    });
    if (!offerType && (data.ad_id || data.form_id || decrypted?.adId || decrypted?.formId)) {
      try {
        const keys = [data.ad_id, data.form_id, decrypted?.adId, decrypted?.formId].filter(Boolean);
        const { data: mapped } = await supabase
          .from('club_invite_ad_offer_map')
          .select('offer_type')
          .in('ad_or_campaign_id', keys.slice(0, 4))
          .limit(1);
        if (Array.isArray(mapped) && mapped[0]?.offer_type) {
          offerType = inferKingsClubAdOfferFromCampaign({ offer: mapped[0].offer_type }) || null;
        }
      } catch { /* non-blocking ad_offer_map fallback */ }
    }
    if (!offerType) {
      offerType = 'chips25';
    }

    return {
      matched: true,
      leadgenId: data.leadgen_id,
      firstName,
      lastName,
      email,
      phone: cleanPhone,
      ...(offerType ? { offerType } : {}),
      ...(data.ad_id || decrypted?.adId ? { adId: data.ad_id || decrypted?.adId } : {}),
      ...(data.form_id || decrypted?.formId ? { formId: data.form_id || decrypted?.formId } : {}),
    };
  } catch {
    return { matched: false };
  }
}
