/**
 * GET & POST /api/growth/dealer-ambassador
 * ============================================================================
 * Freelance Dealer & Traveling Tournament Director Ambassador Card API
 *
 * - GET (authenticated): returns the signed-in caller's own
 *   `growth_dealer_ambassadors` card (`DEALER-XXXXXX`) and referral stats.
 * - POST `action: 'mint_card'` (authenticated): idempotently mints or updates
 *   the caller's `DEALER-XXXXXX` card.
 * - POST `action: 'link_conversion'` (authenticated): links any prior tool or
 *   QR table-scan captures matching the newly signed-in user's verified email
 *   or E.164 phone and credits the referring dealer ambassador via
 *   `fn_growth_link_user_conversion`.
 */

import { createClient } from '../../../src/lib/supabaseServerClient.js';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey.js';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  generateDealerCode,
  normalizePhoneE164,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

const CARD_COLUMNS =
  'id, dealer_code, user_id, display_name, home_city, home_state, referred_hosts_count, referred_players_count, referred_clubs_count, created_at';
const DEALER_CODE_RE = /^DEALER-[A-Z0-9]{4,12}$/i;

function cleanStr(val, max = 120) {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'GET, POST');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

  let adm;
  try {
    adm = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      requireServiceRoleKey('growth/dealer-ambassador')
    );
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  try {
    const { user, error: authError, status } = await getServerUserWithFallback(req, adm);
    if (status === 503) {
      return res.status(503).json({ error: 'Your Session Could Not Be Checked. Please Try Again.' });
    }
    if (authError || !user?.id) {
      return res.status(401).json({ error: 'Please Sign In' });
    }

    if (req.method === 'GET') {
      const { data: card, error: cardErr } = await adm
        .from('growth_dealer_ambassadors')
        .select(CARD_COLUMNS)
        .eq('user_id', user.id)
        .maybeSingle();

      if (cardErr) {
        return res.status(500).json({ error: 'Could Not Read Dealer Ambassador Card.' });
      }
      return res.status(200).json({
        ok: true,
        card: card || null,
        sharePath: card ? `/start/hub?dealer=${encodeURIComponent(card.dealer_code)}` : null,
        barLeagueSharePath: card ? `/start/bar-league?dealer=${encodeURIComponent(card.dealer_code)}` : null,
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = String(body.action || '').trim();

    if (action === 'mint_card') {
      const { data: existing, error: exErr } = await adm
        .from('growth_dealer_ambassadors')
        .select(CARD_COLUMNS)
        .eq('user_id', user.id)
        .maybeSingle();

      if (exErr) {
        return res.status(500).json({ error: 'Could Not Check Existing Dealer Card.' });
      }

      const nextName = cleanStr(body.displayName, 80);
      const nextCity = cleanStr(body.homeCity, 80);
      const nextState = cleanStr(body.homeState, 32);

      if (existing?.id) {
        if (nextName || nextCity !== null || nextState !== null) {
          const patch = { updated_at: new Date().toISOString() };
          if (nextName) patch.display_name = nextName;
          if (body.homeCity !== undefined) patch.home_city = nextCity;
          if (body.homeState !== undefined) patch.home_state = nextState;
          const { data: updated, error: updErr } = await adm
            .from('growth_dealer_ambassadors')
            .update(patch)
            .eq('id', existing.id)
            .select(CARD_COLUMNS)
            .maybeSingle();
          if (updErr || !updated) {
            return res.status(500).json({ error: 'Could Not Update Dealer Ambassador Card.' });
          }
          return res.status(200).json({
            ok: true,
            card: updated,
            sharePath: `/start/hub?dealer=${encodeURIComponent(updated.dealer_code)}`,
            barLeagueSharePath: `/start/bar-league?dealer=${encodeURIComponent(updated.dealer_code)}`,
          });
        }
        return res.status(200).json({
          ok: true,
          card: existing,
          sharePath: `/start/hub?dealer=${encodeURIComponent(existing.dealer_code)}`,
          barLeagueSharePath: `/start/bar-league?dealer=${encodeURIComponent(existing.dealer_code)}`,
        });
      }

      let resolvedName = nextName;
      if (!resolvedName) {
        const { data: pubProf, error: profErr } = await adm
          .from('profiles')
          .select('display_name, username')
          .eq('id', user.id)
          .maybeSingle();
        if (!profErr && pubProf) {
          resolvedName = cleanStr(pubProf.display_name || pubProf.username, 80);
        }
      }
      if (!resolvedName) resolvedName = 'Certified Poker Dealer';

      let minted = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const candidateCode = generateDealerCode();
        const { data: inserted, error: insErr } = await adm
          .from('growth_dealer_ambassadors')
          .insert({
            dealer_code: candidateCode,
            user_id: user.id,
            display_name: resolvedName,
            home_city: nextCity,
            home_state: nextState,
          })
          .select(CARD_COLUMNS)
          .maybeSingle();
        if (!insErr && inserted) {
          minted = inserted;
          break;
        }
      }

      if (!minted) {
        return res.status(500).json({ error: 'Could Not Mint Dealer Ambassador Card.' });
      }

      return res.status(200).json({
        ok: true,
        card: minted,
        sharePath: `/start/hub?dealer=${encodeURIComponent(minted.dealer_code)}`,
        barLeagueSharePath: `/start/bar-league?dealer=${encodeURIComponent(minted.dealer_code)}`,
      });
    }

    if (action === 'link_conversion') {
      let authEmail = typeof user.email === 'string' && user.email.trim() ? user.email.trim().toLowerCase() : null;
      let authPhone = typeof user.phone === 'string' && user.phone.trim() ? normalizePhoneE164(user.phone) : null;

      if ((!authEmail || !authPhone) && typeof adm?.auth?.admin?.getUserById === 'function') {
        try {
          const { data: authRecord, error: aErr } = await adm.auth.admin.getUserById(user.id);
          if (!aErr && authRecord?.user) {
            if (!authEmail && typeof authRecord.user.email === 'string' && authRecord.user.email.trim()) {
              authEmail = authRecord.user.email.trim().toLowerCase();
            }
            if (!authPhone && typeof authRecord.user.phone === 'string' && authRecord.user.phone.trim()) {
              authPhone = normalizePhoneE164(authRecord.user.phone);
            }
          }
        } catch {
          /* best-effort auth hydration */
        }
      }

      const rawDealer = String(body.dealerCode || '').trim().toUpperCase();
      const dealerCode = DEALER_CODE_RE.test(rawDealer) ? rawDealer : null;

      const { data: linkRes, error: linkErr } = await adm.rpc('fn_growth_link_user_conversion', {
        p_user_id: user.id,
        p_email: authEmail,
        p_phone_e164: authPhone,
        p_dealer_code: dealerCode,
      });

      if (linkErr || !linkRes) {
        return res.status(500).json({ error: 'Could Not Link Lead Conversion.' });
      }

      return res.status(200).json({
        ok: true,
        matchedLeads: Number(linkRes.matched_leads || 0),
        matchedSocial: Number(linkRes.matched_social || 0),
      });
    }

    return res.status(400).json({ error: 'Unsupported Dealer Ambassador Action.' });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
