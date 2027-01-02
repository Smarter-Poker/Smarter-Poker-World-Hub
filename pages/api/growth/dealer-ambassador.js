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
  generateCreatorCode,
  generateDealerCode,
  normalizePhoneE164,
  normalizeTableCode,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

const CARD_COLUMNS =
  'id, dealer_code, user_id, display_name, home_city, home_state, referred_hosts_count, referred_players_count, referred_clubs_count, created_at';
const PARTNER_CODE_RE = /^(?:DEALER|CREATOR)-[A-Z0-9]{4,16}$/i;
const CREATOR_CODE_RE = /^CREATOR-[A-Z0-9]{4,16}$/i;
const SOURCE_REF_CODE_RE = /^lf_[a-z0-9_-]{4,40}$/i;

function formatAmbassadorCardResponse(card, fallbackKind = 'dealer') {
  if (!card) {
    const isCreator = fallbackKind === 'creator';
    return {
      ok: true,
      kind: isCreator ? 'creator' : 'dealer',
      card: null,
      creatorCode: null,
      sharePath: null,
      barLeagueSharePath: null,
      creatorSharePath: null,
    };
  }
  const isCreator = CREATOR_CODE_RE.test(card.dealer_code || '') || fallbackKind === 'creator';
  const paramName = isCreator ? 'creator' : 'dealer';
  const encoded = encodeURIComponent(card.dealer_code);
  return {
    ok: true,
    kind: isCreator ? 'creator' : 'dealer',
    card: isCreator ? { ...card, creator_code: card.dealer_code } : card,
    creatorCode: isCreator ? card.dealer_code : null,
    sharePath: `/start/hub?${paramName}=${encoded}`,
    barLeagueSharePath: `/start/bar-league?${paramName}=${encoded}`,
    creatorSharePath: isCreator ? `/start/creator?creator=${encoded}` : null,
  };
}

function cleanStr(val, max = 120) {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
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
      const requestedKind = req.query?.kind === 'creator' ? 'creator' : 'dealer';
      const { data: card, error: cardErr } = await adm
        .from('growth_dealer_ambassadors')
        .select(CARD_COLUMNS)
        .eq('user_id', user.id)
        .maybeSingle();

      if (cardErr) {
        return res.status(500).json({ error: 'Could Not Read Ambassador Card.' });
      }
      return res.status(200).json(formatAmbassadorCardResponse(card, requestedKind));
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = String(body.action || '').trim();
    const requestedKind = body.kind === 'creator' ? 'creator' : 'dealer';

    if (action === 'mint_card') {
      const { data: existing, error: exErr } = await adm
        .from('growth_dealer_ambassadors')
        .select(CARD_COLUMNS)
        .eq('user_id', user.id)
        .maybeSingle();

      if (exErr) {
        return res.status(500).json({ error: 'Could Not Check Existing Ambassador Card.' });
      }

      const nextName = cleanStr(body.displayName || body.channelHandle, 80);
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
            return res.status(500).json({ error: 'Could Not Update Ambassador Card.' });
          }
          return res.status(200).json(formatAmbassadorCardResponse(updated, requestedKind));
        }
        return res.status(200).json(formatAmbassadorCardResponse(existing, requestedKind));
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
      if (!resolvedName) {
        resolvedName =
          requestedKind === 'creator' ? 'Smarter.Poker Creator Partner' : 'Certified Poker Dealer';
      }

      let minted = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const candidateCode =
          requestedKind === 'creator' ? generateCreatorCode() : generateDealerCode();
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
        return res.status(500).json({ error: 'Could Not Mint Ambassador Card.' });
      }

      return res.status(200).json(formatAmbassadorCardResponse(minted, requestedKind));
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

      const rawPartner = String(body.creatorCode || body.dealerCode || '').trim().toUpperCase();
      const partnerCode = PARTNER_CODE_RE.test(rawPartner) ? rawPartner : null;
      const tableCode = normalizeTableCode(body.tableCode || body.table || '');
      const rawSourceRef = String(body.sourceRefCode || body.refCode || '').trim();
      const sourceRefCode = SOURCE_REF_CODE_RE.test(rawSourceRef) ? rawSourceRef : null;
      const rawPlayerName = body.playerName ?? body.player;
      const playerName =
        typeof rawPlayerName === 'string' && rawPlayerName.trim()
          ? rawPlayerName.trim().replace(/\s+/g, ' ').slice(0, 80)
          : null;

      let linkRes = null;
      let linkErr = null;

      if (tableCode || sourceRefCode || playerName) {
        const extCall = await adm.rpc('fn_growth_link_table_or_social_conversion', {
          p_user_id: user.id,
          p_email: authEmail,
          p_phone_e164: authPhone,
          p_dealer_code: partnerCode,
          p_table_code: tableCode,
          p_source_ref_code: sourceRefCode,
          // A name in a link proves nothing, so no standing is taken over by it (2027-01-02).
          p_player_name: null,
        });
        linkRes = extCall?.data || null;
        linkErr = extCall?.error || null;

        const isMissingExtRpc =
          (linkErr &&
            (String(linkErr.code || '') === 'PGRST202' ||
              /not[\s_-]*found|could not find the function/i.test(String(linkErr.message || '')))) ||
          (!linkErr && !linkRes);

        if (isMissingExtRpc) {
          const fallbackCall = await adm.rpc('fn_growth_link_user_conversion', {
            p_user_id: user.id,
            p_email: authEmail,
            p_phone_e164: authPhone,
            p_dealer_code: partnerCode,
          });
          linkRes = fallbackCall?.data || null;
          linkErr = fallbackCall?.error || null;
        }
      } else {
        const stdCall = await adm.rpc('fn_growth_link_user_conversion', {
          p_user_id: user.id,
          p_email: authEmail,
          p_phone_e164: authPhone,
          p_dealer_code: partnerCode,
        });
        linkRes = stdCall?.data || null;
        linkErr = stdCall?.error || null;
      }

      if (linkErr || !linkRes) {
        return res.status(500).json({ error: 'Could Not Link Lead Conversion.' });
      }

      return res.status(200).json({
        ok: true,
        matchedLeads: Number(linkRes.matched_leads || 0),
        matchedSocial: Number(linkRes.matched_social || 0),
        claimedStandings: Number(linkRes.claimed_standings || 0),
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
