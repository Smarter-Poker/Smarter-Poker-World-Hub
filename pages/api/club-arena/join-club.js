import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * POST /api/club-arena/join-club
 * Join a club by numeric club code.
 *
 * ── Agent assignment ─────────────────────────────────────────────────────────────
 * Every Smarter.Poker player has a player_number (profiles.player_number).
 * That same number serves two independent purposes depending on context:
 *
 *   1. Platform referral  — "Dan Bekavac is inviting you to join Smarter.Poker"
 *                           Handled by /api/rewards/referral — awards 500💎
 *
 *   2. Club Arena agent   — Player enters a club code + their agent's
 *                           player_number to be auto-attached to that agent.
 *                           No diamonds. Club-scoped hierarchy only.
 *
 * Same number, completely different flows and outcomes.
 * If no agentPlayerNumber is provided, player joins unassigned and can be
 * manually attached to any agent by the club owner or admin later.
 *
 * Body:
 *   clubCode          (required) — 5-digit club code
 *   agentPlayerNumber (optional) — agent's player_number (Club Arena assignment)
 *
 * Auth: Bearer token (any authenticated user)
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
const { applyRateLimit } = require('../../../src/lib/poker-engine/RateLimiter');
import { reportApiError } from '../../../src/lib/apiErrorHandler';
const { checkIdempotency } = require('../../../src/lib/club-arena/idempotency');

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  // Idempotency guard — prevents duplicate mutations from laggy mobile networks
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    if (checkIdempotency(req, res)) return;
  }

  const supabaseAdmin = getSupabase(); // FIX: was undefined — alias to getSupabase() for settlement-lock, audit, velocity, notify
  try {
      if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' });

      const token = req.headers.authorization?.replace('Bearer ', '');
      if (!token) return res.status(401).json({ success: false, error: 'No auth token' });

      const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      const user = authData?.user;
      if (authErr || !user) return res.status(401).json({ success: false, error: 'Invalid token' });

      // agentPlayerNumber is the agent's profiles.player_number.
      // Same number as the platform referral code, but here it means:
      // "attach me to this agent in the club" — no diamonds, no reward claim.
      const { clubCode, clubId, agentPlayerNumber } = req.body;
      const resolvedCode = clubCode || clubId; // Accept either param name
      if (!resolvedCode) return res.status(400).json({ success: false, error: 'Club code required' });

      // Rate limit — prevent brute-force of club codes
      if (!applyRateLimit(req, res, 'club-arena/join-club')) return;

      const codeNum = /^[0-9]{5,6}$/.test(String(resolvedCode).trim()) ? Number(resolvedCode) : NaN;
      if (!Number.isFinite(codeNum) || codeNum <= 0) {
          return res.status(400).json({ success: false, error: 'Invalid club code' });
      }

      try {
          // Find club by 5-digit club_id
          const { data: club, error: findErr } = await getSupabase()
              .from('clubs')
              .select('id, member_count, requires_approval, is_public')
              .eq('club_id', codeNum)
              .maybeSingle();

          if (findErr || !club) {
              return res.status(404).json({ success: false, error: 'Club not found. Check the code.' });
          }

          // Round 70: Blacklist enforcement gate. Banned users cannot
          // (re-)join the club they were banned from, and cannot join any
          // club inside a union they were banned from.
          try {
              const { data: clubMeta } = await supabaseAdmin
                  .from('clubs')
                  .select('union_id')
                  .eq('id', club.id)
                  .maybeSingle();
              const banQuery = supabaseAdmin
                  .from('blacklists')
                  .select('id, reason, expires_at')
                  .eq('user_id', user.id)
                  .or('expires_at.is.null,expires_at.gt.' + new Date().toISOString());
              const orParts = [`club_id.eq.${club.id}`];
              if (clubMeta?.union_id) orParts.push(`union_id.eq.${clubMeta.union_id}`);
              const { data: bans } = await banQuery.or(orParts.join(','));
              if (bans && bans.length > 0) {
                  return res.status(403).json({
                      success: false,
                      error: 'banned',
                      reason: bans[0].reason || 'Banned from this club',
                      expires_at: bans[0].expires_at,
                  });
              }
          } catch (banErr) {
              // Belt-and-suspenders: never block legitimate joins on a
              // blacklist-check error. Log + proceed.
              console.warn('[join-club] blacklist check skipped:', banErr?.message || banErr);
          }

          // Check existing membership
          const { data: existing } = await getSupabase()
              .from('club_members')
              // 2026-08-15 CHECK 13 fix: no `id` column on club_members — the check
              // 42703'd, `existing` was always null, and the duplicate-membership
              // guard never fired.
              .select('user_id,membership_lifecycle_status')
              .eq('club_id', club.id)
              .eq('user_id', user.id)
              .maybeSingle();

          if (existing && existing.membership_lifecycle_status !== 'departed') {
              return res.status(409).json({ success: false, error: 'You are already a member of this club' });
          }

          // ── Resolve agent assignment ──────────────────────────────
          // agentPlayerNumber = agent's player_number from profiles.
          // We look them up by player_number, then verify they are an active
          // agent in THIS club before assigning. No platform referral reward
          // is triggered here — that is a separate flow entirely.
          //
          // If no agentPlayerNumber: player joins unassigned (agent_id = null).
          // Owner/admin can manually assign them to any agent later.
          //
          let resolvedAgentUserId = null;
          let resolvedAgentPlayerNumber = null;

          if (agentPlayerNumber) {
              const pn = parseInt(agentPlayerNumber);
              if (Number.isFinite(pn) && pn > 0) {
                  // Look up profile by player_number to get their user_id
                  const { data: agentProfile } = await getSupabase()
                      .from('profiles')
                      .select('id, player_number')
                      .eq('player_number', pn)
                      .maybeSingle();

                  if (agentProfile) {
                      // Verify they are an active agent in THIS club
                      const { data: agentRecord } = await getSupabase()
                          .from('agents')
                          .select('user_id, status')
                          .eq('club_id', club.id)
                          .eq('user_id', agentProfile.id)
                          .eq('status', 'active')
                          .maybeSingle();

                      if (agentRecord) {
                          resolvedAgentUserId = agentRecord.user_id;
                          resolvedAgentPlayerNumber = agentProfile.player_number;
                      }
                      // player_number exists on platform but not an agent in this club
                      // → join unassigned, silently ignore
                  }
              }
          }
          // This self-service endpoint cannot assign a raw UUID. Only an
          // existing club administrator can pick an agent on another account,
          // and existing memberships have already been handled above.

          // Membership, approval state and admin/invite delivery share one transaction.
          // Applicants stay in the club's review queue until an actual admission.
          const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
          if (!anonKey) throw new Error('Player client unavailable');
          const player = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey, {
              auth: { persistSession: false, autoRefreshToken: false },
              global: { headers: { Authorization: 'Bearer ' + token } },
          });
          const { data: admission, error: joinErr } = await player.rpc('hub_join_by_code', {
              p_code: String(codeNum), p_agent_number: resolvedAgentPlayerNumber == null ? null : String(resolvedAgentPlayerNumber),
          });
          const memberStatus = admission?.status;
          if (joinErr?.code === '23505' || memberStatus === 'existing') {
              return res.status(409).json({ success: false, error: 'You are already a member of this club' });
          }
          if (joinErr) throw joinErr;
          if (memberStatus === 'banned') return res.status(403).json({ success: false, error: 'banned' });
          if (admission?.club_id !== club.id || !['pending', 'active', 'approved', 'automatic'].includes(memberStatus)) {
              return res.status(409).json({ success: false, error: 'Club membership was not confirmed' });
          }
          if (!admission.assigned) {
              resolvedAgentUserId = null;
              resolvedAgentPlayerNumber = null;
          }
          if (memberStatus === 'pending') {
              return res.status(200).json({
                  success: true,
                  status: 'pending',
                  message: 'Your request has been submitted. The club owner will review it.',
                  club: { id: club.id, club_id: codeNum },
              });
          }


          await import('../../../src/lib/push/fastClubJoin.mjs')
              .then(({ afterJoin }) => afterJoin(getSupabase(), user.id, club.id))
              .catch(() => console.warn('[JoinPush] Dispatch deferred'));
          // Membership triggers own both agent and club counts.

          // Phase 24: Instant auto-payout for owner-authorized club invite chip offers
          // (e.g. KINGS CLUB 25 free promo chips upon joining). Skip if the player
          // holds a bound Nightly 35K Tournament Ticket (ticket35) ad offer so a
          // legacy 25-chip claim never blocks their 35-chip ticket.
          try {
            const { data: boundTicketOffer } = await getSupabase()
              .from('club_invite_promo_offers')
              .select('offer_type')
              .eq('user_id', user.id)
              .eq('offer_type', 'ticket35')
              .maybeSingle();
            if (!boundTicketOffer) {
              await getSupabase().rpc('fn_claim_club_invite_chip_offers', { p_user_id: user.id });
            }
          } catch (offerErr) {
            console.warn('[join-club] club invite chip offer claim skipped:', offerErr?.message || offerErr);
          }

          // Kings Club Ad Offer Auto-Payout (25 Chips / 35 Ticket from Midway Union promo wallet):
          // Fires immediately if the player already verified BOTH phone and email before joining.
          if (Number(codeNum) === 25450 || String(club.id) === 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4') {
            try {
              const [{ attemptKingsClubAdOfferAutoPayout }, { readDeviceIdFromRequest }] = await Promise.all([
                import('../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs'),
                import('../../../src/lib/acquisition/deviceIdCookie.mjs'),
              ]);
              const fwd = req.headers?.['x-forwarded-for'];
              const clientIp = typeof fwd === 'string' && fwd.trim()
                ? fwd.split(',')[0].trim()
                : String(req.socket?.remoteAddress || '').trim();
              await attemptKingsClubAdOfferAutoPayout(getSupabase(), {
                userId: user.id,
                email: user.email || '',
                deviceId: readDeviceIdFromRequest(req),
                clientIp,
              });
            } catch (adOfferErr) {
              console.warn('[join-club] Kings Club ad offer auto-payout skipped:', adOfferErr?.message || adOfferErr);
            }
          }

          // Mark pending host ticket queue entry as joined + log club_joined funnel milestone
          try {
            const { data: qRows } = await getSupabase()
              .from('club_invite_ticket_queue')
              .update({ club_joined: true, updated_at: new Date().toISOString() })
              .eq('user_id', user.id)
              .eq('club_id', club.id)
              .select('invite_code, auth_method, utm_source, utm_medium, utm_campaign, utm_content');
            if (Array.isArray(qRows) && qRows[0]?.invite_code) {
              const qr = qRows[0];
              await getSupabase().from('club_invite_funnel_events').insert({
                invite_code: qr.invite_code,
                step: 'club_joined',
                provider: qr.auth_method || null,
                utm_source: qr.utm_source || null,
                utm_medium: qr.utm_medium || null,
                utm_campaign: qr.utm_campaign || null,
                utm_content: qr.utm_content || null,
              });
            }
          } catch {
            /* non-blocking ticket queue & funnel update */
          }

          // Deduplicated server-side Meta CAPI KingsClubJoined conversion event
          if (Number(codeNum) === 25450 || String(club.id) === 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4') {
            try {
              const { sendMetaActivationEvent } = await import('../../../src/lib/meta/conversionsApi.mjs');
              const { readMetaCookiesFromRequest, extractClientIp, enrichCapiUserData } = await import('../../../src/lib/meta/capiServer.mjs');
              const { claimMetaConversionReceipt, markMetaConversionReceiptSent, lookupAndMatchLeadId } = await import('../../../src/lib/meta/capiReceipts.mjs');
              const metaCtx = readMetaCookiesFromRequest(req);
              const sb = getSupabase();
              const kcEventId = `kc_join_${user.id}_25450`;
              const enriched = await enrichCapiUserData(req, sb, { userId: user.id, email: user.email || '' }, {});
              let kcLeadId = metaCtx?.attr?.leadId || '';
              if (!kcLeadId && typeof lookupAndMatchLeadId === 'function') {
                try {
                  kcLeadId = await lookupAndMatchLeadId(sb, {
                    email: user.email || '',
                    phone: enriched.phone || '',
                    userId: user.id,
                  }) || '';
                } catch { /* non-blocking lead_id lookup */ }
              }
              const kcClaim = await claimMetaConversionReceipt(sb, {
                userId: user.id,
                eventName: 'KingsClubJoined',
                dedupeKey: kcEventId,
                eventId: kcEventId,
                leadId: kcLeadId || null,
              });
              if (!kcClaim.duplicate) {
                const kcRes = await sendMetaActivationEvent({
                  eventName: 'KingsClubJoined',
                  eventId: kcClaim.existingEventId || kcEventId,
                  userId: user.id,
                  email: user.email || '',
                  firstName: enriched.firstName || '',
                  lastName: enriched.lastName || '',
                  phone: enriched.phone || '',
                  city: enriched.city || '',
                  state: enriched.state || '',
                  country: enriched.country || '',
                  leadId: kcLeadId || undefined,
                  clientIp: extractClientIp(req),
                  userAgent: String(req.headers?.['user-agent'] || ''),
                  fbp: metaCtx?.fbp || '',
                  fbc: metaCtx?.fbc || '',
                  fbclid: metaCtx?.attr?.fbclid || '',
                  eventSourceUrl: 'https://smarter.poker/hub/club-arena/',
                  customData: { club_number: '25450' },
                });
                if (kcRes?.sent === true) {
                  await markMetaConversionReceiptSent(sb, {
                    userId: user.id,
                    eventName: 'KingsClubJoined',
                    dedupeKey: kcEventId,
                  });
                }
              }
            } catch { /* non-blocking CAPI signal */ }
          }

          return res.status(200).json({
              success: true,
              club,
              agentAssigned: !!resolvedAgentUserId,
              agentUserId: resolvedAgentUserId,
              agentPlayerNumber: resolvedAgentPlayerNumber,
          });
      } catch (err) {
          console.warn('[join-club]', err);
          return res.status(500).json({ success: false, error: 'Failed to join club' });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
