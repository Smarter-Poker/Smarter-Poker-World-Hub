/**
 * /api/cron/rakeback-period-settle — pay the rakeback that players earned
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * WHY THIS EXISTS (2026-08-31 heads-up audit, Phase 1)
 *
 * Open Claw has been firing this path on a schedule since the Wave 5 rollout
 * — `('/api/cron/rakeback-period-settle', dict(day_of_week='mon', hour=10,
 * minute=30))` in scripts/openclaw-cron-dispatcher.py. The handler it was
 * calling never existed. It was written for `smarter-poker-workers`, the repo
 * Phase 2B has not created yet, so every fire since has hit a 404 and
 * reported nothing: a scheduler pointed at an empty URL fails silently and
 * looks exactly like a scheduler doing its job.
 *
 * What that cost, measured on production the day this was written:
 *
 *     rakeback_periods    status=pending   2,456 rows   281,108.01 chips owed
 *                         oldest period    2026-07-20   (six weeks)
 *                         newest PAID      2026-08-23   (nothing for 8 days)
 *
 * The money is not lost — `apply_rakeback_player_stats` kept accruing it
 * correctly the whole time, and the settlement chain underneath
 * (settle_club_rakeback -> fn_close_settlement_period) has always worked when
 * a human called it. What was missing was the caller.
 *
 * WHAT IT DOES
 *
 * For every club with a pending period that has actually ENDED (period_end <
 * today — a period still running must not be settled early), calls
 * `settle_club_rakeback(club_id)`. That function is idempotent per club and
 * per period: it only picks up `status='pending'` rows, and closing one
 * stamps it paid, so a double fire pays nobody twice.
 *
 * It does NOT call fn_run_pending_rakeback_settlement, which looks like the
 * obvious entry point: that function gates on `auth.uid()` being an admin
 * profile, and a service-role cron has no auth.uid() at all.
 * settle_club_rakeback accepts the service role through fn_caller_is_engine(),
 * which is the sanctioned server-side path.
 *
 * SAFETY VALVE — DRY RUN
 *
 * `?dry=1` reports exactly what would be settled and pays nothing. The first
 * production run of a job that moves a quarter of a million chips should be a
 * dry run, and this endpoint makes that a query parameter rather than a code
 * change.
 *
 * MAX_CLUBS bounds one invocation so a backlog can never turn a cron tick
 * into a long transaction storm; the response reports what remains and the
 * next tick continues. Three clubs carry rakeback today, so this is headroom
 * rather than a limit.
 *
 * Cadence: Mondays 10:30 UTC via Open Claw (CLAUDE.md section 11 — NOT
 * vercel.json), 20 minutes after the Monday 10:10 auto-settlement fire so the
 * periods it closes are the ones settlement just finished feeding.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { createClient } from '@supabase/supabase-js';
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';

/** One tick settles at most this many clubs. Three carry rakeback today. */
const MAX_CLUBS = 50;

/**
 * The owner ruled on 2026-09-02 that weeks before 2026-09-07 held under a
 * union's own books are never settled: they were credited on the old basis that
 * treated the union as a club. Their 1,767 rows stay `pending` as the record,
 * and settle_club_rakeback refuses a union, so counting them as due failed this
 * job every Monday (alert 461772). A union row for a later week is not covered
 * by the ruling and still fails.
 */
const UNION_WEEKS_NEVER_SETTLED_THROUGH = '2026-09-06';

/**
 * The database pays each week itself (cron `union-weekly-rakeback-close`), one
 * book at a time, and answers `skipped` to anyone else while it works. On
 * 2026-12-28 it paid the last small clubs at 10:35 UTC; this job asked at 10:30
 * and called them a failure. A week that ended this many days ago or less is
 * still the close's to finish. An older one is not, and still fails.
 */
const CLOSE_MAY_STILL_BE_PAYING_DAYS = 2;
const CLOSE_IS_WORKING = new Set(['already_running', 'maintenance_window']);

let _admin = null;
function getAdmin() {
  if (_admin) return _admin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  _admin = createClient(url, key, { auth: { persistSession: false } });
  return _admin;
}

export const config = { maxDuration: 300 };

async function handler(req, res) {
  if (!validateCronAuth(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.setHeader('Cache-Control', 'no-store');

  const admin = getAdmin();
  if (!admin) {
    return res.status(500).json({ status: 'unconfigured', error: 'Missing SUPABASE env vars' });
  }

  const dryRun = req.query?.dry === '1' || req.query?.dry === 'true';
  const started = Date.now();
  const today = new Date().toISOString().slice(0, 10);

  try {
    // ── 1. What is owed, before we touch anything ────────────────────────
    // period_end < today is the same test settle_club_rakeback applies
    // internally; reporting on a different set than the one that settles is
    // how a job comes to claim work it did not do.
    // PAGED, because PostgREST caps a select at 1000 rows and silently
    // returns the first page. The first live dry run reported 1,000 periods
    // and 113,122.34 owed against a real backlog of 2,456 and 281,108.01 —
    // an under-report that would have looked like progress on every tick.
    const PAGE = 1000;
    const MAX_PAGES = 50; // 50k periods is far beyond any real backlog
    const pending = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data: chunk, error: pendErr } = await admin
        .from('rakeback_periods')
        .select('club_id, rakeback_amount, rakeback_earned, period_end')
        .eq('status', 'pending')
        .lt('period_end', today)
        .order('period_end', { ascending: true })
        .range(page * PAGE, page * PAGE + PAGE - 1);

      if (pendErr) {
        return res.status(500).json({
          status: 'failed',
          stage: 'read_pending',
          error: pendErr.message,
          duration_ms: Date.now() - started,
        });
      }
      pending.push(...(chunk || []));
      if (!chunk || chunk.length < PAGE) break;
    }

    const { data: unions, error: unionErr } = await admin
      .from('clubs')
      .select('id')
      .eq('is_union', true);
    if (unionErr) {
      return res.status(500).json({
        status: 'failed',
        stage: 'read_unions',
        error: unionErr.message,
        duration_ms: Date.now() - started,
      });
    }
    const unionIds = new Set((unions || []).map((u) => u.id));
    const rows = pending.filter(
      (r) => !(unionIds.has(r.club_id) && r.period_end <= UNION_WEEKS_NEVER_SETTLED_THROUGH)
    );
    const neverSettled = pending.length - rows.length;

    const clubs = [...new Set(rows.map((r) => r.club_id).filter(Boolean))];
    const owed = rows.reduce(
      (sum, r) => sum + Number(r.rakeback_amount ?? r.rakeback_earned ?? 0),
      0
    );

    if (rows.length === 0) {
      return res.status(200).json({
        status: 'ok',
        dry_run: dryRun,
        pending_periods: 0,
        never_settled_by_ruling: neverSettled,
        note: 'nothing due',
        duration_ms: Date.now() - started,
      });
    }

    if (dryRun) {
      return res.status(200).json({
        status: 'ok',
        dry_run: true,
        pending_periods: rows.length,
        pending_clubs: clubs.length,
        never_settled_by_ruling: neverSettled,
        estimated_payout: Math.round(owed * 100) / 100,
        oldest_period_end: rows.reduce(
          (min, r) => (!min || r.period_end < min ? r.period_end : min),
          null
        ),
        note: 'no money moved - re-run without ?dry=1 to settle',
        duration_ms: Date.now() - started,
      });
    }

    // ── 2. Settle, club by club ──────────────────────────────────────────
    // Per-club so one club's failure cannot abort the rest, and so the
    // response can name exactly which club refused and why.
    let periodsSettled = 0;
    let totalPayout = 0;
    const failures = [];

    // settle_club_rakeback became BOUNDED on 2026-09-07: at most 40 periods and
    // ~4 seconds per call. It had to be - the unbounded version could not finish
    // a 1,769-period backlog inside the 8s statement_timeout service_role
    // carries, so it was cancelled every Monday and had settled nothing since
    // 2026-08-20 while 443,513.92 sat owed to 1,005 players.
    //
    // A bound puts an obligation on the caller: DRAIN IN A LOOP. One call per
    // club, once a week, is 40 periods per club per week - and this job runs on
    // a weekly cron, so under-draining here is a seven-day wait, not a minute.
    // maxDuration is 300s and each RPC is its own statement well inside the 8s
    // ceiling, so the loop is bounded by a wall-clock deadline instead.
    const DEADLINE_MS = 240 * 1000; // leave headroom inside maxDuration 300
    const MAX_PASSES_PER_CLUB = 60; // 60 x 40 = 2,400 periods per club per tick
    const deferredReasons = {};
    let deferredTotal = 0;
    let ranOutOfTime = false;
    const closeIsPaying = new Set();

    for (const clubId of clubs.slice(0, MAX_CLUBS)) {
      for (let pass = 0; pass < MAX_PASSES_PER_CLUB; pass++) {
        if (Date.now() - started > DEADLINE_MS) {
          ranOutOfTime = true;
          break;
        }

        const { data, error } = await admin.rpc('settle_club_rakeback', { p_club_id: clubId });
        if (error) {
          failures.push({ club_id: clubId, error: error.message });
          break;
        }
        if (!data?.success) {
          failures.push({ club_id: clubId, error: data?.error || 'refused' });
          break;
        }

        if (data.skipped === true && CLOSE_IS_WORKING.has(data.reason)) {
          closeIsPaying.add(clubId);
          break;
        }

        const settledThisPass = Number(data.periods_settled || 0);
        periodsSettled += settledThisPass;
        totalPayout += Number(data.total_payout || 0);
        deferredTotal += Number(data.deferred || 0);
        for (const [reason, n] of Object.entries(data.deferred_reasons || {})) {
          deferredReasons[reason] = (deferredReasons[reason] || 0) + Number(n || 0);
        }

        // Drained, or this pass could move nothing. The batch orders
        // least-refused first, so a pass that settles zero has already looked
        // past everything it was going to skip.
        if (Number(data.periods_remaining || 0) === 0) break;
        if (settledThisPass === 0) break;
      }
      if (ranOutOfTime) break;
    }

    // ── 3. What is left ──────────────────────────────────────────────────
    const { count: stillPending, error: remainingErr } = await admin
      .from('rakeback_periods')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
      .lt('period_end', today);
    if (remainingErr) {
      return res.status(500).json({
        status: 'failed',
        stage: 'read_remaining',
        periods_settled: periodsSettled,
        failures,
        error: remainingErr.message,
        duration_ms: Date.now() - started,
      });
    }
    const remaining = Math.max(0, (stillPending ?? 0) - neverSettled);

    // A club that refuses settlement is money still owed to real players, so
    // it is an operator-visible failure, not a line in a log nobody reads.
    //
    // AND SO IS A BACKLOG THIS TICK DID NOT FINISH. Before 2026-09-07 this
    // returned status:'ok' with periods_remaining in the thousands, because the
    // only thing it looked at was `failures`. A job that leaves money owed and
    // reports success is the exact failure this whole endpoint exists to end:
    // the next tick is a WEEK away. Anything still owed that is not merely
    // waiting for a club to be funded is now a 500.
    const unfinished = remaining > 0;
    const blockedOnFunding =
      (deferredReasons.insufficient_club_treasury || 0) +
      (deferredReasons.no_membership_at_earning_club || 0);
    // Deferrals with a durable cause are reported, not paged on - a club with
    // an empty treasury is not something another tick fixes.
    // Left to the weekly close, which is paying them now and alerts by itself
    // when it cannot (union_accounting_scheduler, weekly_club_accounting).
    const newestWeek = new Date(started - CLOSE_MAY_STILL_BE_PAYING_DAYS * 86400000)
      .toISOString()
      .slice(0, 10);
    // Read again, never taken from the opening list: the close may have paid those
    // periods since, and subtracting them anyway would hide an older unpaid week.
    let leftToTheClose = 0;
    if (closeIsPaying.size > 0) {
      const { count, error } = await admin
        .from('rakeback_periods')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')
        .in('club_id', [...closeIsPaying])
        .gte('period_end', newestWeek)
        .lt('period_end', today);
      if (error) {
        return res.status(500).json({
          status: 'failed',
          stage: 'read_left_to_close',
          periods_settled: periodsSettled,
          failures,
          error: error.message,
          duration_ms: Date.now() - started,
        });
      }
      leftToTheClose = count ?? 0;
    }
    const actionable = remaining > blockedOnFunding + leftToTheClose;
    const status = failures.length > 0 || actionable ? 500 : 200;

    return res.status(status).json({
      status:
        failures.length > 0
          ? 'partial'
          : !unfinished
            ? 'ok'
            : actionable || leftToTheClose === 0
              ? 'incomplete'
              : 'weekly_close_running',
      dry_run: false,
      clubs_processed: Math.min(clubs.length, MAX_CLUBS),
      periods_settled: periodsSettled,
      total_payout: Math.round(totalPayout * 100) / 100,
      periods_remaining: remaining,
      never_settled_by_ruling: neverSettled,
      left_to_weekly_close: leftToTheClose,
      deferred: deferredTotal,
      deferred_reasons: deferredReasons,
      ran_out_of_time: ranOutOfTime,
      failures,
      duration_ms: Date.now() - started,
    });
  } catch (err) {
    return res.status(500).json({
      status: 'failed',
      error: err?.message || String(err),
      duration_ms: Date.now() - started,
    });
  }
}

export default withCronHealth('rakeback-period-settle', handler);
