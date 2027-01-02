import crypto from 'node:crypto';
import { exactEmailPattern } from '../../../src/lib/security/exactEmailPattern.mjs';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * 🛡️ BULLETPROOF PROFILE CREATION API
 * ═══════════════════════════════════════════════════════════════════════
 * POST /api/auth/ensure-profile
 * 
 * This API guarantees that every authenticated user has a profile.
 * Called on every session check/app load to catch orphaned users.
 * 
 * NEVER LET A USER BE ORPHANED AGAIN.
 * ═══════════════════════════════════════════════════════════════════════
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
// 🛡️ ANTI-ABUSE: disposable-domain detection gates the Welcome Package.
// antiAbuse.js was written for exactly this and had no caller until now.
import { isDisposableEmail, normalizeEmail, hashEmail } from '../../../src/lib/antiAbuse';
import {
    DEFAULT_POKER_AVATAR_PERSISTED,
    resolveBirthAvatarUrl,
} from '../../../src/lib/resolveAvatarDisplay';
import {
    isExpiringMetaAvatarUrl,
    mirrorOAuthAvatar,
} from '../../../src/lib/auth/mirrorOAuthAvatar.mjs';
import {
    generateTableCode,
    normalizePhoneE164,
    normalizeTableCode,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

const DEALER_REFERRAL_RE = /^(?:DEALER|CREATOR)-[A-Z0-9]{4,16}$/i;
const PARTNER_REFERRAL_CODE_RE = DEALER_REFERRAL_RE;
const SOURCE_REF_CODE_RE = /^lf_[a-z0-9_-]{4,40}$/i;
const OUTREACH_TRACKING_TOKEN_RE = /^ao_[a-f0-9]{16,64}$/i;

function extractDealerReferralCode(body, authUser) {
    const candidates = [
        body?.dealerReferralCode,
        body?.creatorReferralCode,
        body?.dealer_referral_code,
        body?.creator_referral_code,
        body?.creatorCode,
        body?.creator_code,
        body?.dealerCode,
        body?.dealer_code,
        body?.metadata?.dealer_referral_code,
        body?.metadata?.creator_referral_code,
        body?.metadata?.creator_code,
        body?.metadata?.dealer_code,
        body?.metadata?.referral_code,
        authUser?.user_metadata?.dealer_referral_code,
        authUser?.user_metadata?.creator_referral_code,
        authUser?.user_metadata?.creator_code,
        authUser?.user_metadata?.dealer_code,
        authUser?.user_metadata?.referral_code,
    ];
    for (const candidate of candidates) {
        const raw = String(candidate || '').trim().toUpperCase();
        if (DEALER_REFERRAL_RE.test(raw)) return raw;
    }
    return null;
}

function extractGrowthConversionParams(body, authUser, reqCookieHeader = '') {
    const tableCandidates = [
        body?.tableCode,
        body?.table,
        body?.table_code,
        body?.metadata?.tableCode,
        body?.metadata?.table_code,
        authUser?.user_metadata?.table_code,
        authUser?.user_metadata?.tableCode,
    ];
    let tableCode = null;
    for (const c of tableCandidates) {
        const norm = normalizeTableCode(c);
        if (norm) {
            tableCode = norm;
            break;
        }
    }

    const refCandidates = [
        body?.sourceRefCode,
        body?.refCode,
        body?.source_ref_code,
        body?.metadata?.sourceRefCode,
        body?.metadata?.source_ref_code,
        authUser?.user_metadata?.source_ref_code,
        authUser?.user_metadata?.sourceRefCode,
        authUser?.user_metadata?.ref_code,
    ];
    let sourceRefCode = null;
    for (const c of refCandidates) {
        const raw = String(c || '').trim();
        if (SOURCE_REF_CODE_RE.test(raw)) {
            sourceRefCode = raw;
            break;
        }
    }

    const nameCandidates = [
        body?.playerName,
        body?.player,
        body?.player_name,
        body?.metadata?.playerName,
        body?.metadata?.player_name,
        authUser?.user_metadata?.player_name,
        authUser?.user_metadata?.playerName,
    ];
    let playerName = null;
    for (const c of nameCandidates) {
        if (typeof c === 'string' && c.trim()) {
            playerName = c.trim().replace(/\s+/g, ' ').slice(0, 80);
            break;
        }
    }

    let cookieOutreachTok = null;
    if (typeof reqCookieHeader === 'string' && reqCookieHeader.includes('sp_jaqk_outreach=')) {
        const m = /(?:^|;\s*)sp_jaqk_outreach=([^;]+)/.exec(reqCookieHeader);
        if (m?.[1]) {
            try {
                cookieOutreachTok = decodeURIComponent(m[1]).trim();
            } catch {
                cookieOutreachTok = m[1].trim();
            }
        }
    }
    const outreachCandidates = [
        body?.outreachToken,
        body?.outreach_token,
        body?.trackingToken,
        body?.metadata?.outreachToken,
        body?.metadata?.outreach_token,
        authUser?.user_metadata?.outreachToken,
        authUser?.user_metadata?.outreach_token,
        cookieOutreachTok,
    ];
    let outreachToken = null;
    for (const c of outreachCandidates) {
        const raw = String(c || '').trim();
        if (OUTREACH_TRACKING_TOKEN_RE.test(raw)) {
            outreachToken = raw;
            break;
        }
    }

    const warmupCandidates = [
        body?.warmupOrigin,
        body?.warmup_origin,
        body?.metadata?.warmupOrigin,
        body?.metadata?.warmup_origin,
        authUser?.user_metadata?.warmupOrigin,
        authUser?.user_metadata?.warmup_origin,
    ];
    let warmupOrigin = null;
    for (const c of warmupCandidates) {
        if (typeof c === 'string' && c.trim()) {
            const cleaned = c.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 120);
            if (cleaned) {
                warmupOrigin = cleaned;
                break;
            }
        } else if (c === true || c === 1) {
            warmupOrigin = 'club_arena_warmup';
            break;
        }
    }

    return { tableCode, sourceRefCode, playerName, outreachToken, warmupOrigin };
}

async function applyPhase14OutreachAndWarmupConversion(
    supabase,
    { userId, cleanEmail, cleanPhone, outreachToken = null, warmupOrigin = null }
) {
    if (!supabase || typeof supabase.from !== 'function' || !userId) {
        return { extraMatchedLeads: 0 };
    }
    const validOutreach =
        typeof outreachToken === 'string' && OUTREACH_TRACKING_TOKEN_RE.test(outreachToken.trim())
            ? outreachToken.trim()
            : null;
    const cleanWarmup =
        typeof warmupOrigin === 'string' && warmupOrigin.trim()
            ? warmupOrigin.trim().slice(0, 120)
            : null;

    if (!validOutreach && !cleanWarmup && !cleanEmail) {
        return { extraMatchedLeads: 0 };
    }

    const nowIso = new Date().toISOString();
    let extraMatchedLeads = 0;

    try {
        if (validOutreach) {
            const { data: qRows } = await supabase
                .from('growth_auto_outreach_queue')
                .select('id, captured_lead_id, social_lead_id, outreach_status')
                .eq('tracking_token', validOutreach)
                .limit(1);
            const qRow = Array.isArray(qRows) ? qRows[0] || null : qRows || null;
            if (qRow?.id) {
                await Promise.resolve(
                    supabase
                        .from('growth_auto_outreach_queue')
                        .update({
                            outreach_status: 'converted',
                            next_touch_after: null,
                            updated_at: nowIso,
                        })
                        .eq('id', qRow.id)
                        .select('id')
                ).catch(() => null);

                if (qRow.social_lead_id) {
                    await Promise.resolve(
                        supabase
                            .from('growth_social_leads')
                            .update({
                                status: 'converted',
                                converted_at: nowIso,
                                updated_at: nowIso,
                            })
                            .eq('id', qRow.social_lead_id)
                            .select('id')
                    ).catch(() => null);
                }

                if (qRow.captured_lead_id) {
                    const { data: capRows } = await supabase
                        .from('growth_captured_leads')
                        .select('id, converted_user_id, converted_at, triage_status, tool_config')
                        .eq('id', qRow.captured_lead_id)
                        .limit(1);
                    const capRow = Array.isArray(capRows) ? capRows[0] || null : capRows || null;
                    if (capRow?.id) {
                        const prevTc =
                            capRow.tool_config &&
                            typeof capRow.tool_config === 'object' &&
                            !Array.isArray(capRow.tool_config)
                                ? capRow.tool_config
                                : {};
                        const nextTc = {
                            ...prevTc,
                            triageStatus: 'converted',
                            convertedOutreachToken: validOutreach,
                            ...(cleanWarmup && !prevTc.warmupOrigin
                                ? { warmupOrigin: cleanWarmup }
                                : {}),
                        };
                        await Promise.resolve(
                            supabase
                                .from('growth_captured_leads')
                                .update({
                                    converted_user_id: capRow.converted_user_id || userId,
                                    converted_at: capRow.converted_at || nowIso,
                                    triage_status: 'converted',
                                    tool_config: nextTc,
                                    updated_at: nowIso,
                                })
                                .eq('id', capRow.id)
                                .select('id')
                        ).catch(() => null);
                        extraMatchedLeads += 1;
                    }
                }
            }
        }

        if (cleanWarmup || cleanEmail) {
            let matchedOnlineOrLeadRows = [];
            if (cleanEmail) {
                const { data: emailLeads } = await supabase
                    .from('growth_captured_leads')
                    .select('id, vertical, converted_user_id, converted_at, triage_status, tool_config')
                    .eq('email', cleanEmail)
                    .limit(10);
                if (Array.isArray(emailLeads)) {
                    matchedOnlineOrLeadRows = cleanWarmup
                        ? emailLeads
                        : emailLeads.filter((r) => r?.vertical === 'online_players');
                }
            }

            let updatedOnlineRow = false;
            for (const row of matchedOnlineOrLeadRows) {
                if (!row?.id) continue;
                if (row.vertical === 'online_players') updatedOnlineRow = true;
                const prevTc =
                    row.tool_config && typeof row.tool_config === 'object' && !Array.isArray(row.tool_config)
                        ? row.tool_config
                        : {};
                const resolvedWarmup =
                    cleanWarmup ||
                    prevTc.warmupOrigin ||
                    (row.vertical === 'online_players' ? 'online_players_funnel' : null);
                const nextTc = {
                    ...prevTc,
                    triageStatus: 'converted',
                    ...(resolvedWarmup ? { warmupOrigin: resolvedWarmup } : {}),
                };
                const needsWrite =
                    row.converted_user_id !== userId ||
                    row.triage_status !== 'converted' ||
                    (resolvedWarmup && prevTc.warmupOrigin !== resolvedWarmup);
                if (needsWrite) {
                    await Promise.resolve(
                        supabase
                            .from('growth_captured_leads')
                            .update({
                                converted_user_id: row.converted_user_id || userId,
                                converted_at: row.converted_at || nowIso,
                                triage_status: 'converted',
                                tool_config: nextTc,
                                updated_at: nowIso,
                            })
                            .eq('id', row.id)
                            .select('id')
                    ).catch(() => null);
                    extraMatchedLeads += 1;
                }
            }

            if (cleanWarmup && !updatedOnlineRow && (cleanEmail || cleanPhone)) {
                const contactKey = cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`;
                const tokenHash = crypto
                    .createHash('sha256')
                    .update(`warmup:${userId}:${contactKey}`, 'utf8')
                    .digest('hex');
                await Promise.resolve(
                    supabase
                        .from('growth_captured_leads')
                        .upsert(
                            {
                                capture_token_hash: tokenHash,
                                table_code: generateTableCode('online_players'),
                                vertical: 'online_players',
                                role_type: 'online_player',
                                email: cleanEmail,
                                phone_e164: cleanPhone,
                                contact_key: contactKey,
                                converted_user_id: userId,
                                converted_at: nowIso,
                                triage_status: 'converted',
                                step_completed: 2,
                                online_opt_in: true,
                                utm_source: cleanWarmup.slice(0, 80),
                                tool_config: {
                                    warmupOrigin: cleanWarmup,
                                    triageStatus: 'converted',
                                },
                                updated_at: nowIso,
                            },
                            { onConflict: 'vertical,contact_key' }
                        )
                        .select('id')
                ).catch(() => null);
                extraMatchedLeads += 1;
            }
        }
    } catch {
        /* non-fatal best-effort Phase 14 conversion attribution */
    }

    return { extraMatchedLeads };
}

async function linkGrowthLeadConversionBestEffort(
    supabase,
    {
        userId,
        email,
        phone,
        dealerCode,
        tableCode = null,
        sourceRefCode = null,
        playerName = null,
        outreachToken = null,
        warmupOrigin = null,
    }
) {
    if (!supabase || !userId) {
        return { matchedLeads: 0, matchedSocial: 0, claimedStandings: 0 };
    }
    const cleanEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
    const cleanPhone = typeof phone === 'string' && phone.trim() ? normalizePhoneE164(phone) : null;
    const cleanPartner = typeof dealerCode === 'string' && PARTNER_REFERRAL_CODE_RE.test(dealerCode.trim())
        ? dealerCode.trim().toUpperCase()
        : null;
    const cleanTableCode = normalizeTableCode(tableCode);
    const cleanRefCode =
        typeof sourceRefCode === 'string' && SOURCE_REF_CODE_RE.test(sourceRefCode.trim())
            ? sourceRefCode.trim()
            : null;
    const cleanPlayerName =
        typeof playerName === 'string' && playerName.trim()
            ? playerName.trim().replace(/\s+/g, ' ').slice(0, 80)
            : null;
    const cleanOutreachToken =
        typeof outreachToken === 'string' && OUTREACH_TRACKING_TOKEN_RE.test(outreachToken.trim())
            ? outreachToken.trim()
            : null;
    const cleanWarmupOrigin =
        typeof warmupOrigin === 'string' && warmupOrigin.trim()
            ? warmupOrigin.trim().slice(0, 120)
            : null;

    const p14Res = await applyPhase14OutreachAndWarmupConversion(supabase, {
        userId,
        cleanEmail,
        cleanPhone,
        outreachToken: cleanOutreachToken,
        warmupOrigin: cleanWarmupOrigin,
    });

    if (
        typeof supabase.rpc !== 'function' ||
        (!cleanEmail &&
            !cleanPhone &&
            !cleanPartner &&
            !cleanTableCode &&
            !cleanRefCode &&
            !cleanPlayerName)
    ) {
        return {
            matchedLeads: p14Res.extraMatchedLeads,
            matchedSocial: 0,
            claimedStandings: 0,
        };
    }

    try {
        if (cleanTableCode || cleanRefCode || cleanPlayerName) {
            const { data: extRes, error: extErr } = await supabase.rpc(
                'fn_growth_link_table_or_social_conversion',
                {
                    p_user_id: userId,
                    p_email: cleanEmail,
                    p_phone_e164: cleanPhone,
                    p_dealer_code: cleanPartner,
                    p_table_code: cleanTableCode,
                    p_source_ref_code: cleanRefCode,
                    // A name in a link proves nothing, so no standing is taken over by it (2027-01-02).
                    p_player_name: null,
                }
            );
            const isMissingExtRpc =
                (extErr &&
                    (String(extErr.code || '') === 'PGRST202' ||
                        /not[\s_-]*found|could not find the function/i.test(String(extErr.message || '')))) ||
                (!extErr && !extRes);

            if (!isMissingExtRpc) {
                return {
                    matchedLeads: Number(extRes?.matched_leads || 0) + p14Res.extraMatchedLeads,
                    matchedSocial: Number(extRes?.matched_social || 0),
                    claimedStandings: Number(extRes?.claimed_standings || 0),
                };
            }
        }

        const { data: stdRes } = await supabase.rpc('fn_growth_link_user_conversion', {
            p_user_id: userId,
            p_email: cleanEmail,
            p_phone_e164: cleanPhone,
            p_dealer_code: cleanPartner,
        });
        return {
            matchedLeads: Number(stdRes?.matched_leads || 0) + p14Res.extraMatchedLeads,
            matchedSocial: Number(stdRes?.matched_social || 0),
            claimedStandings: Number(stdRes?.claimed_standings || 0),
        };
    } catch {
        /* non-fatal best-effort growth conversion attribution */
        return {
            matchedLeads: p14Res.extraMatchedLeads,
            matchedSocial: 0,
            claimedStandings: 0,
        };
    }
}

/**
 * How long a phone-verification receipt stays usable. HISTORICAL (pre
 * 2026-10-07): the signup form verified the handset before the account
 * existed and verify-otp left a server-side receipt for ensure-profile to
 * honour. Since 2026-10-07 the phone is verified after login on
 * /hub/verify-phone (signed-in only; no receipts are written any more), so a
 * receipt can only come from a signup started under the old form. Kept so
 * such an in-flight signup is still honoured; harmless otherwise.
 */
const PHONE_RECEIPT_TTL_MS = 60 * 60 * 1000; // 1 hour

async function resolveHasOwnerInviteCookie(req) {
    try {
        const { readSignupReferralBinding } = await import('../../../src/lib/signupReferralBinding');
        const { CLUB_INVITE_COOKIE, isInviteFresh, parseInviteCookieValue, readCookie } = await import('../../../src/lib/clubInvite');
        const signedRef = readSignupReferralBinding(req);
        const legacyRef = parseInviteCookieValue(readCookie(req.headers?.cookie, CLUB_INVITE_COOKIE));
        return Boolean(
            signedRef?.kind === 'club'
            || String(signedRef?.playerNumber || '') === '1'
            || isInviteFresh(legacyRef)
        );
    } catch {
        return false;
    }
}

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co').trim();
        // Service role only (2026-12-10, W3-C): never fall back to the anon key.
        // A missing service key used to turn this route into an anon-key client
        // that silently returned RLS-filtered (empty or partial) answers. The
        // handler refuses with 503 instead; this throw is the second line.
        const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
      if (req.method !== 'POST') {
          return res.status(405).json({ error: 'Method not allowed' });
      }

      // Authentication is a stable part of this endpoint's public contract.
      // Reject anonymous traffic before the shared write limiter so unrelated
      // unauthenticated probes cannot turn a missing token into a misleading
      // 429 response for a caller that has not attempted an authenticated write.
      const authHeader = req.headers.authorization;
      if (!authHeader?.startsWith('Bearer ')) {
          return res.status(401).json({ error: 'Auth token required' });
      }

      if (!applyRateLimit(req, res, LIMITS.write)) return;

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { user_id, full_name, username, avatar_url, metadata } = body;
      // [2026-12-10, WH-E2] The email is the verified account's, set below
      // once the token is read. It used to be `req.body.email`: the duplicate
      // check matched it against every profile and then updated THAT
      // profile's last_login (and full_name / avatar_url when empty), and the
      // new profile stored it. A body may still carry `email`; it is ignored.
      let email = null;
      let submittedEmail = '';

      if (!user_id) {
          return res.status(400).json({ error: 'Missing user_id' });
      }

      // ORB-0 FIX-4: Fail hard if service key is missing — never fall back to anon for admin ops
      if (!process.env.NEXT_PUBLIC_SUPABASE_URL || (!process.env.SUPABASE_SECRET_KEY && !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
          console.warn('[ANTIGRAVITY] FATAL: Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars');
          return res.status(500).json({ error: 'Server configuration error - contact admin' });
      }

      // BUG #240 FIX: Require JWT auth and verify caller is the same user
      // Without this, anyone can create/update profiles for arbitrary user IDs
      const token = authHeader.replace('Bearer ', '');
      const { user: initialAuthUser, error: authErr, status: authStatus } = await getServerUserWithFallback(req, getSupabase());
      if (authStatus === 503) {
          return res.status(503).json({ status: 'RETRY', error: 'Authentication service temporarily unavailable' });
      }
      if (authErr || !initialAuthUser) {
          return res.status(401).json({ error: 'Invalid or expired token' });
      }
      if (initialAuthUser.id !== user_id) {
          return res.status(403).json({ error: 'Cannot create/update profile for another user' });
      }
      let authUser = initialAuthUser;
      let authUserHydrated = Boolean(authUser?.user_metadata && authUser?.app_metadata);
      const ensureFullAuthUser = async () => {
          if (authUserHydrated) return authUser;
          authUserHydrated = true;
          try {
              const { data: fullRes, error: fullErr } = await getSupabase().auth.admin.getUserById(user_id);
              if (!fullErr && fullRes?.user && fullRes.user.id === user_id) {
                  authUser = { ...authUser, ...fullRes.user };
              }
          } catch {
              /* non-blocking: proceed with fast-path JWT claims */
          }
          return authUser;
      };
      // ── ANTI-ABUSE: snapshot the account email now. The duplicate-email
      // branch below sets `email = null` to dodge the unique constraint, so by
      // the time we build the INSERT the original address is gone. The welcome
      // package decision is made against the address the account holds.
      submittedEmail = typeof authUser.email === 'string' ? authUser.email.trim() : '';
      email = submittedEmail || null;
      const resolveAndMaybeMirrorAvatar = async (shouldMirror, portrait = null) => {
          const rawUrl = resolveBirthAvatarUrl({
              authUser,
              bodyAvatarUrl: avatar_url,
              bodyMetadata: metadata,
          });
          if (shouldMirror && isExpiringMetaAvatarUrl(rawUrl)) {
              const mirrored = await mirrorOAuthAvatar({
                  avatarUrl: rawUrl,
                  userId: user_id,
                  storage: getSupabase().storage,
              });
              if (mirrored.mirrored && mirrored.url) {
                  return mirrored.url;
              }
              // Facebook has no photo for this player. Their own table portrait
              // replaces the dead link, so nobody sees a broken picture and
              // Meta is not asked again on every visit.
              if (mirrored.reason === 'photo_missing') {
                  return typeof portrait === 'string' && portrait.startsWith('/avatars/')
                      ? portrait
                      : DEFAULT_POKER_AVATAR_PERSISTED;
              }
              // The reason only, never the signed URL: a photo that stays on
              // Meta's expiring link must not fail in silence.
              console.warn('[ensure-profile] Meta avatar not mirrored:', mirrored.reason);
          }
          return rawUrl;
      };

      try {
          // Step 1: Check if profile exists by user_id
          const { data: existingProfile, error: checkError } = await getSupabase()
              .from('profiles')
              .select('id, username, full_name, email, phone, avatar_url, arena_avatar_url, birth_year, social_profile_completed, created_at, last_active, is_online, diamonds, phone_verified, referred_by, is_horse')
              .eq('id', user_id)
              .maybeSingle();

          // [2026-08-04] If the existence check itself errored (transient DB
          // failure, RLS misconfig), we previously fell through to the CREATE
          // path — the insert then hit a duplicate-PK error against the row
          // we couldn't see, and the handler returned 500 FAILED even though
          // a perfectly good profile existed. Bail out with 503 instead so
          // the client's non-blocking retry path can try again later.
          if (checkError) {
              console.error('[ensure-profile] existence check failed:', checkError.message);
              return res.status(503).json({
                  status: 'RETRY',
                  error: 'Profile lookup temporarily unavailable',
              });
          }

          if (existingProfile) {
              // Profile exists - refresh last_login/last_active, THROTTLED.
              // [2026-08-30 DB-load pass] This route fires on EVERY auth event
              // (INITIAL_SESSION on each page load, TOKEN_REFRESHED, etc.), and
              // this UPDATE was measured at 338 calls/min in pg_stat_statements
              // - ~0.3 CPU cores of pure presence writes. A timestamp that is
              // minutes old is exactly as useful as one that is seconds old,
              // so skip the write when last_active is under 10 minutes fresh
              // AND is_online is already true. Sign-in after a real absence,
              // first load of a session, and any offline->online transition
              // still write immediately.
              const lastActiveMs = existingProfile.last_active
                  ? new Date(existingProfile.last_active).getTime()
                  : 0;
              const presenceFresh =
                  existingProfile.is_online === true &&
                  Number.isFinite(lastActiveMs) &&
                  (Date.now() - lastActiveMs) < 10 * 60 * 1000;
              const needsMirror = isExpiringMetaAvatarUrl(existingProfile.avatar_url);
              const mirroredAvatarUrl = needsMirror
                  ? await resolveAndMaybeMirrorAvatar(true, existingProfile.arena_avatar_url)
                  : null;
              const needsAvatarHeal =
                  needsMirror &&
                  mirroredAvatarUrl &&
                  !isExpiringMetaAvatarUrl(mirroredAvatarUrl);
              const chosenFreeAvatar = typeof existingProfile.avatar_url === 'string'
                  && /^\/avatars\/free\/[A-Za-z0-9._-]+\.(?:webp|png|jpg|jpeg)$/i.test(existingProfile.avatar_url.trim())
                  ? existingProfile.avatar_url.trim()
                  : null;
              /* Ninja is the portrait nobody chose AND one a player may choose. A
                 saved selection says it was chosen: without that question the
                 signup portrait came back over it on the next visit (2026-12-31).
                 Unread is not "never chose". */
              let needsArenaAvatarSync = Boolean(chosenFreeAvatar && !existingProfile.arena_avatar_url);
              if (chosenFreeAvatar && existingProfile.arena_avatar_url === DEFAULT_POKER_AVATAR_PERSISTED
                  && chosenFreeAvatar !== DEFAULT_POKER_AVATAR_PERSISTED) {
                  const { data: selection, error: selectionError } = await getSupabase()
                      .from('user_avatars').select('user_id').eq('user_id', user_id).eq('is_active', true).maybeSingle();
                  needsArenaAvatarSync = !selectionError && !selection;
              }
              if (existingProfile.birth_year == null && !authUserHydrated) {
                  await ensureFullAuthUser();
              }
              const metaBirthYear = Number(authUser?.user_metadata?.birth_year);
              const maxAdultYear = new Date().getFullYear() - 18;
              const backfillBirthYear = (
                  existingProfile.birth_year == null
                  && authUser?.user_metadata?.age_18_confirmed === true
                  && Number.isInteger(metaBirthYear)
                  && metaBirthYear >= 1900
                  && metaBirthYear <= maxAdultYear
              ) ? metaBirthYear : null;
              const effectiveBirthYear = existingProfile.birth_year ?? backfillBirthYear;
              const hasRealUsername = typeof existingProfile.username === 'string'
                  && existingProfile.username.trim().length > 0
                  && !/^player[0-9a-f]{4,}$/i.test(existingProfile.username.trim());
              const needsSocialCompleteHeal = Boolean(
                  existingProfile.social_profile_completed !== true
                  && effectiveBirthYear != null
                  && hasRealUsername
              );
              if (!presenceFresh || needsAvatarHeal || needsArenaAvatarSync || backfillBirthYear != null || needsSocialCompleteHeal) {
                  const { error: err_profiles_rzlwk } = await getSupabase()
                    .from('profiles')
                    .update({
                          last_login: new Date().toISOString(),
                          last_active: new Date().toISOString(),
                          is_online: true,
                          ...(needsAvatarHeal ? { avatar_url: mirroredAvatarUrl } : {}),
                          ...(needsArenaAvatarSync ? { arena_avatar_url: chosenFreeAvatar } : {}),
                          ...(backfillBirthYear != null ? { birth_year: backfillBirthYear } : {}),
                          ...(needsSocialCompleteHeal ? { social_profile_completed: true } : {}),
                      })
                      .eq('id', user_id);
                  if (err_profiles_rzlwk) console.warn('[Supabase] Silent mutation failed in profiles:', err_profiles_rzlwk.message);
                  if (!err_profiles_rzlwk && backfillBirthYear != null) {
                      existingProfile.birth_year = backfillBirthYear;
                  }
                  if (!err_profiles_rzlwk && needsSocialCompleteHeal) {
                      existingProfile.social_profile_completed = true;
                  }
                  if (!err_profiles_rzlwk && needsArenaAvatarSync) {
                      existingProfile.arena_avatar_url = chosenFreeAvatar;
                  }

                  // A player's PLAYER wallet is created by a trigger at signup
                  // (handle_new_user_v2_create_wallet). During the hourly
                  // maintenance freeze that INSERT is refused and only logged
                  // to signup_errors, which left 77 players with no wallet row
                  // (2026-10-22 audit). Re-assert it on the same throttled
                  // write: zero balance, insert-if-missing, never touches an
                  // existing wallet. A refusal here just retries next session.
                  const { error: err_wallet } = await getSupabase()
                      .from('wallets')
                      .upsert(
                          { user_id, wallet_type: 'PLAYER', balance: 0, locked_balance: 0 },
                          { onConflict: 'user_id,wallet_type', ignoreDuplicates: true }
                      );
                  if (err_wallet) console.warn('[ensure-profile] player wallet re-assert deferred:', err_wallet.message);
              }

              // ── No welcome Diamonds on login (Dan, 2026-12-14) ──────────────────
              // "if they verify there phone number they will still get 1 month vip,
              // but only vip. no diamonds, no 25 chips." The signup:<id> re-ask that
              // used to restart a refused phone welcome grant here is gone: the 500
              // Diamonds now come only with the paid $1 first month of VIP
              // (src/lib/store/vipSignupPromo.mjs, paid by the Stripe webhook).
              // 2026-12-17 (Dan): the phone pays 500 Diamonds again and never VIP;
              // that grant lives in pages/api/sms/verify-otp.js, not on login.

              // ── ANTIGRAVITY FIX: Detect if profile was JUST created by the DB trigger ──
              const createdTime = new Date(existingProfile.created_at).getTime();
              const now = Date.now();
              const isBrandNew = (now - createdTime) < 60000; // Created in last 60 seconds

              // Idempotent self-healing club attribution for finished accounts (< 30d)
              // whose club_invite_code is recorded in metadata but referred_by stayed null
              // (e.g. interrupted signups or pre-PR-#4369 accounts). Never runs on
              // placeholder Player... handles or before Step 2 birth_year is saved.
              const withinAttributionWindow = Number.isFinite(createdTime) && (now - createdTime) < 30 * 24 * 60 * 60 * 1000;
              // referred_by is set at signup now, so an unfinished Step 2 is the other sign
              // that the club invite may not have been claimed.
              const inviteMayBeUnclaimed = !existingProfile.referred_by
                  || authUser?.app_metadata?.signup_profile_details_pending === true;
              if (withinAttributionWindow && inviteMayBeUnclaimed && existingProfile.birth_year != null) {
                  try {
                      await ensureFullAuthUser();
                      const { isPlaceholderPlayerUsername } = await import('../../../src/lib/signupAvatars.mjs');
                      const { claimInvite, normalizeInviteCode } = await import('../../../src/lib/clubInvite');
                      const rawMetaCode = authUser?.user_metadata?.club_invite_code || authUser?.app_metadata?.signup_referral?.code || '';
                      const healCode = normalizeInviteCode(rawMetaCode);
                      if (healCode && !isPlaceholderPlayerUsername(existingProfile.username)) {
                          const firstSeenMs = Date.parse(authUser?.user_metadata?.club_invite_first_seen || '') || createdTime || now;
                          await claimInvite(token, { code: healCode, firstSeen: firstSeenMs });
                          await getSupabase().rpc('fn_settle_signup_referral', { p_referee: user_id });
                      }
                  } catch {
                      /* non-blocking idempotent self-heal */
                  }
              }

              // Owner new-signup push/bell/email alert (2026-12-19): the auth.users
              // trigger `handle_new_user()` creates `public.profiles` synchronously at
              // signup, so normal signups always enter this `existingProfile` branch and
              // never reached the orphaned-profile INSERT branch below. Run the
              // idempotent owner alert here for fresh profiles (< 24h) that have not
              // yet stamped `owner_organic_alert_sent_at`, so repeat logins do zero work.
              // Defer when /auth/callback is still settling UTM attribution & club
              // invite membership, and never fire "Independent User" when the request
              // carries a signed club/owner invite cookie.
              const deferOwnerAlert = req.body?.defer_owner_alert === true;
              const withinOwnerAlertWindow = Number.isFinite(createdTime) && (now - createdTime) < 24 * 60 * 60 * 1000;
              if (withinOwnerAlertWindow && !deferOwnerAlert) {
                  await ensureFullAuthUser();
              }
              if (withinOwnerAlertWindow && !deferOwnerAlert && !authUser?.user_metadata?.owner_organic_alert_sent_at) {
                  try {
                      const hasInviteCookie = await resolveHasOwnerInviteCookie(req);
                      const { notifyOwnerOfIndependentSignup } = await import('../../../src/lib/acquisition/ownerNewUserAlert.mjs');
                      await notifyOwnerOfIndependentSignup(getSupabase(), authUser, {
                          profile: existingProfile,
                          includeAllOrganicSignups: true,
                          ownerInvited: hasInviteCookie,
                      });
                  } catch (alertErr) {
                      console.warn('[ANTIGRAVITY] Owner signup alert (existing) failed (non-fatal):', alertErr?.message || alertErr);
                  }
              }

              // The phone-verification welcome screen (2026-10-07): the DB trigger
              // creates the profile at signUp, so by the time /auth/callback asks,
              // the row already EXISTS. Say here whether the welcome package is
              // still waiting on a phone so the callback can make the welcome
              // screen the player's first screen. Every unverified account
              // qualifies (2026-10-08, Dan: no age window); the callback and
              // the hub honour a dismissal in user metadata.
              const phoneVerifiedNow = existingProfile.phone_verified === true;

              const partnerCodeForExisting = extractDealerReferralCode(body, authUser);
              const convParamsExisting = extractGrowthConversionParams(body, authUser, req.headers?.cookie || '');
              const hasExplicitGrowthLink = Boolean(
                  partnerCodeForExisting
                  || convParamsExisting.tableCode
                  || convParamsExisting.sourceRefCode
                  || convParamsExisting.playerName
                  || convParamsExisting.outreachToken
                  || convParamsExisting.warmupOrigin
              );
              const existingResolvedPhone = authUser?.phone || existingProfile?.phone || null;
              let existingConversionRes = null;
              if (
                  (isBrandNew || !presenceFresh || hasExplicitGrowthLink)
                  && (submittedEmail || existingResolvedPhone || hasExplicitGrowthLink)
              ) {
                  existingConversionRes = await linkGrowthLeadConversionBestEffort(getSupabase(), {
                      userId: user_id,
                      email: submittedEmail || existingProfile?.email || null,
                      phone: existingResolvedPhone,
                      dealerCode: partnerCodeForExisting,
                      ...convParamsExisting,
                  });
              }

              return res.json({
                  status: 'EXISTS',
                  profile: existingProfile,
                  created: false,
                  isBrandNew,
                  ...(existingConversionRes ? {
                      matchedLeads: existingConversionRes.matchedLeads,
                      matchedSocial: existingConversionRes.matchedSocial,
                      claimedStandings: existingConversionRes.claimedStandings,
                  } : {}),
                  welcomePackage: phoneVerifiedNow
                      ? { granted: true }
                      : { granted: false, withheldReason: 'phone_not_verified', claimAt: '/hub/verify-phone' },
              });
          }

          // ═══════════════════════════════════════════════════════════════
          // 🔗 DUPLICATE PREVENTION: Check if a profile with same email exists
          // This catches the case where a user signed up with email/password
          // and then signs in with Google OAuth (or vice versa), which creates
          // a new auth.users entry but should NOT create a new profile.
          // ═══════════════════════════════════════════════════════════════
          // Hydrate full authUser before creating/linking a missing profile so we read
          // server-verified phone_confirmed_at and OAuth avatar_url cleanly (deferred
          // past existingProfile so returning users never trigger Meta CDN downloads).
          await ensureFullAuthUser();
          const birthAvatarUrl = await resolveAndMaybeMirrorAvatar(true);

          if (email) {
              const { data: emailMatch, error: emailCheckError } = await getSupabase()
                  .from('profiles')
                  // avatar_url MUST be in this select: the merge below guards
                  // with `!emailMatch.avatar_url`, which was always true when
                  // the column wasn't selected — silently overwriting existing
                  // users' custom avatars with their Google picture.
                  .select('id, username, full_name, email, avatar_url, arena_avatar_url, created_at')
                  // [2026-08-04] Escape ILIKE wildcards. '_' is a legal and
                  // common email character but a single-char wildcard in
                  // ILIKE — 'john_doe@x.com' matched 'johnadoe@x.com' and
                  // this handler then updated the WRONG USER'S profile and
                  // nullified the new user's email. exactEmailPattern
                  // makes this a case-insensitive exact match.
                  .ilike('email', exactEmailPattern(email))
                  .maybeSingle();

              // A FAILED LOOKUP IS NOT "NO DUPLICATE" (2026-08-25).
              // The `!emailCheckError` guard below meant an errored read fell
              // straight past the whole linking branch, so the insert further
              // down ran WITH the email, hit the unique constraint, and dropped
              // the user into the minimal-profile fallback. The sibling
              // existence check at the top of this handler already answers a
              // read failure with 503 RETRY; this one silently guessed. Same
              // answer here: a transient blip is worth one retry, not a
              // permanently degraded account.
              if (emailCheckError) {
                  console.warn('[ensure-profile] duplicate-email check failed:', emailCheckError.message);
                  return res.status(503).json({ status: 'RETRY', reason: 'email_check_unavailable' });
              }

              if (emailMatch) {
                  console.info('[ANTIGRAVITY] Duplicate email found - nullifying email for new profile to prevent constraint violation and orphaning.');

                  // Update the existing profile to reflect the latest login just in case
                  const { error: err_profiles_vzk0i } = await getSupabase()
                    .from('profiles')
                    .update({
                          last_login: new Date().toISOString(),
                          last_active: new Date().toISOString(),
                          is_online: true,
                          ...(full_name && !emailMatch.full_name ? { full_name } : {}),
                          ...(!emailMatch.arena_avatar_url ? { arena_avatar_url: DEFAULT_POKER_AVATAR_PERSISTED } : {}),
                          ...(!emailMatch.avatar_url ? { avatar_url: birthAvatarUrl } : {}),
                      })
                      .eq('id', emailMatch.id);
                  if (err_profiles_vzk0i) console.warn('[Supabase] Silent mutation failed in profiles:', err_profiles_vzk0i.message);

                  // FIX: DO NOT RETURN 'LINKED'. If we return here, the new auth user (user_id)
                  // NEVER gets a profile, permanently breaking the app for them.
                  // Instead, we nullify the email so the new profile creation succeeds.
                  email = null;
              }
          }

          // Step 2: Profile doesn't exist by id OR email - CREATE IT NOW
          console.info('[ANTIGRAVITY] Creating profile for orphaned user (ID redacted for security).');

          // NOTE: player_number is stored as TEXT. We must cast to int for numeric MAX
          // to avoid lexicographic ordering where '999' > '1500'.
          //
          // A FAILED READ IS NOT "1499" (2026-08-25). The error was discarded,
          // so an RPC blip handed EVERY concurrent caller the same 1500 - and
          // the same `Player1500` username underneath it. Two signups in that
          // window collide on the unique index and both fall into the minimal
          // path below. Surfacing the error lets the caller retry against a
          // real number instead of silently minting a duplicate.
          const { data: maxPlayer, error: maxPlayerError } = await getSupabase()
              .rpc('get_max_player_number');
          if (maxPlayerError) {
              console.warn('[ensure-profile] get_max_player_number failed:', maxPlayerError.message);
              return res.status(503).json({ status: 'RETRY', reason: 'player_number_unavailable' });
          }

          const nextPlayerNumber = Math.max(1500, (parseInt(maxPlayer, 10) || 1499) + 1);

          // A SUFFIX, BECAUSE THE NUMBER IS NOT A LOCK.
          // `nextPlayerNumber` comes from a read-max, so two callers in the same
          // window compute the same one. When the caller supplied no username
          // and no email - which is exactly what Facebook does before its app is
          // approved for the `email` permission - `Player<N>` was the entire
          // identity, and identical for both. The user id is already unique, so
          // borrowing six characters of it makes the fallback unique too without
          // needing a lock.
          // ── IS THIS HANDSET ACTUALLY VERIFIED? ──────────────────────────
          // Since 2026-10-07 the phone is verified AFTER login on
          // /hub/verify-phone, so a brand-new profile is normally unverified
          // here and the welcome package is paid by verify-otp later. The
          // receipt check below only honours a signup that started under the
          // old form (verify-before-signUp); the browser's own metadata is
          // never trusted. Fail CLOSED: no receipt, or a read that errors,
          // means not verified.
          const claimedPhone = String(metadata?.phone || metadata?.phone_number || '')
              .replace(/\D/g, '');
          let phoneVerified = Boolean(authUser?.phone_confirmed_at);
          if (!phoneVerified && claimedPhone.length >= 10) {
              const cutoff = new Date(Date.now() - PHONE_RECEIPT_TTL_MS).toISOString();
              const { data: receipt, error: receiptError } = await getSupabase()
                  .from('phone_verification_receipts')
                  .select('phone')
                  .eq('phone', claimedPhone)
                  .gte('verified_at', cutoff)
                  .maybeSingle();
              if (receiptError) {
                  console.warn('[ensure-profile] phone receipt read failed:', receiptError.message);
              }
              phoneVerified = Boolean(receipt);
          }

          const uniqueSuffix = String(user_id).replace(/-/g, '').slice(0, 6);
          const fallbackUsername = `Player${nextPlayerNumber}_${uniqueSuffix}`;

          // Never the email's local part: the username is public and the email
          // is not (ruling 25).
          let finalUsername = username || fallbackUsername;

          /**
           * The welcome grant, as a function so BOTH insert paths can run it.
           * It used to be inline below the full insert, underneath a
           * `return res.json({ status: 'CREATED_MINIMAL' })` - so the fallback
           * path could never reach it and those accounts had no balance row at
           * all. Upsert on user_id, so calling it twice is harmless.
           */
          // 2026-12-14 (Dan): a new profile is never paid welcome Diamonds, at birth
          // or on a phone verification. The 500 Diamonds and the 25 chips come only
          // with the paid $1 first month of VIP (src/lib/store/vipSignupPromo.mjs).

          // ── Reserved-word guard ──
          // Calls the centralized public.is_reserved_username() so the JS path,
          // the handle_new_user trigger, claim_social_profile, and the legacy
          // check_username_available all share ONE source of truth and never drift.
          // is_reserved_username is IMMUTABLE and doesn't use auth.uid(), so it
          // works fine over the service-role client.
          try {
              const { data: isReserved, error: reserveErr } = await getSupabase()
                  .rpc('is_reserved_username', { p_username: finalUsername });
              if (reserveErr) throw reserveErr;
              if (isReserved === true) {
                  finalUsername = fallbackUsername;
              }
          } catch (_e) {
              // If the RPC fails, fall back to a small inline block on the most
              // dangerous exact-match cases. This is defense-in-depth — the DB
              // trigger and unique index will still catch issues.
              const fallbackReserved = new Set([
                  'admin','administrator','root','support','help','staff','owner',
                  'moderator','official','smarter','smarterpoker','jarvis','geeves',
                  'kingfish','donkeyfish','bekavac','danbekavac','system','bot','api','www',
                  'null','undefined','anonymous',
              ]);
              if (typeof finalUsername === 'string' && fallbackReserved.has(finalUsername.toLowerCase())) {
                  finalUsername = fallbackUsername;
              }
          }

          // ── SOCIAL PROFILE COMPLETION GATE ──
          // Complete when the caller chose a handle (poker_alias /
          // preferred_username in metadata): the email signup form always
          // does, Google/Facebook OAuth never do, so only OAuth signups meet
          // the two-step name + username gate on entering Social Media.
          // The phone is NOT part of this gate (2026-10-08): it is verified
          // on /hub/verify-phone, which pays the welcome package.
          // ═══════════════════════════════════════════════════════════════
          // 🛡️ WELCOME-PACKAGE ABUSE GATE
          // Throwaway-inbox farming is the cheapest attack on this economy: the
          // package was once 500 ◆ ($5 at 1 ◆ = $0.01) plus a 30-day VIP card,
          // granted on first profile creation. Since 2026-12-17 nothing grants
          // VIP for free (Dan: "$1 VIP ONLY COVERS EVERYTHING"); the gate still
          // decides the free Diamonds. A disposable address costs the attacker
          // nothing and is infinitely repeatable.
          //
          // Policy: NEVER block the signup — the profile is always created, the
          // user keeps full app access. We withhold only the free money.
          // Legitimate signups are completely unaffected.
          // ═══════════════════════════════════════════════════════════════
          const signupEmail = submittedEmail || (typeof authUser?.email === 'string' ? authUser.email.trim() : '');
          const isDisposable = isDisposableEmail(signupEmail);

          // Normalized form + SHA-256 digest. gmail dots and +aliases collapse to
          // one identity, so the same human farming a.b+1@gmail / ab+2@gmail maps
          // to a single hash. NOTE: `profiles` has no column to persist this yet —
          // see the note in this handler's response/logging below. We compute it
          // so it lands in the logs and is one line away from being stored once a
          // migration adds the column.
          const normalizedSignupEmail = signupEmail ? normalizeEmail(signupEmail) : '';
          const signupEmailHash = normalizedSignupEmail ? hashEmail(normalizedSignupEmail) : null;

          if (isDisposable) {
              console.warn(
                  '[ANTI-ABUSE] Disposable signup domain detected - creating profile but WITHHOLDING welcome package ' +
                  '(0 ◆ instead of 500 ◆).',
                  {
                      user_id,
                      domain: signupEmail.split('@')[1] || 'unknown',
                      email_hash: signupEmailHash,
                  }
              );
          }

          // The social-profile gate exists for OAuth signups that arrive with no
          // chosen handle. An email signup chose its alias on the form; its phone
          // is collected by /hub/verify-phone now (2026-10-07), so a missing phone
          // no longer sends it through that gate.
          const hadExplicitAlias = !!(metadata?.poker_alias || metadata?.preferred_username);
          const socialProfileCompleted = hadExplicitAlias;

          // Create the profile with all the defaults
          const { data: newProfile, error: insertError } = await getSupabase()
              .from('profiles')
              .insert({
                  id: user_id,
                  email: email || null,
                  username: finalUsername,
                  full_name: full_name || metadata?.full_name || metadata?.poker_alias || null,
                  avatar_url: birthAvatarUrl,
                  arena_avatar_url: DEFAULT_POKER_AVATAR_PERSISTED,
                  phone: metadata?.phone || metadata?.phone_number || null,
                  // [Phase 6.1.27] Carry the signup SMS verification through.
                  // Without this the duplicate-phone guard in
                  // pages/api/sms/verify-otp.js (which only matches
                  // phone_verified = true) never fires for email signups, so
                  // one handset can open unlimited accounts.
                  //
                  // [2026-08-25] BUT NOT ON THE CLIENT'S SAY-SO. `metadata` is
                  // `user_metadata`, which the account holder can set for
                  // themselves at any time with
                  // supabase.auth.updateUser({ data: { phone_verified: true } }).
                  // `=== true` only rejects a truthy STRING; a genuine boolean
                  // written by the user sailed through and disarmed the very
                  // duplicate-phone guard this line exists to arm - one handset,
                  // unlimited accounts, unlimited welcome diamonds, which the
                  // comment above correctly calls the cheapest attack on the
                  // economy.
                  //
                  // `phoneVerified` is resolved above from a RECEIPT that
                  // /api/sms/verify-otp writes server-side after Twilio's code
                  // actually matched. See the block near the top of this handler.
                  phone_verified: phoneVerified,
                  city: metadata?.city || null,
                  state: metadata?.state || null,
                  country: metadata?.country || null,
                  birthday: metadata?.birthday || null,
                  birth_year: metadata?.birth_year || null,
                  social_profile_completed: socialProfileCompleted,
                  player_number: nextPlayerNumber,
                  streak_count: 0,
                  // 🛡️ Welcome package — withheld for disposable-domain signups.
                  // access_tier stays 'Full_Access': we gate the reward, not the app.
                  diamonds: 0,   // No welcome Diamonds at birth (2026-12-14: they come with the $1 VIP signup)
                  diamond_multiplier: 1.0,
                  skill_tier: 'Newcomer',
                  access_tier: 'Full_Access',
                  // No VIP at birth. Phone verification grants no VIP since
                  // 2026-12-17 (Dan: "its $1 VIP Only"); it pays 500 Diamonds in
                  // pages/api/sms/verify-otp.js. VIP starts with the $1 signup.
                  is_vip: false,
                  vip_tier: null,
                  vip_expires_at: null,
                  created_at: new Date().toISOString(),
                  last_login: new Date().toISOString(),
                  last_active: new Date().toISOString(),
                  is_online: true
              })
              .select()
              .maybeSingle();

          if (insertError) {
              console.warn('[ANTIGRAVITY] Profile creation failed:', insertError);

              // MINIMAL IS STILL A REAL ACCOUNT (2026-08-25).
              // This fallback used to insert four columns and RETURN - above
              // the welcome-diamond upsert 15 lines below, which it therefore
              // never reached. So the users most likely to land here (an
              // emailless OAuth signup colliding on the username, i.e. exactly
              // the Facebook case) ended up with no player_number, no
              // access_tier, no diamonds row and no VIP, permanently, from a
              // sign-in they were told had worked.
              //
              // Carry the fields that make the account usable. `email` stays
              // null on purpose - bypassing the unique constraint is the whole
              // point of the fallback - and the username gets the unique
              // suffix rather than a bare timestamp, because two callers in
              // the same millisecond is precisely the race that got us here.
              // Re-read max player_number on fallback so a concurrent signup collision
              // on player_number does not deterministically re-collide on minimal insert.
              let fallbackPlayerNumber = nextPlayerNumber;
              const isPlayerNumCollision = /player_number/i.test(String(insertError?.message || insertError?.details || '')) || insertError?.code === '23505';
              if (isPlayerNumCollision) {
                  try {
                      const { data: freshMax } = await getSupabase().rpc('get_max_player_number');
                      const bumped = Math.max(nextPlayerNumber + 1, (parseInt(freshMax, 10) || 1499) + 1);
                      fallbackPlayerNumber = bumped;
                  } catch {
                      fallbackPlayerNumber = nextPlayerNumber + 1;
                  }
              }
              const { data: minimalProfile, error: minimalError } = await getSupabase()
                  .from('profiles')
                  .insert({
                      id: user_id,
                      email: null, // Always use null on fallback to bypass email unique constraints
                      username: `Player${Date.now()}_${uniqueSuffix}`,
                      avatar_url: birthAvatarUrl,
                      arena_avatar_url: DEFAULT_POKER_AVATAR_PERSISTED,
                      player_number: fallbackPlayerNumber,
                      access_tier: 'Full_Access',
                      skill_tier: 'Newcomer',
                      diamonds: 0, // issued by the Mint below (DR2)
                      diamond_multiplier: 1.0,
                      streak_count: 0,
                      created_at: new Date().toISOString(),
                      last_login: new Date().toISOString(),
                      last_active: new Date().toISOString(),
                  })
                  .select()
                  .maybeSingle();

              if (minimalError) {
                  return res.status(500).json({
                      status: 'FAILED',
                      error: minimalError.message,
                      originalError: insertError.message
                  });
              }

              if (body.defer_owner_alert !== true && !authUser?.user_metadata?.owner_organic_alert_sent_at) {
                  try {
                      const hasInviteCookie = await resolveHasOwnerInviteCookie(req);
                      const { notifyOwnerOfIndependentSignup } = await import('../../../src/lib/acquisition/ownerNewUserAlert.mjs');
                      await notifyOwnerOfIndependentSignup(getSupabase(), authUser, {
                          profile: minimalProfile,
                          includeAllOrganicSignups: true,
                          ownerInvited: hasInviteCookie,
                      });
                  } catch (alertErr) {
                      console.warn('[ANTIGRAVITY] Owner signup alert (minimal) failed (non-fatal):', alertErr?.message || alertErr);
                  }
              }

              const minimalConv = await linkGrowthLeadConversionBestEffort(getSupabase(), {
                  userId: user_id,
                  email: submittedEmail || authUser?.email || null,
                  phone: authUser?.phone || metadata?.phone || metadata?.phone_number || null,
                  dealerCode: extractDealerReferralCode(body, authUser),
                  ...extractGrowthConversionParams(body, authUser, req.headers?.cookie || ''),
              });

              return res.json({
                  status: 'CREATED_MINIMAL',
                  profile: minimalProfile,
                  created: true,
                  matchedLeads: minimalConv.matchedLeads,
                  matchedSocial: minimalConv.matchedSocial,
                  claimedStandings: minimalConv.claimedStandings,
                  warning: 'Created with minimal fields due to constraint issues'
              });
          }

          console.info(`[ANTIGRAVITY] ✓ Profile created - username: ${finalUsername}`);

          // ── MySpace Tom: Auto-friend + auto-follow Dan Bekavac for every new user ──
          const DAN_BEKAVAC_ID = '47965354-0e56-43ef-931c-ddaab82af765';
          if (user_id !== DAN_BEKAVAC_ID) {
          // [2026-07-25] AWAITED, not fire-and-forget: on Vercel the lambda
          // freezes the moment the response is sent, so an unawaited promise
          // here silently never completed for a fraction of signups (missing
          // auto-friend rows, no log trail). Two upserts cost ~50ms.
          await (async () => {
              try {
                const [friendResult, followResult] = await Promise.all([
                  // Bidirectional friendship (accepted immediately)
                  getSupabase().from('friendships').upsert(
                    [{ user_id, friend_id: DAN_BEKAVAC_ID, status: 'accepted' },
                     { user_id: DAN_BEKAVAC_ID, friend_id: user_id, status: 'accepted' }],
                    { onConflict: 'user_id,friend_id', ignoreDuplicates: true }
                  ),
                  // Auto-follow Dan
                  getSupabase().from('social_follows').upsert(
                    { follower_id: user_id, following_id: DAN_BEKAVAC_ID },
                    { onConflict: 'follower_id,following_id', ignoreDuplicates: true }
                  ),
                ]);
                if (friendResult.error) console.warn('[ANTIGRAVITY] MySpace Tom friendship upsert failed:', friendResult.error.message);
                if (followResult.error) console.warn('[ANTIGRAVITY] MySpace Tom follow upsert failed:', followResult.error.message);
              } catch (e) {
                console.warn('[ANTIGRAVITY] MySpace Tom auto-connect failed (non-fatal):', e?.message || e);
              }
            })();
          }

          // Owner alert when a real human user joins (idempotent; respects defer_owner_alert and invite cookies across all branches)
          if (req.body?.defer_owner_alert !== true && !authUser?.user_metadata?.owner_organic_alert_sent_at) {
              try {
                  const hasInviteCookie = await resolveHasOwnerInviteCookie(req);
                  const { notifyOwnerOfIndependentSignup } = await import('../../../src/lib/acquisition/ownerNewUserAlert.mjs');
                  await notifyOwnerOfIndependentSignup(getSupabase(), authUser, {
                      profile: newProfile,
                      includeAllOrganicSignups: true,
                      ownerInvited: hasInviteCookie,
                  });
              } catch (alertErr) {
                  console.warn('[ANTIGRAVITY] Owner signup alert (created) failed (non-fatal):', alertErr?.message || alertErr);
              }
          }

          const createdConv = await linkGrowthLeadConversionBestEffort(getSupabase(), {
              userId: user_id,
              email: submittedEmail || authUser?.email || null,
              phone: authUser?.phone || metadata?.phone || metadata?.phone_number || null,
              dealerCode: extractDealerReferralCode(body, authUser),
              ...extractGrowthConversionParams(body, authUser, req.headers?.cookie || ''),
          });

          return res.json({
              status: 'CREATED',
              profile: newProfile,
              created: true,
              matchedLeads: createdConv.matchedLeads,
              matchedSocial: createdConv.matchedSocial,
              claimedStandings: createdConv.claimedStandings,
              welcomePackage: {
                  granted: !isDisposable && phoneVerified,
                  diamonds: 0, // VIP SIGNUP PROMO (2026-12-14): the 500 Diamonds come with the paid $1 VIP signup
                  vipDays: 0, // Phone verification grants no VIP (Dan, 2026-12-17); it pays 500 Diamonds in verify-otp
                  ...(isDisposable
                      ? { withheldReason: 'disposable_email_domain' }
                      : (!phoneVerified ? { withheldReason: 'phone_not_verified', claimAt: '/hub/verify-phone' } : {})),
              },
              message: 'Profile created successfully - user was orphaned but is now fixed!'
          });

      } catch (error) {
          console.warn('[ANTIGRAVITY] Error:', error);
          // The database's own error text stays in the log (2026-12-10).
          return res.status(500).json({
              status: 'ERROR',
              error: 'Profile could not be prepared'
          });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
