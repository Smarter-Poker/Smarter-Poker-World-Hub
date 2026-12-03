/**
 * GET / POST /api/cron/academy-retention-nudges
 * ===========================================================================
 * Daily retention nudge cron for Zero-To-Hero Poker Academy.
 *
 * Auth:
 *   - Strict fail-closed CRON_SECRET via validateCronAuth(req) (401/500).
 *
 * Behavior:
 *   - Supports ?dryRun=1 (or ?dry=1) for safe dry-run verification.
 *   - Queries public.academy_enrollments (bounded .limit(500)) for learners
 *     with streak_days >= 1 whose last_activity_date is yesterday (America/Chicago).
 *   - Queries public.academy_review_queue (bounded .limit(500)) for learners
 *     with due Mistake Vault cards (mastered_at IS NULL AND next_review_at <= now()).
 *   - Deduplicates by user_id, builds concise nudge payloads, checks same-day
 *     dedup against public.notifications, and delivers via canonical notify()
 *     (which inserts into public.notifications and dispatches push).
 * ===========================================================================
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { notify } from '../../../src/lib/notify';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';

const MAX_SCAN_ROWS = 500;
const ACADEMY_HREF = '/hub/training/academy';
const NUDGE_SOURCE = 'academy_retention_nudges';

function chicagoDateString(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function shiftIsoDate(isoDate, deltaDays) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function isMissingRelationError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return code === '42P01' || /does not exist|relation .* not found/i.test(msg);
}

export function buildAcademyRetentionNudges(streakRows, dueRows) {
  const byUser = new Map();

  for (const row of Array.isArray(streakRows) ? streakRows : []) {
    const userId = typeof row?.user_id === 'string' ? row.user_id.trim() : '';
    const streakDays = Math.max(0, Number(row?.streak_days || 0));
    if (!userId || streakDays < 1) continue;
    const entry = byUser.get(userId) || { userId, streakDays: 0, dueCount: 0 };
    entry.streakDays = Math.max(entry.streakDays, streakDays);
    byUser.set(userId, entry);
  }

  for (const row of Array.isArray(dueRows) ? dueRows : []) {
    const userId = typeof row?.user_id === 'string' ? row.user_id.trim() : '';
    if (!userId) continue;
    const entry = byUser.get(userId) || { userId, streakDays: 0, dueCount: 0 };
    entry.dueCount += 1;
    byUser.set(userId, entry);
  }

  const nudges = [];
  for (const entry of byUser.values()) {
    const hasStreak = entry.streakDays >= 1;
    const hasDue = entry.dueCount >= 1;
    if (!hasStreak && !hasDue) continue;

    let title = '';
    let body = '';
    if (hasStreak && hasDue) {
      title = `Protect Your ${countLabel(entry.streakDays, 'Day')} Poker Academy Streak`;
      body = `Complete 1 Quick Lesson Or Clear ${countLabel(entry.dueCount, 'Due Mistake Vault Card')} Today To Keep Your Streak Alive.`;
    } else if (hasStreak) {
      title = `Keep Your ${countLabel(entry.streakDays, 'Day')} Poker Academy Streak Alive`;
      body = 'Finish 1 Micro-Lesson Or Interactive Lab Before Midnight To Extend Your Streak.';
    } else {
      title = `${countLabel(entry.dueCount, 'Mistake Vault Review')} Ready In Poker Academy`;
      body = 'Lock In Your Poker Fundamentals With A 2-Minute Spaced-Repetition Warmup.';
    }

    nudges.push({
      userId: entry.userId,
      streakDays: entry.streakDays,
      dueCount: entry.dueCount,
      title,
      body,
      href: ACADEMY_HREF,
    });
  }

  return nudges;
}

async function fetchAlreadyNudgedToday(supabase, userIds, todayDate) {
  const already = new Set();
  if (!userIds.length) return already;
  const lookbackIso = new Date(Date.now() - 24 * 3600_000).toISOString();
  const BATCH = 100;

  for (let i = 0; i < userIds.length; i += BATCH) {
    const slice = userIds.slice(i, i + BATCH);
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('user_id, data')
        .eq('type', 'training')
        .in('user_id', slice)
        .gte('created_at', lookbackIso)
        .limit(500);

      if (error || !Array.isArray(data)) continue;
      for (const row of data) {
        if (
          row?.user_id &&
          row?.data?.source === NUDGE_SOURCE &&
          row?.data?.date === todayDate
        ) {
          already.add(row.user_id);
        }
      }
    } catch {
      // Non-blocking dedup check
    }
  }
  return already;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    if (!validateCronAuth(req)) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
  } catch {
    return res.status(500).json({ success: false, error: 'Cron authentication is not configured' });
  }

  const dryRun =
    req.query?.dryRun === '1' ||
    req.query?.dryRun === 'true' ||
    req.query?.dry === '1';

  const now = new Date();
  const nowIso = now.toISOString();
  const todayDate = chicagoDateString(now);
  const yesterdayDate = shiftIsoDate(todayDate, -1);

  try {
    const supabase = getServiceSupabase();
    const warnings = [];

    const [streakRes, dueRes] = await Promise.all([
      supabase
        .from('academy_enrollments')
        .select('user_id, streak_days, last_activity_date')
        .gte('streak_days', 1)
        .eq('last_activity_date', yesterdayDate)
        .limit(MAX_SCAN_ROWS),
      supabase
        .from('academy_review_queue')
        .select('user_id, question_id, next_review_at')
        .is('mastered_at', null)
        .lte('next_review_at', nowIso)
        .limit(MAX_SCAN_ROWS),
    ]);

    let streakRows = [];
    if (streakRes.error) {
      if (isMissingRelationError(streakRes.error)) {
        warnings.push('academy_enrollments table not yet migrated');
      } else {
        throw streakRes.error;
      }
    } else {
      streakRows = streakRes.data || [];
    }

    let dueRows = [];
    if (dueRes.error) {
      if (isMissingRelationError(dueRes.error)) {
        warnings.push('academy_review_queue table not yet migrated');
      } else {
        throw dueRes.error;
      }
    } else {
      dueRows = dueRes.data || [];
    }

    const nudges = buildAcademyRetentionNudges(streakRows, dueRows);

    if (dryRun || nudges.length === 0) {
      return res.status(200).json({
        success: true,
        dryRun,
        date: todayDate,
        yesterday: yesterdayDate,
        scanned: {
          streakAtRiskRows: streakRows.length,
          dueReviewRows: dueRows.length,
        },
        candidates: nudges.length,
        sent: 0,
        skippedAlreadyNudged: 0,
        errors: 0,
        warnings,
        ...(dryRun
          ? {
              preview: nudges.slice(0, 20).map((n) => ({
                title: n.title,
                body: n.body,
                href: n.href,
                streakDays: n.streakDays,
                dueCount: n.dueCount,
              })),
            }
          : {}),
      });
    }

    const alreadyNudged = await fetchAlreadyNudgedToday(
      supabase,
      nudges.map((n) => n.userId),
      todayDate
    );

    let sent = 0;
    let skippedAlreadyNudged = 0;
    let errors = 0;

    for (const nudge of nudges) {
      if (alreadyNudged.has(nudge.userId)) {
        skippedAlreadyNudged += 1;
        continue;
      }

      try {
        const result = await notify(supabase, {
          userId: nudge.userId,
          type: 'training',
          title: nudge.title,
          body: nudge.body,
          url: nudge.href,
          data: {
            source: NUDGE_SOURCE,
            date: todayDate,
            streak_days: nudge.streakDays,
            due_cards: nudge.dueCount,
          },
          tag: `academy-retention-${todayDate}`,
          withPush: true,
        });

        if (result?.ok) {
          sent += 1;
        } else {
          errors += 1;
        }
      } catch (innerErr) {
        try {
          reportApiError(innerErr, req);
        } catch (_) {}
        errors += 1;
      }
    }

    return res.status(200).json({
      success: true,
      dryRun: false,
      date: todayDate,
      yesterday: yesterdayDate,
      scanned: {
        streakAtRiskRows: streakRows.length,
        dueReviewRows: dueRows.length,
      },
      candidates: nudges.length,
      sent,
      skippedAlreadyNudged,
      errors,
      warnings,
    });
  } catch (err) {
    try {
      reportApiError(err, req);
    } catch (_) {}
    console.warn('[academy-retention-nudges] Error:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Failed to process academy retention nudges' });
  }
}

export default withCronHealth('academy-retention-nudges', handler);
