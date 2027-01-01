/**
 * /api/cron/spin-sweep — the Spin reserve backstop, on a schedule
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * WHY THIS EXISTS
 *
 * Every Spin books three movements at settlement: the house rake to
 * rake_records, the players' contribution into the club's reserve pool, and
 * the prize back out of it. `fn_spin_settle_game` does all three atomically
 * and the engine retries it three times.
 *
 * When all three attempts fail, the game still RUNS and the players are still
 * PAID — what is lost is the ledger row. And a missing row throws nothing,
 * logs nothing on the database side and fails no assertion. It is an absence,
 * and nothing notices an absence. Three live spins ran unbooked within twenty
 * minutes of the 2026-08-20 cutover and were found only because someone
 * thought to query for the gap.
 *
 * `fn_spin_sweep_unbooked(mins)` is the backstop that settles anything that
 * slipped through. It is idempotent (settlement returns already_settled on a
 * second call), so running it on a schedule is free. Until now it only ran
 * when a human typed it, which makes it a fire extinguisher in a locked case.
 *
 * WHAT IT DOES
 *   1. Sweeps any spin from the last 30 minutes that settled without booking.
 *   2. Reads v_spin_reserve_health and reports anything an operator must act
 *      on: an unbooked game the sweep could NOT settle, a pool too thin to
 *      offer its ladder, a recorded shortfall, or a Spin that charged a fee it
 *      should never have charged.
 *
 * WHY A THIN POOL RETURNS 500
 *
 * Deliberate, and worth the explanation. A draining reserve throws no error:
 * the affordability gate simply stops offering the higher tiers and the
 * ladder quietly collapses toward 2x and 3x. Players feel that long before
 * any exception fires, and no other surface says a word about it. The cron
 * health dashboard is the one place anyone looks, so a green light beside a
 * pool that can no longer pay its own ladder would be a lie of exactly the
 * kind this endpoint exists to prevent. The response body always names which
 * condition tripped, so "sweep failed" is never confused with "seed the pool".
 *
 * Cadence: every 15 minutes, via Open Claw (CLAUDE.md section 11 — NOT
 * vercel.json). The 30-minute lookback deliberately overlaps two runs, so one
 * missed cycle still catches everything.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { createClient } from '@supabase/supabase-js';
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';

/** Overlaps two 15-minute cycles, so a skipped run loses nothing. */
/* 2026-08-30 spins audit: 30 minutes meant any spin left unbooked across a
   longer outage was stranded forever - migration
   20260823060000_settle_the_three_aged_out_spins is the proof it has
   happened. fn_spin_sweep_unbooked is idempotent (already-settled games
   return already_settled and cost nothing), so a wide window is free. */
const LOOKBACK_MINS = 14 * 24 * 60;

/**
 * The double-dealing forensic scan gets its own, much shorter window. See the
 * note at its call site: it is a self-join over hand_history, not an
 * idempotent settle, so the sweep's 14-day window made it time out every run.
 * Two hours is the most it reads. It used to read two hours on every run, so
 * each hand was read eight times, and in the evening the call met its 8 second
 * limit (December 28 and 30). A run now starts from the last check that
 * finished, less a margin, so a failed or missed run is made up by the next one.
 */
const DOUBLE_DEAL_LOOKBACK_MINS = 120;
/* A hand is saved when it ends. Two hands that overlap are saved no further
   apart than the longer one lasted: 188 seconds at most over 7,912 hands
   (December 31), with a save delay of at most 4 seconds. */
const DOUBLE_DEAL_MARGIN_MINS = 30;

/** Minutes to read: back to the last finished check and the margin, or the full window when that is not known. */
async function doubleDealLookbackMins(admin, nowMs) {
  const oldest = new Date(nowMs - DOUBLE_DEAL_LOOKBACK_MINS * 60_000).toISOString();
  const { data, error } = await admin
    .from('probe_heartbeats')
    .select('details')
    .eq('probe_name', 'spin-sweep')
    .gte('occurred_at', oldest)
    .not('details->>doubleDealCheckedAt', 'is', null)
    .order('occurred_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const last = error ? NaN : Date.parse(data?.details?.doubleDealCheckedAt ?? '');
  if (!Number.isFinite(last) || last > nowMs) return DOUBLE_DEAL_LOOKBACK_MINS;
  const mins = Math.ceil((nowMs - last) / 60_000) + DOUBLE_DEAL_MARGIN_MINS;
  return Math.min(mins, DOUBLE_DEAL_LOOKBACK_MINS);
}

/** A pool with no ledger movement for this long serves no Spin. */
const THIN_POOL_IN_USE_MS = 7 * 24 * 60 * 60 * 1000;

let _admin = null;
function getAdmin() {
  if (_admin) return _admin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  _admin = createClient(url, key, { auth: { persistSession: false } });
  return _admin;
}

export const config = { maxDuration: 60 };

async function handler(req, res) {
  if (!validateCronAuth(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.setHeader('Cache-Control', 'no-store');

  const admin = getAdmin();
  if (!admin) {
    return res.status(500).json({ status: 'unconfigured', error: 'Missing SUPABASE env vars' });
  }

  const started = Date.now();
  /* Collected from the first step, not declared halfway down, so the expire
     pass below can report a failure and an early return can still carry it. */
  const alerts = [];
  let expired = 0;
  let expiredChips = 0;
  let doubleDealCheckedAt = null;
  try {
    /* ── 0. EXPIRE SPINS THAT NEVER FILLED ────────────────────────────
     * A Spin is seat-first: you pay when you sit, and the game starts when
     * the third seat sells. Nothing bounded the wait in between, so a player
     * whose game never filled had their chips locked with no timeout and no
     * refund. Worst observed before this shipped: 76,648s - 21 HOURS, with
     * nine spins over six hours (all horse-seated, so no human had been hurt
     * yet - which is what kept it invisible, not what made it safe).
     *
     * fn_spin_expire_unfilled cancels through atomic_cancel_tournament, the
     * path trg_tournaments_cancel_must_refund demands and the only one that
     * actually pays the seated players back. It never touches a full-but-
     * unstarted game: that one is about to deal. Timeout lives in
     * spin_fill_policy (0 disables) so it is tunable without a deploy.
     *
     * IT RUNS FIRST, AND THAT ORDERING IS THE POINT. Placed after the
     * unbooked sweep and the health read - both of which `return 500` on
     * error - an unrelated RPC failure silently skipped the refund pass. The
     * one step here that gives players their money back must not be gated
     * behind two unrelated calls succeeding.
     *
     * Non-fatal in its own right: a failure becomes an alert and the pass
     * continues. */
    try {
      const { data: exp, error: expErr } = await admin.rpc('fn_spin_expire_unfilled', {
        p_limit: 50,
      });
      if (expErr) {
        alerts.push('expire_unfilled_failed');
      } else {
        expired = Number(exp?.expired || 0);
        expiredChips = Number(exp?.chips_refunded_estimate || 0);
        if (Number(exp?.failed || 0) > 0) {
          alerts.push(`EXPIRE_UNFILLED_PARTIAL:${exp.failed}`);
        }
      }
    } catch {
      alerts.push('expire_unfilled_failed');
    }

    // ── 1. Sweep ──────────────────────────────────────────────────────
    const { data: sweep, error: sweepErr } = await admin.rpc('fn_spin_sweep_unbooked', {
      p_lookback_mins: LOOKBACK_MINS,
    });
    if (sweepErr) {
      res.cronFailureReason = `sweep: ${sweepErr.message}`;
      return res.status(500).json({
        status: 'failed',
        stage: 'sweep',
        error: sweepErr.message,
        // The refund pass already ran; report it rather than losing it.
        expired_unfilled: expired,
        expired_chips_refunded: expiredChips,
        alerts,
        duration_ms: Date.now() - started,
      });
    }

    const settled = Number(sweep?.settled || 0);
    const failed = Number(sweep?.failed || 0);

    // ── 2. Health ─────────────────────────────────────────────────────
    // Read AFTER the sweep, so unbooked_24h reflects what is still
    // outstanding rather than what was outstanding a moment ago.
    // The 500x tier was retired on 2026-08-21 (migration 20260821g). Its
    // three columns — top_jackpot, need_for_500x, can_draw_500x — survive
    // on this view only because THIS select was the last thing reading
    // one, and a column cannot be dropped while a deployed client asks
    // for it: PostgREST answers the whole request 42703 and the operator
    // dashboard goes dark on a pool it was meant to be watching. That is
    // the 2026-08-21 dark-badge incident verbatim. The reader goes first,
    // this deploy publishes, and only then do the columns go.
    //
    // can_draw_500x was never READ here either — it rode in the select
    // and out again through `health: pools`, describing a tier no spin
    // can draw. Everything still listed below is either consumed by an
    // alert or shown to the operator.
    const { data: health, error: healthErr } = await admin
      .from('v_spin_reserve_health')
      .select(
        'club_id, club_name, balance, highest_stake, can_draw_100x, is_thin, shortfall_events, unbooked_24h, null_multiplier_24h, fee_violations_24h'
      )
      // 2026-12-07: only pools that have run a Spin or have something wrong.
      // PostgREST answers at most 1,000 rows and this view held 4,741, all but
      // three of them empty pools of retired certification clubs. Unfiltered,
      // the one pool players use could fall outside the page unread.
      .or(
        'spin_count.gt.0,shortfall_events.gt.0,unbooked_24h.gt.0,null_multiplier_24h.gt.0,fee_violations_24h.gt.0'
      );
    if (healthErr) {
      res.cronFailureReason = `health: ${healthErr.message}`;
      return res.status(500).json({
        status: 'failed',
        stage: 'health',
        error: healthErr.message,
        settled,
        failed,
        expired_unfilled: expired,
        expired_chips_refunded: expiredChips,
        alerts,
        duration_ms: Date.now() - started,
      });
    }

    const pools = health || [];
    // A pool is only thin for somebody if Spins still draw on it. A club that
    // joined a union or closed keeps its row at zero for ever, and paging on it
    // every run is how this alarm became noise nobody could act on.
    const thinCandidates = pools.filter((p) => p.is_thin);
    let thin = thinCandidates;
    if (thinCandidates.length > 0) {
      const inUse = await Promise.all(
        thinCandidates.map(async (p) => {
          const { data: recent, error: recentErr } = await admin
            .from('spin_reserve_ledger')
            .select('id')
            .eq('club_id', p.club_id)
            .gte('created_at', new Date(Date.now() - THIN_POOL_IN_USE_MS).toISOString())
            .limit(1);
          // An unreadable ledger keeps the alarm on.
          return Boolean(recentErr) || (recent || []).length > 0;
        })
      );
      thin = thinCandidates.filter((_, i) => inUse[i]);
    }
    const short = pools.filter((p) => Number(p.shortfall_events || 0) > 0);
    const stillUnbooked = pools.filter((p) => Number(p.unbooked_24h || 0) > 0);
    // A Spin that reached the felt with no multiplier means the draw never
    // happened for a game that actually ran. Three did on 2026-08-21
    // (dea62e98, a374cdd3, 78181713) and nothing noticed: the sweep
    // required spin_multiplier > 0 so it skipped them, and unbooked_24h
    // aged them out after a day. fn_spin_repair_missing_multiplier now
    // runs inside the sweep and reconstructs what it can; this alert is
    // for whatever it could not, and for the fact that it happened at all.
    const noDraw = pools.filter((p) => Number(p.null_multiplier_24h || 0) > 0);
    /**
     * A Spin that charged a fee.
     *
     * spinSpec.ts states the rule in capitals - the buy-in is the whole
     * charge, because the rake is engineered into the multiplier
     * distribution - and a fee on top makes the true edge 14.7% instead of
     * the advertised 7.87%. That much is a pricing bug.
     *
     * The reason it belongs HERE, in the reserve alarm, is worse than
     * pricing. Both `unbooked_24h` above and fn_spin_sweep_unbooked filter
     * on `buy_in_fee = 0`, so a fee-bearing Spin is skipped by the backstop
     * AND uncounted by the thing that exists to notice skipped games. The
     * one shape of broken game nothing could fix was the one shape nothing
     * could see: 2,116 of them accumulated before 2026-08-20 and not a
     * single alert fired.
     *
     * The exclusions stay - settling a game against economics it does not
     * match would be worse than leaving it alone. What changes is that the
     * exclusion is now loud. A NOT VALID check constraint on `tournaments`
     * should make this counter permanently zero; if it ever is not, either
     * the constraint was dropped or something is writing around it.
     */
    const feeCharged = pools.filter((p) => Number(p.fee_violations_24h || 0) > 0);

    if (failed > 0) alerts.push(`sweep_failed:${failed}`);
    if (stillUnbooked.length > 0) {
      alerts.push(`unbooked_remaining:${stillUnbooked.map((p) => p.club_name).join(',')}`);
    }
    if (thin.length > 0) alerts.push(`reserve_thin:${thin.map((p) => p.club_name).join(',')}`);
    if (short.length > 0) {
      alerts.push(`shortfall_recorded:${short.map((p) => p.club_name).join(',')}`);
    }
    if (noDraw.length > 0) {
      alerts.push(`spin_ran_with_no_draw:${noDraw.map((p) => p.club_name).join(',')}`);
    }
    if (feeCharged.length > 0) {
      alerts.push(
        `spin_charged_a_fee:${feeCharged
          .map((p) => `${p.club_name}(${Number(p.fee_violations_24h || 0)})`)
          .join(',')}`
      );
    }

    // ── 3. Split-brain tripwires (2026-08-21) ─────────────────────────
    // On 2026-08-20 23:48Z two engine instances dealt one table at once
    // and a HUMAN found it before any system did. Lease enforcement is
    // now on by default in the engine; these two checks make sure that
    // stays true and CATCH it if it ever fails anyway:
    //
    //  a) The engine's own lease diagnostics — the authoritative signal.
    //     enforced must be true, conflicts must be zero. Fetched with a
    //     cache-buster + no-store because engine /health has been served
    //     stale by CDN caching before (CA CLAUDE.md, hard-won traps).
    //  b) fn_detect_double_dealing — the forensic fingerprint in
    //     hand_history (two persisted hands on one table with genuinely
    //     overlapping play windows). The lease log is primary; this is
    //     the backstop that works even if the engine's own telemetry is
    //     the thing that broke.
    try {
      const hres = await fetch(`https://engine.smarter.poker/health?cb=${Date.now()}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      const engineHealth = hres.ok ? await hres.json() : null;
      const lease = engineHealth?.lease;
      if (!lease) {
        alerts.push('lease_diagnostics_missing');
      } else {
        if (lease.enforced !== true) alerts.push('lease_enforcement_off');
        if (Number(lease.conflictCount) > 0) {
          alerts.push(`lease_conflicts:${lease.conflictCount}`);
        }
      }
    } catch (err) {
      // Unreachable engine is its own page-worthy fact.
      alerts.push('engine_health_unreachable');
    }

    try {
      // NOT LOOKBACK_MINS (2026-08-31). The sweep's window was widened to 14
      // days because settlement is idempotent and a wide sweep costs nothing.
      // This scan is not free: fn_detect_double_dealing self-joins
      // hand_history on overlapping play windows, and at 14 days that is
      // millions of rows — it hits the statement timeout on every run, the
      // catch below files `double_deal_check_failed`, and the platform's only
      // forensic check for two engines dealing one table has been reporting
      // nothing but its own failure since the widening. Verified against
      // production: 20160 minutes times out, 60 minutes answers in under a
      // second.
      const checkStarted = Date.now();
      const { data: doubles, error: ddErr } = await admin.rpc('fn_detect_double_dealing', {
        p_lookback_mins: await doubleDealLookbackMins(admin, checkStarted),
      });
      // Only an answer moves the next run's start forward, never a failure.
      if (!ddErr && Array.isArray(doubles)) {
        doubleDealCheckedAt = new Date(checkStarted).toISOString();
      }
      if (ddErr) {
        // Name the failure. A bare flag is why a timeout read as "the check
        // ran and found nothing wrong" for as long as it did.
        alerts.push(`double_deal_check_failed:${ddErr.code || ddErr.message || 'unknown'}`);
      } else if (Array.isArray(doubles) && doubles.length > 0) {
        const tables = [...new Set(doubles.map((d) => d.table_id))];
        alerts.push(`DOUBLE_DEALING:${tables.join(',')}`);
      }
    } catch {
      alerts.push('double_deal_check_failed');
    }

    const payload = {
      // 2026-08-31: was 'attention', which violates
      // probe_heartbeats_status_check (ok/failed/partial only) — so the sweep
      // heartbeat silently failed exactly when it had something to say.
      status: alerts.length === 0 ? 'ok' : 'partial',
      settled,
      failed,
      expired_unfilled: expired,
      expired_chips_refunded: expiredChips,
      lookback_mins: LOOKBACK_MINS,
      pools: pools.length,
      alerts,
      health: pools,
      duration_ms: Date.now() - started,
    };

    // Heartbeat. The PostgREST builder is a thenable without .catch(), so
    // the returned { error } is read rather than a promise chain attached.
    const { error: heartbeatErr } = await admin.from('probe_heartbeats').insert({
      probe_name: 'spin-sweep',
      // The response and the heartbeat are one status. The 2026-08-31 repair
      // changed only the response; this literal kept being refused by
      // probe_heartbeats_status_check on every run that had an alert.
      status: payload.status,
      duration_ms: Date.now() - started,
      details: { settled, failed, expired, expiredChips, alerts, doubleDealCheckedAt },
    });
    if (heartbeatErr) {
      console.warn('[spin-sweep] heartbeat write failed:', heartbeatErr.message);
    }

    // The failure alert carries this. "http_500" alone left a canceled
    // double-deal check unread for four days (alerts 458870, 462438, 462485).
    if (alerts.length > 0) res.cronFailureReason = alerts.join('; ');
    // See the header: a condition needing a human is a red light, because
    // this dashboard is the only place anyone would see it.
    return res.status(alerts.length === 0 ? 200 : 500).json(payload);
  } catch (err) {
    res.cronFailureReason = err?.message;
    return res.status(500).json({ status: 'error', error: err?.message });
  }
}

export default withCronHealth('spin-sweep', handler);
