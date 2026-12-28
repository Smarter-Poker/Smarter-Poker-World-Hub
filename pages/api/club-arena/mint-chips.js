import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * POST /api/club-arena/mint-chips
 * 
 * Mints new chips into club treasury via atomic RPC.
 * Body: { clubId, amount, notes? }
 * Auth: Bearer token (club owner or union admin)
 * 
 * MANDATE 3 (ORB-4): Economy Caps — enforces absolute hard limits to prevent
 * hyper-inflationary exploits:
 *   - Per-request caps tiered by caller role
 *   - Per-club daily ceiling (UTC day boundary)
 *   - Payload size and field allowlist validation
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { checkSettlementLock, sendLockedResponse } from '../../../src/lib/settlement-lock';
import { notifyClubAdmins } from '../../../src/lib/club-arena/notify';
import { validateMintChips } from '../../../src/contracts/orb4_syndicate';
const { applyRateLimit } = require('../../../src/lib/poker-engine/RateLimiter');
const { checkIdempotency, cacheResponse } = require('../../../src/lib/club-arena/idempotency');
const { logAudit, extractIP } = require('../../../src/lib/club-arena/auditLogger');
const { safeErrorResponse } = require('../../../src/lib/club-arena/sanitize');
import { refuseWhileFrozen } from '../../../src/lib/club-arena/platformFreeze';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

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

// ═══════════════════════════════════════════════════════════════
// MANDATE 3: Economy Caps — absolute hard limits on chip minting
// ═══════════════════════════════════════════════════════════════
const MINT_CAPS = {
  club_owner: 10_000_000,   // 10M per request for club owners
  union_admin: 50_000_000,   // 50M per request for union admins (manage multiple clubs)
};
const DAILY_CLUB_CEILING = 50_000_000; // 50M maximum minted per club per UTC day
const ALLOWED_BODY_FIELDS = new Set(['clubId', 'amount', 'notes']);
const MAX_BODY_SIZE = 1024; // 1KB payload limit

export default async function handler(req, res) {
  const supabaseAdmin = getSupabase(); // FIX: was undefined — alias to getSupabase() for settlement-lock, audit, velocity, notify
  try {
    if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' });

    // Idempotency guard — prevent double-tap on laggy mobile networks
    if (checkIdempotency(req, res)) return;

    // MANDATE 3: Payload size validation
    const bodyStr = JSON.stringify(req.body || {});
    if (bodyStr.length > MAX_BODY_SIZE) {
      return res.status(413).json({ success: false, error: 'Request body too large' });
    }

    // RED TEAM: Zod Contract Validation (MANDATE: Reject 100% with 400 Bad Request before hitting Postgres)
    const validation = validateMintChips(req.body);
    if (!validation.success) {
      return res.status(400).json({ success: false, error: validation.error });
    }

    const payload = validation.data;
    const { clubId, amount, notes } = payload;

    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, error: 'No auth token' });

    const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
    const user = authData?.user;
    if (authErr || !user) return res.status(401).json({ success: false, error: 'Invalid token' });

    // BUG #153 FIX: Verify caller is club owner or union admin
    // Without this, ANY authenticated user could mint chips into ANY club's treasury.
    let callerRole = null; // 'club_owner' or 'union_admin'
    try {
      const { data: club } = await getSupabase()
        .from('clubs')
        .select('id, owner_id, union_id')
        .eq('id', clubId)
        .maybeSingle();

      if (!club) return res.status(404).json({ success: false, error: 'Club not found' });

      if (club.owner_id === user.id) {
        callerRole = 'club_owner';
      } else if (club.union_id) {
        const { data: ua } = await getSupabase()
          .from('union_admins')
          .select('role')
          .eq('union_id', club.union_id)
          .eq('user_id', user.id)
          .maybeSingle();
        if (ua) {
            callerRole = 'union_admin';
        } else {
            // Owner fallback
            const { data: union } = await getSupabase().from('unions').select('id').eq('id', club.union_id).eq('owner_id', user.id).maybeSingle();
            if (union) callerRole = 'union_admin';
        }
      }

      if (!callerRole) {
        return res.status(403).json({ success: false, error: 'Only club owner or union admin can mint chips' });
      }
    } catch (authCheckErr) {
      return res.status(500).json({ success: false, error: 'Authorization check failed' });
    }

    // The mint runs as the player, so the database refuses it during the break;
    // the refused-mint notes below are written with the service key.
    if (await refuseWhileFrozen(supabaseAdmin, res, { route: 'mint-chips' })) return;

    // MANDATE 3: Per-request cap (role-tiered)
    const requestCap = MINT_CAPS[callerRole] || MINT_CAPS.club_owner;
    if (amount > requestCap) {
      // Audit log: cap enforcement event
      const { error: capTxErr } = await getSupabase().from('chip_transactions').insert({
        club_id: clubId,
        amount: 0,
        transaction_type: 'mint_cap_blocked',
        notes: `Mint blocked: requested ${amount.toLocaleString()}, cap ${requestCap.toLocaleString()} (${callerRole})`,
        metadata: { requested_amount: amount, cap_applied: requestCap, caller_role: callerRole, user_id: user.id },
      });
      if (capTxErr) console.warn('[mint-chips] Failed to log cap block:', capTxErr.message);

      return res.status(400).json({
        success: false,
        error: `Amount exceeds ${callerRole === 'union_admin' ? 'union admin' : 'club owner'} per-request cap of ${requestCap.toLocaleString()}`,
        cap: requestCap,
      });
    }

    // MANDATE 3: Per-club daily ceiling (UTC day boundary)
    const utcToday = new Date();
    const utcDayStart = new Date(Date.UTC(utcToday.getUTCFullYear(), utcToday.getUTCMonth(), utcToday.getUTCDate())).toISOString();
    try {
      const { data: todayMints } = await getSupabase()
        .from('chip_transactions')
        .select('amount')
        .eq('club_id', clubId)
        .eq('transaction_type', 'mint')
        .gte('created_at', utcDayStart)
        .limit(500);

      const dailyTotal = (todayMints || []).reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
      const remaining = DAILY_CLUB_CEILING - dailyTotal;

      if (amount > remaining) {
        // Audit log: daily ceiling enforcement
        const { error: ceilTxErr } = await getSupabase().from('chip_transactions').insert({
          club_id: clubId,
          amount: 0,
          transaction_type: 'mint_cap_blocked',
          notes: `Daily ceiling blocked: requested ${amount.toLocaleString()}, today total ${dailyTotal.toLocaleString()}, ceiling ${DAILY_CLUB_CEILING.toLocaleString()}`,
          metadata: { requested_amount: amount, daily_total: dailyTotal, daily_ceiling: DAILY_CLUB_CEILING, remaining, caller_role: callerRole, user_id: user.id },
        });
        if (ceilTxErr) console.warn('[mint-chips] Failed to log ceiling block:', ceilTxErr.message);

        return res.status(429).json({
          success: false,
          error: `Daily minting ceiling exceeded. Today: ${dailyTotal.toLocaleString()}, Remaining: ${Math.max(0, remaining).toLocaleString()}, Ceiling: ${DAILY_CLUB_CEILING.toLocaleString()}`,
          dailyTotal,
          remaining: Math.max(0, remaining),
          ceiling: DAILY_CLUB_CEILING,
        });
      }
    } catch (ceilErr) {
      console.warn('[mint-chips] Daily ceiling check failed:', ceilErr.message);
      // Non-fatal — allow mint if ceiling check fails (fail-open for operational continuity)
    }

    // Rate limit
    if (!applyRateLimit(req, res, 'club-arena/mint-chips')) return;

    // Settlement lock check
    const lockCheck = await checkSettlementLock(supabaseAdmin, clubId);
    if (lockCheck.locked) return sendLockedResponse(res, lockCheck);

    // ── Dan 2026-08-21, BINDING: "CONVERT DIAMONDS INTO CHIPS, 100 DIAMONDS
    //    EQUALS 10,000 CHIPS." ──
    //
    // AUDIT 2026-08-21: this route called mint_club_chips, which credits the
    // club pool and burns NOTHING. Every chip in the economy is supposed to be
    // backed by diamonds, so an authenticated owner could mint up to the daily
    // ceiling for free from here while the Chip Mint UI charged them properly.
    // Two doors, two prices, one of them free — closed by routing this door at
    // the same diamond-backed RPC the UI uses.
    //
    // The RPC derives the actor from auth.uid(), so it must run as the CALLER,
    // not as service_role. It also owns the union law (member clubs revoked;
    // union owners/admins mint into the union bank).
    //
    // THE RATE IS A ROW (Dan 2026-09-07: 1 diamond = $0.01, 1 chip = $1.00).
    // fn_mint_chips_from_diamonds reads public.fn_ca_bridge_rate() (diamonds
    // per chip, from ca_bridge_rate). This route used to convert with a literal
    // 1/100 left over from the 2026-08-21 rate, so "mint 100 chips" spent 1
    // diamond and the server credited 0.01 chips. The route now asks the same
    // function the server uses, and refuses rather than guesses when it cannot.
    try {
      const callerClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        { global: { headers: { Authorization: `Bearer ${token}` } } }
      );

      const { data: rateData, error: rateErr } = await callerClient.rpc('fn_ca_bridge_rate');
      const diamondsPerChip = Number(rateData);
      if (rateErr || !Number.isSafeInteger(diamondsPerChip) || diamondsPerChip <= 0) {
        console.warn('[mint-chips] bridge rate unavailable:', rateErr?.message || rateData);
        return res.status(503).json({ success: false, error: 'The Chip Mint Rate Could Not Be Read. Nothing Was Minted' });
      }
      // amount is a whole number of chips (the contract floors it), so this is exact.
      const diamondsNeeded = amount * diamondsPerChip;

      const { data: mintRes, error: mintErr } = await callerClient.rpc(
        'fn_mint_chips_from_diamonds',
        { p_club_id: clubId, p_diamonds: diamondsNeeded }
      );

      if (mintErr) {
        console.warn('[mint-chips] diamond-mint RPC error:', mintErr);
        return res.status(500).json(safeErrorResponse(mintErr, 'Mint failed'));
      }
      if (!mintRes?.success) {
        return res.status(400).json({ success: false, error: mintRes?.error || 'Mint failed' });
      }

      await notifyClubAdmins(supabaseAdmin, {
        clubId, type: 'chips_minted',
        title: `${amount.toLocaleString()} Chips Minted`,
        message: `${amount.toLocaleString()} chips minted from ${diamondsNeeded.toLocaleString()} diamonds${notes ? ` - ${notes}` : ''}.`,
        data: { amount, diamonds: diamondsNeeded, diamondsPerChip },
        excludeUserId: user.id,
      }).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));

      logAudit(supabaseAdmin, {
        actionType: 'chips_minted', userId: user.id, clubId, amount, ip: extractIP(req),
        details: { diamondsSpent: diamondsNeeded, scope: mintRes.scope, notes },
      });

      return res.status(200).json({
        success: true,
        clubId,
        amount: mintRes.chips ?? amount,
        diamondsSpent: mintRes.diamonds_spent ?? diamondsNeeded,
        diamondsPerChip: mintRes.diamonds_per_chip ?? diamondsPerChip,
        scope: mintRes.scope,
        treasuryAfter: mintRes.club_pool_after ?? mintRes.union_bank_after ?? null,
      });
    } catch (err) {
      console.warn('[mint-chips]', err);
      return res.status(500).json(safeErrorResponse(err, 'Mint failed'));
    }

    /* The legacy free mint (mint_club_chips, straight into the pool with no
       journal declaration and no register row) used to sit here as an
       unreachable rollback reference. The function was CLOSED on 2026-09-04
       (chip standard, the Mint hardened: revoked from every role, registry
       row closed) and is dropped after seven days of silence, so the block
       is gone rather than pointing at a door that no longer opens. */

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
