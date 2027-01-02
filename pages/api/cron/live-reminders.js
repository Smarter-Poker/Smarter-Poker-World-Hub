/**
 * GET /api/cron/live-reminders
 * Sends reminder notifications for scheduled lives starting in the next 15 minutes.
 * Runs every 5 minutes via Open Claw dispatcher.
 *
 * `?mode=micro-tasks` is the evening Micro Task reminder run instead, on its own
 * two Open Claw times (src/lib/offerwall/taskReminders.mjs). It is a mode here
 * because CLAUDE.md section 11 allows no new cron route. `&dry=1` only counts.
 *
 * Flow:
 *  1. Query scheduled_lives WHERE scheduled_at is between NOW and NOW + 15 min
 *  2. For each, get broadcaster's followers
 *  3. Insert reminder notifications (respecting live_notifications pref)
 *  4. Mark the scheduled live as "reminded" to prevent duplicates
 */
import { createClient } from '@supabase/supabase-js';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { notify } from '../../../src/lib/notify';
import { runTaskReminders } from '../../../src/lib/offerwall/taskReminders.mjs';
import { runComebackNudges } from '../../../src/lib/offerwall/comebackNudges.mjs';
import { runReplyProbe } from '../../../src/lib/growth/replyProbe.mjs';
import { sendApprovedLetters } from '../../../src/lib/growth/outreachLetters.server.mjs';
import * as growthLifecycle from '../../../src/lib/growth/growthEventLifecycle.server.mjs';
import {
  ALLOWED_SOCIAL_SOURCE_KINDS,
  buildGovernanceSafeSocialDraft,
  buildPersonalizedStartAssetPath,
  detectEventMonthAndAnniversary,
  detectSocialLeadUrgency,
  draftLeadMessages,
  extractGeoFromPokerText,
  generateRefCode,
  isNonPokerHarvestNoise,
  scoreSocialLead,
  serializeSocialLeadMeta,
  toDbSocialSourceKind,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

export const config = { maxDuration: 60 };

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function handler(req, res) {
  // SECURITY: a missing CRON_SECRET is a server misconfiguration, not a grant.
  // This previously FAILED OPEN: with CRON_SECRET unset the comparison below
  // was `undefined !== undefined` → false, so a request carrying no
  // Authorization header at all passed the gate and any caller could fan out
  // reminder notifications to every follower on the platform.
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.warn('[live-reminders] CRON_SECRET is not configured - rejecting request');
    return res.status(500).json({ error: 'Server misconfigured' });
  }

  // Header only, constant time (2026-12-08, review F6.9).
  if (!authorizedAlert(req, cronSecret)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    // BUG-FIX-DEEP-AUDIT-R2 LR-1: at the top of every tick, cull
    // scheduled_lives rows whose scheduled_at is more than 24h in the
    // past. They never made it onto the reminder window (the cron only
    // looks at `[now, now+15min]`) but they accumulate in the table
    // and clutter `/api/live/schedule` GETs for the broadcaster (and
    // any pre-`gte(now())`-filter consumer). One RPC, no per-row work,
    // so it's safe to run on every 5-minute tick.
    try {
      const { error: cleanupErr } = await supabase.rpc('fn_cleanup_stale_scheduled_lives');
      if (cleanupErr) {
        console.warn('[live-reminders] cleanup_stale_scheduled_lives:', cleanupErr.message);
      }
    } catch (cleanupThrow) {
      console.warn(
        '[live-reminders] cleanup_stale_scheduled_lives threw:',
        cleanupThrow?.message || cleanupThrow
      );
    }

    const now = new Date();
    const fifteenMinLater = new Date(now.getTime() + 15 * 60 * 1000);

    // Get scheduled lives starting soon that haven't been reminded
    const { data: upcoming, error } = await supabase
      .from('scheduled_lives')
      .select('id, broadcaster_id, title, scheduled_at')
      .gte('scheduled_at', now.toISOString())
      .lte('scheduled_at', fifteenMinLater.toISOString())
      .is('reminded_at', null);

    if (error) throw error;
    if (!upcoming?.length) {
      return res.json({ success: true, reminded: 0 });
    }

    let totalNotified = 0;

    for (const sched of upcoming) {
      // STREAM-POLISH-R3 REMINDER-1: atomic claim BEFORE sending.
      // Previously we sent notifications then updated reminded_at;
      // a concurrent cron tick (or a retry after a partial failure)
      // could both see reminded_at IS NULL and both fire the
      // inserts — duplicate 'starting soon' notifications.
      //
      // Now: claim the row via WHERE reminded_at IS NULL. If
      // .select() returns 0 rows, another tick already grabbed it;
      // skip this schedule. If 1 row, we own the send.
      const { data: claimed, error: claimErr } = await supabase
        .from('scheduled_lives')
        .update({ reminded_at: now.toISOString() })
        .eq('id', sched.id)
        .is('reminded_at', null)
        .select('id');
      if (claimErr) {
        console.warn('[live-reminders] claim failed for', sched.id, claimErr.message);
        continue;
      }
      if (!claimed || claimed.length === 0) {
        // Another tick already claimed this schedule — skip.
        continue;
      }

      // Get broadcaster display name
      const { data: profile } = await supabase
        .from('profiles')
        .select('username, display_name')
        .eq('id', sched.broadcaster_id)
        .maybeSingle();

      const displayName = profile?.username || profile?.display_name || 'Someone you follow';

      // Get followers
      const { data: followers } = await supabase
        .from('social_follows')
        .select('follower_id')
        .eq('following_id', sched.broadcaster_id);

      if (!followers?.length) continue;

      // Check preferences
      const followerIds = followers.map((f) => f.follower_id);
      const { data: prefs } = await supabase
        .from('user_notification_preferences')
        .select('user_id, live_notifications')
        .in('user_id', followerIds);

      const prefMap = {};
      (prefs || []).forEach((p) => {
        prefMap[p.user_id] = p.live_notifications;
      });
      const eligible = followers.filter((f) => prefMap[f.follower_id] !== false);

      if (!eligible.length) continue;

      // Calculate minutes until stream
      const minutesUntil = Math.round((new Date(sched.scheduled_at) - now) / 60000);

      // STREAM-POLISH-R3 REMINDER-2: include scheduled_live_id in
      // data so clients can dedup + deep-link to the specific live.
      const notifications = eligible.map((f) => ({
        user_id: f.follower_id,
        type: 'live_reminder',
        title: 'Starting Soon',
        message: `${displayName} goes live in ${minutesUntil} minutes: ${sched.title || 'Live Stream'}`,
        link: `/hub/lives`,
        actor_id: sched.broadcaster_id,
        read: false,
        data: { scheduled_live_id: sched.id, broadcaster_id: sched.broadcaster_id },
      }));

      const CHUNK = 50;
      for (let i = 0; i < notifications.length; i += CHUNK) {
        const { data: insNotifs, error: err_notifications_1bjhx } = await supabase
          .from('notifications')
          .insert(notifications.slice(i, i + CHUNK))
          .select('id');
        if (err_notifications_1bjhx) {
          void insNotifs;
          console.warn('[Supabase] Silent mutation failed in notifications:', err_notifications_1bjhx.message);
        }
      }

      totalNotified += eligible.length;
    }

    return res.json({
      success: true,
      schedules_processed: upcoming.length,
      reminded: totalNotified,
    });
  } catch (err) {
    console.warn('[live-reminders] error:', err.message);
    return res.status(500).json({ error: err.message });
  }
}

async function microTaskHandler(req, res) {
  // Header only, constant time; an unset CRON_SECRET refuses everyone.
  if (!authorizedAlert(req, process.env.CRON_SECRET)) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const dryRun = req.query?.dry === '1';
    const summary = await runTaskReminders(supabase, { notify, dryRun, deadline: Date.now() + 40_000 });
    const comeback = await runComebackNudges(supabase, { notify, dryRun, deadline: Date.now() + 50_000 });
    const ok = summary.ok && comeback.ok;
    return res.status(ok ? 200 : 500).json({ success: ok, ...summary, comeback });
  } catch (err) {
    console.error('[micro-task-reminders]', err?.message || err);
    return res.status(500).json({ success: false, error: String(err?.message || err) });
  }
}

async function recordGrowthCronModeTelemetry(
  cronName,
  { status = 'success', durationMs = 0, errorMessage = null, metadata = {} } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') return;
  try {
    const recordedAt = metadata?.recordedAt || new Date().toISOString();
    const safeDurationMs = Math.max(0, Math.round(Number(durationMs) || 0));
    const q = supabase.from('cron_health_log');
    if (!q || typeof q.upsert !== 'function') return;
    const ups = q.upsert(
      {
        cron_name: cronName,
        last_run_at: recordedAt,
        last_status: status === 'error' ? 'error' : 'success',
        last_duration_ms: safeDurationMs,
        error_message: errorMessage ? String(errorMessage).slice(0, 500) : null,
        metadata: {
          ...metadata,
          recordedAt,
          durationMs: safeDurationMs,
        },
      },
      { onConflict: 'cron_name' }
    );
    const op = ups && typeof ups.select === 'function' ? ups.select('cron_name') : ups;
    await Promise.resolve(op).catch(() => null);
  } catch {
    /* fail-open cron_health_log metadata writer */
  }
}

async function growthEventRemindersHandler(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return res.status(500).json({ error: 'Server Misconfigured' });
  }
  if (!authorizedAlert(req, cronSecret)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.method && req.method !== 'GET') {
    if (typeof res?.setHeader === 'function') res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const startedMs = Date.now();
  try {
    const dryRun = req.query?.dry === '1';
    if (!dryRun) await sendApprovedLetters(supabase).catch(() => null);
    const hasOutreachRunner =
      typeof growthLifecycle.runAutonomousLeadOutreachAndFollowups === 'function';
    const microScrapeRunner =
      typeof growthLifecycle.runMicroBatchLeadScraper === 'function'
        ? growthLifecycle.runMicroBatchLeadScraper
        : typeof growthLifecycle.runAutonomousLeadScraper === 'function'
          ? growthLifecycle.runAutonomousLeadScraper
          : typeof growthLifecycle.runAutonomousMultiSourceLeadScraper === 'function'
            ? growthLifecycle.runAutonomousMultiSourceLeadScraper
            : null;
    const summary = await growthLifecycle.runGrowthEventLifecycle(supabase, {
      dryRun,
      skipAutonomousOutreach: hasOutreachRunner,
    });
    let microScrapeSummary = null;
    if (microScrapeRunner) {
      const microDeadlineMs = Math.min(18_000, Math.max(5_000, 44_000 - (Date.now() - startedMs)));
      microScrapeSummary = await microScrapeRunner(supabase, {
        dryRun,
        deadlineMs: microDeadlineMs,
        missingWebsiteBatchSize: 3,
        // 211 casinos had never been read on 2026-12-31: at 6 a run they waited behind every club.
        venueBatchSize: 16,
        venueBackfillBatchSize: 8,
        domainSearchBatchSize: 4,
        bounceRescueBatchSize: 3,
        seriesBatchSize: 4,
        tourRegistryBatchSize: 3,
        socialBatchSize: 5,
        proPublicaBatchSize: 2,
        webDiscoveryBatchSize: 3,
        barNetworkSupplierBatchSize: 2,
      }).catch(() => null);
    }
    let outreachSummary = summary.autonomousOutreach || null;
    if (hasOutreachRunner) {
      outreachSummary = await growthLifecycle
        .runAutonomousLeadOutreachAndFollowups(supabase, { dryRun })
        .catch(() => summary.autonomousOutreach || null);
    }
    if (!dryRun && typeof growthLifecycle.runClubJaqk24x7FloorHeartbeatFromHub === 'function') {
      const jaqkStartedMs = Date.now();
      const jaqkSummary = await growthLifecycle
        .runClubJaqk24x7FloorHeartbeatFromHub(supabase)
        .catch((err) => ({ ok: false, error: String(err?.message || err) }));
      const jaqkDurationMs = Math.max(0, Date.now() - jaqkStartedMs);
      await recordGrowthCronModeTelemetry('jaqk-demo-heartbeat', {
        status: jaqkSummary?.ok ? 'success' : 'error',
        durationMs: jaqkDurationMs,
        errorMessage: jaqkSummary?.ok ? null : jaqkSummary?.error || 'jaqk_heartbeat_failed',
        metadata: {
          mode: 'growth-events',
          recordedAt: new Date().toISOString(),
          durationMs: jaqkDurationMs,
          venueId: jaqkSummary?.venueId || 1996,
          runningCashGames: Number(
            jaqkSummary?.runningCashGamesCount ?? jaqkSummary?.runningCashGames ?? 0
          ),
          waitlistCount: Number(
            jaqkSummary?.activeWaitlistCount ?? jaqkSummary?.waitlistCount ?? 0
          ),
          tournamentsMaintained: Number(
            jaqkSummary?.tournamentsMaintained ?? jaqkSummary?.runningTournamentsCount ?? 0
          ),
        },
      });
    }
    const autoTouch1SentCount = Number(outreachSummary?.touch1SentCount || 0);
    const autoTouch2SentCount = Number(outreachSummary?.touch2SentCount || 0);
    const autoTouch3SentCount = Number(outreachSummary?.touch3SentCount || 0);
    const demoFollowupSentCount = Number(outreachSummary?.demoFollowupSentCount || 0);
    const clickedFollowupSentCount = Number(outreachSummary?.clickedFollowupSentCount || 0);
    const resurrection60dSentCount = Number(outreachSummary?.resurrection60dSentCount || 0);
    const dormantReactivationsSent = Number(summary.dormantReactivationsSent || 0);
    const recoveredStrandedDraftsCount = Number(
      summary.recoveredStrandedDraftsCount ?? summary.strandedDraftRecovery?.recoveredCount ?? 0
    );
    const microScrapeScannedCount = Number(microScrapeSummary?.totalScanned || 0);
    const microScrapeEmailsExtracted = Number(microScrapeSummary?.totalEmailsExtracted || 0);
    const microScrapeQueuedCount = Number(microScrapeSummary?.totalQueuedForOutreach || 0);
    const microScrapeBounceRescuedCount = Number(microScrapeSummary?.bounceRescuedCount || 0);
    const durationMs = Math.max(0, Date.now() - startedMs);
    const recordedAt = new Date().toISOString();
    if (!dryRun) {
      await recordGrowthCronModeTelemetry('growth-event-reminders', {
        status: summary.ok ? 'success' : 'error',
        durationMs,
        errorMessage: summary.ok ? null : summary.error || 'lifecycle_failed',
        metadata: {
          mode: 'growth-events',
          dryRun,
          recordedAt,
          durationMs,
          heldQuietHours: Boolean(summary.heldQuietHours),
          rollcallCandidates: Number(summary.rollcallCandidates || 0),
          rollcallEmailsSent: Number(summary.rollcallEmailsSent || 0),
          rollcallSmsSent: Number(summary.rollcallSmsSent || 0),
          recapCandidates: Number(summary.recapCandidates || 0),
          recapEmailsSent: Number(summary.recapEmailsSent || 0),
          step1RecoveryCandidates: Number(summary.step1RecoveryCandidates || 0),
          step1RecoveryNudgesSent: Number(summary.step1RecoveryNudgesSent || 0),
          nurtureD2EmailsSent: Number(summary.nurtureD2EmailsSent || 0),
          nurtureD7EmailsSent: Number(summary.nurtureD7EmailsSent || 0),
          guestRecapEmailsSent: Number(summary.guestRecapEmailsSent || 0),
          dormantReactivationsSent,
          recoveredStrandedDraftsCount,
          autoTouch1SentCount,
          autoTouch2SentCount,
          autoTouch3SentCount,
          demoFollowupSentCount,
          clickedFollowupSentCount,
          resurrection60dSentCount,
          activationAutopilot: summary.activationAutopilot || null,
          scheduledDigestCheck: summary.scheduledDigestCheck || null,
          microScrapeScannedCount,
          microScrapeEmailsExtracted,
          microScrapeQueuedCount,
          microScrapeBounceRescuedCount,
        },
      });
    }
    return res.status(summary.ok ? 200 : 500).json({
      success: summary.ok,
      ...summary,
      ...(microScrapeSummary ? { microScrape: microScrapeSummary } : {}),
      ...(outreachSummary ? { autonomousOutreach: outreachSummary } : {}),
      dormantReactivationsSent,
      recoveredStrandedDraftsCount,
      autoTouch1SentCount,
      autoTouch2SentCount,
      autoTouch3SentCount,
      demoFollowupSentCount,
      clickedFollowupSentCount,
      resurrection60dSentCount,
      microScrapeScannedCount,
      microScrapeEmailsExtracted,
      microScrapeQueuedCount,
      microScrapeBounceRescuedCount,
    });
  } catch (err) {
    console.error('[growth-event-reminders]', err?.message || err);
    return res.status(500).json({ success: false, error: String(err?.message || err) });
  }
}

async function growthHarvesterHandler(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return res.status(500).json({ error: 'Server Misconfigured' });
  }
  if (!authorizedAlert(req, cronSecret)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.method && req.method !== 'GET') {
    if (typeof res?.setHeader === 'function') res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const startedMs = Date.now();
  try {
    const dry = req.query?.dry === '1';
    const summary = await growthLifecycle.runHourlyPublicLeadHarvesterAndDigest(supabase, { dry });
    const durationMs = Math.max(0, Date.now() - startedMs);
    const recordedAt = new Date().toISOString();
    const tourRegistry =
      summary.autonomousScrape?.tourRegistry ??
      summary.autonomousScrape?.pokerTourRegistry ??
      null;
    const barNetworksAndSuppliers =
      summary.autonomousScrape?.barNetworksAndSuppliers ??
      summary.autonomousScrape?.barLeagueNetworksAndSuppliers ??
      null;
    const facebookRescuedCount = Number(
      summary.autonomousScrape?.facebookRescuedCount ??
        summary.autonomousScrape?.facebookRescue?.rescuedCount ??
        summary.autonomousScrape?.venues?.facebookRescuedCount ??
        0
    );
    const healedCorruptedWebsitesCount = Number(
      summary.autonomousScrape?.healedWebsitesCount ??
        summary.autonomousScrape?.healedCorruptedWebsitesCount ??
        summary.autonomousScrape?.websiteHealth?.healedCount ??
        summary.autonomousScrape?.venues?.healedWebsitesCount ??
        summary.autonomousScrape?.venues?.healedCorruptedWebsitesCount ??
        0
    );
    const pdfEmailsExtractedCount = Number(
      summary.autonomousScrape?.pdfEmailsExtractedCount ??
        summary.autonomousScrape?.venues?.pdfEmailsExtractedCount ??
        summary.autonomousScrape?.series?.pdfEmailsExtractedCount ??
        0
    );
    const domainSearchRescuedCount = Number(
      summary.autonomousScrape?.domainSearchRescuedCount ??
        summary.autonomousScrape?.domainSearchRescue?.rescuedCount ??
        summary.autonomousScrape?.venues?.domainSearchRescuedCount ??
        0
    );
    const bounceRescuedCount = Number(
      summary.autonomousScrape?.bounceRescuedCount ??
        summary.autonomousScrape?.bounceRescue?.rescuedCount ??
        0
    );
    const contactPacketsPreparedCount = Number(
      summary.autonomousScrape?.contactPacketsPreparedCount ??
        summary.autonomousScrape?.domainSearch?.contactPacketsPreparedCount ??
        0
    );
    const autoTouch3SentCount = Number(
      summary.autonomousOutreach?.touch3SentCount || 0
    );
    const deliverabilityCircuitState =
      summary.autonomousOutreach?.deliverabilityCircuit?.state ||
      (summary.autonomousOutreach?.pausedByCircuitBreaker ? 'paused_high_bounce' : 'healthy');
    const demoFollowupSentCount = Number(
      summary.autonomousOutreach?.demoFollowupSentCount || 0
    );
    const clickedFollowupSentCount = Number(
      summary.autonomousOutreach?.clickedFollowupSentCount || 0
    );
    const freshCandidatesCount = Number(summary.freshCandidatesCount || 0);
    const insertedSocialCount = Number(summary.insertedSocialCount || 0);
    const upsertError = summary.upsertError ? String(summary.upsertError).slice(0, 400) : null;
    const hasFatalSocialUpsertFailure = Boolean(upsertError && insertedSocialCount === 0);
    const harvesterHealthy = Boolean(summary.ok && !hasFatalSocialUpsertFailure);
    if (!dry) {
      const replies = await runReplyProbe(supabase).catch(() => ({ state: null }));
      await sendApprovedLetters(supabase).catch(() => null);
      await recordGrowthCronModeTelemetry('growth-lead-harvester', {
        status: harvesterHealthy ? 'success' : 'error',
        durationMs,
        errorMessage: harvesterHealthy
          ? null
          : upsertError || summary.error || 'harvester_failed',
        metadata: {
          mode: 'growth-harvester',
          dryRun: dry,
          recordedAt,
          durationMs,
          scheduledDigestHoursCt: growthLifecycle.OWNER_LEAD_DIGEST_HOURS_CT,
          harvestedCount: Number(summary.harvestedCandidates || 0),
          freshCandidatesCount,
          upsertedCount: insertedSocialCount,
          upsertError,
          undigestedSocialCount: Number(summary.undigestedSocialCount || 0),
          undigestedCapturedCount: Number(summary.undigestedCapturedCount || 0),
          digestSent: Boolean(summary.digestSent),
          zeroYieldCanary: Boolean(summary.zeroYieldCanary),
          sourceTelemetry: summary.sourceTelemetry || null,
          autoScrapedCount: Number(summary.autonomousScrape?.totalScanned || 0),
          autoEmailsExtracted: Number(summary.autonomousScrape?.totalEmailsExtracted || 0),
          autoQueuedCount: Number(summary.autonomousScrape?.totalQueuedForOutreach || 0),
          autoMissingWebsitesResolved: Number(
            summary.autonomousScrape?.missingWebsitesResolved?.resolvedCount ||
              summary.autonomousScrape?.missingWebsitesResolved ||
              0
          ),
          autoSeriesCrawledCount: Number(summary.autonomousScrape?.series?.scanned || 0),
          autoProPublicaQueuedCount: Number(
            summary.autonomousScrape?.proPublica?.queuedCount ||
              summary.autonomousScrape?.propublicaCharities?.queuedCount ||
              0
          ),
          tourRegistry,
          barNetworksAndSuppliers,
          facebookRescuedCount,
          healedCorruptedWebsitesCount,
          pdfEmailsExtractedCount,
          domainSearchRescuedCount,
          bounceRescuedCount,
          contactPacketsPreparedCount,
          autoTouch1SentCount: Number(summary.autonomousOutreach?.touch1SentCount || 0),
          autoTouch2SentCount: Number(summary.autonomousOutreach?.touch2SentCount || 0),
          autoTouch3SentCount,
          deliverabilityCircuitState,
          claimInvitationsQueuedCount: Number(summary.autonomousOutreach?.claimInvitations?.queued || 0),
          claimInvitationsHeld: summary.autonomousOutreach?.claimInvitations?.reason
            || summary.autonomousOutreach?.claimInvitations?.error
            || (summary.autonomousOutreach?.pausedByCircuitBreaker ? 'bounce_guard' : null),
          outreachDailyCap: summary.autonomousOutreach?.pausedByCircuitBreaker ? 0 : summary.autonomousOutreach?.maxDailySends ?? null,
          outreachSentLast24h: summary.autonomousOutreach?.dailySentCount ?? null,
          outreachAwaitingApproval: summary.autonomousOutreach?.awaitingApprovalCount ?? null,
          replyPath: replies.state,
          demoFollowupSentCount,
          clickedFollowupSentCount,
        },
      });
    }
    return res.status(harvesterHealthy ? 200 : 500).json({
      success: harvesterHealthy,
      ...summary,
      freshCandidatesCount,
      upsertError,
      scheduledDigestHoursCt: growthLifecycle.OWNER_LEAD_DIGEST_HOURS_CT,
      tourRegistry,
      barNetworksAndSuppliers,
      facebookRescuedCount,
      healedCorruptedWebsitesCount,
      pdfEmailsExtractedCount,
      domainSearchRescuedCount,
      bounceRescuedCount,
      contactPacketsPreparedCount,
      autoTouch3SentCount,
      deliverabilityCircuitState,
      demoFollowupSentCount,
      clickedFollowupSentCount,
    });
  } catch (err) {
    console.error('[growth-lead-harvester]', err?.message || err);
    return res.status(500).json({ success: false, error: String(err?.message || err) });
  }
}

async function growthMorningPlaybookHandler(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return res.status(500).json({ error: 'Server Misconfigured' });
  }
  if (!authorizedAlert(req, cronSecret)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.method && req.method !== 'GET') {
    if (typeof res?.setHeader === 'function') res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const startedMs = Date.now();
  try {
    const dry = req.query?.dry === '1';
    const summary = await growthLifecycle.runMorningLeadOutreachPlaybook(supabase, { dry });
    const durationMs = Math.max(0, Date.now() - startedMs);
    const recordedAt = new Date().toISOString();
    if (!dry) {
      await recordGrowthCronModeTelemetry('growth-morning-playbook', {
        status: summary.ok ? 'success' : 'error',
        durationMs,
        errorMessage: summary.ok ? null : summary.error || 'morning_playbook_failed',
        metadata: {
          mode: 'growth-morning-playbook',
          dryRun: dry,
          recordedAt,
          durationMs,
          heldQuietHours: Boolean(summary.heldQuietHours),
          playbookSent: Boolean(summary.playbookSent),
          topWhalesCount: Number(summary.topWhalesCount || 0),
          slaOverdueCount: Number(summary.slaOverdueCount || 0),
          b2bOpportunitiesCount: Number(summary.b2bOpportunitiesCount || 0),
          unifiedB2BTotalCount: Number(summary.unifiedB2BPipeline?.totalCount || 0),
          socialDraftsCount: Number(summary.socialDraftsCount || 0),
          charityRenewalsCount: Number(summary.charityRenewalsCount || 0),
          watchdogHealthy: summary.watchdog ? Boolean(summary.watchdog.healthy) : true,
          watchdogAnomaliesCount: Number(summary.watchdog?.anomalies?.length || 0),
        },
      });
    }
    return res.status(summary.ok ? 200 : 500).json({ success: summary.ok, ...summary });
  } catch (err) {
    console.error('[growth-morning-playbook]', err?.message || err);
    return res.status(500).json({ success: false, error: String(err?.message || err) });
  }
}

const INGEST_ALLOWED_VERTICALS = Object.freeze([
  'home_games',
  'poker_clubs',
  'charities',
  'online_players',
  'casino_vendors',
  'college_corporate',
  'bar_leagues',
  'creators',
]);

const INGEST_DB_VERTICALS = new Set([
  'home_games',
  'poker_clubs',
  'charities',
  'online_players',
  'casino_vendors',
  'college_corporate',
  'bar_leagues',
  'creators',
]);

const INGEST_ALLOWED_PLATFORMS = Object.freeze([
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'twitch',
  'kick',
  'reddit',
  'meetup',
  'eventbrite',
  'app_store',
  'google_play',
  'linkedin',
  'x',
  'stackexchange',
  'hackernews',
  'google_news',
  'bing_news',
  'twoplustwo',
  'web',
]);

const INGEST_DB_PLATFORMS = new Set([
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'twitch',
  'kick',
  'reddit',
  'meetup',
  'eventbrite',
  'app_store',
  'google_play',
  'linkedin',
  'x',
  'stackexchange',
  'hackernews',
  'google_news',
  'bing_news',
  'twoplustwo',
  'web',
]);

const INGEST_VERTICAL_META = Object.freeze({
  home_games: { startPath: '/start/home-game', keyword: 'CLOCK', score: 68, tier: 'organizer_whale' },
  poker_clubs: { startPath: '/start/poker-club', keyword: 'CLUB', score: 88, tier: 'organizer_whale' },
  charities: { startPath: '/start/charity-poker', keyword: 'CHARITY', score: 90, tier: 'organizer_whale' },
  online_players: { startPath: '/start/play-online', keyword: 'PLAY', score: 48, tier: 'active_seeker' },
  casino_vendors: { startPath: '/start/casino-vendor', keyword: 'PARTNER', score: 95, tier: 'partner_multiplier' },
  college_corporate: { startPath: '/start/campus-league', keyword: 'CAMPUS', score: 80, tier: 'organizer_whale' },
  bar_leagues: { startPath: '/start/bar-league', keyword: 'BAR', score: 86, tier: 'partner_multiplier' },
  creators: { startPath: '/start/creator', keyword: 'CREATOR', score: 84, tier: 'partner_multiplier' },
});

const INGEST_VERTICAL_ALIASES = Object.freeze({
  home_game: 'home_games',
  'home-game': 'home_games',
  poker_club: 'poker_clubs',
  'poker-club': 'poker_clubs',
  charity: 'charities',
  'charity-poker': 'charities',
  charity_poker: 'charities',
  online_player: 'online_players',
  'play-online': 'online_players',
  casino_vendor: 'casino_vendors',
  'casino-vendor': 'casino_vendors',
  'campus-league': 'college_corporate',
  campus_league: 'college_corporate',
  bar_league: 'bar_leagues',
  'bar-league': 'bar_leagues',
  creator: 'creators',
  streamer: 'creators',
});

function ingestSanitizeHttpUrl(rawUrl, maxLen = 500) {
  const raw = String(rawUrl || '').trim();
  if (!raw || raw.length > maxLen) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().slice(0, maxLen);
  } catch {
    return null;
  }
}

function ingestNormalizeHandle(rawHandle) {
  const clean = String(rawHandle || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/^https?:\/\/(www\.)?(instagram|tiktok|facebook|youtube|twitch|kick|reddit|linkedin|x|twitter)\.com\/(u\/|user\/|in\/|company\/|@)?/i, '')
    .replace(/^https?:\/\/(www\.)?kick\.com\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/[^a-z0-9._-]/g, '');
  return clean.slice(0, 80) || 'unknown_author';
}

function extractFallbackVerbatimQuote(rawText) {
  const clean = String(rawText || '').trim();
  if (!clean) return null;
  const sentences = clean
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
  const hit = sentences[0] || clean;
  if (hit.length <= 140) return hit;
  const cut = hit.slice(0, 140);
  const sp = cut.lastIndexOf(' ');
  return (sp > 30 ? cut.slice(0, sp) : cut).trim();
}

function normalizeQuoteCheckText(str) {
  return String(str || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function toVerifiedQuoteList(rawText, rawList) {
  const arr = Array.isArray(rawList)
    ? rawList
    : typeof rawList === 'string' && rawList.trim()
      ? [rawList]
      : [];
  const normSource = normalizeQuoteCheckText(rawText);
  const out = [];
  for (const item of arr) {
    const cleaned = String(item || '')
      .trim()
      .replace(/^["'\u201C\u2018]+|["'\u201D\u2019]+$/g, '')
      .trim();
    if (!cleaned) continue;
    if (normSource.includes(normalizeQuoteCheckText(cleaned))) {
      out.push(cleaned);
    }
  }
  return out;
}

async function growthIngestHandler(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return res.status(500).json({ error: 'Server Misconfigured' });
  }
  if (!authorizedAlert(req, cronSecret)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.method !== 'POST') {
    if (typeof res?.setHeader === 'function') res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const ingestStartedMs = Date.now();
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const dryRun = req.query?.dry === '1' || body.dry === true || body.dryRun === true;
    if (!Array.isArray(body.leads)) {
      return res.status(400).json({ error: 'Provide A `leads` Array In POST Body (Max 120 Per Batch).' });
    }
    const rawLeads = body.leads.slice(0, 120);
    if (rawLeads.length === 0) {
      const emptyRecordedAt = new Date().toISOString();
      const emptyDurationMs = Math.max(0, Date.now() - ingestStartedMs);
      if (!dryRun) {
        await recordGrowthCronModeTelemetry('growth-lead-ingest', {
          status: 'success',
          durationMs: emptyDurationMs,
          metadata: {
            mode: 'growth-ingest',
            recordedAt: emptyRecordedAt,
            durationMs: emptyDurationMs,
            received: 0,
            ingestedCount: 0,
            rejectedCount: 0,
          },
        });
      }
      return res.status(200).json({
        ok: true,
        success: true,
        mode: 'growth-ingest',
        received: 0,
        ingestedCount: 0,
        rejectedCount: 0,
        saved: [],
        rejected: [],
      });
    }

    const normHandles = [
      ...new Set(
        rawLeads.map((l) =>
          ingestNormalizeHandle(l?.authorHandle || l?.author_handle || l?.author)
        )
      ),
    ];

    const suppressedHandles = new Set();
    if (normHandles.length > 0 && supabase && typeof supabase.from === 'function') {
      for (let i = 0; i < normHandles.length; i += 100) {
        try {
          const { data: supRows, error: supErr } = await supabase
            .from('growth_suppressions')
            .select('normalized_value')
            .eq('suppression_type', 'handle')
            // in-list: bounded max 100 cron-ingested social handles per chunk
            .in('normalized_value', normHandles.slice(i, i + 100));
          if (!supErr && Array.isArray(supRows)) {
            for (const s of supRows) {
              if (s?.normalized_value) suppressedHandles.add(s.normalized_value);
            }
          }
        } catch {
          /* non-blocking suppression read */
        }
      }
    }

    const candidateUrls = [
      ...new Set(
        rawLeads
          .map((l) => ingestSanitizeHttpUrl(l?.postUrl || l?.post_url || l?.url, 500))
          .filter(Boolean)
      ),
    ];
    const existingByKey = new Map();
    const existingByUrl = new Map();
    if (candidateUrls.length > 0 && supabase && typeof supabase.from === 'function') {
      for (let i = 0; i < candidateUrls.length; i += 100) {
        const urls = candidateUrls.slice(i, i + 100);
        try {
          const { data: exRows, error: exErr } = await supabase
            .from('growth_social_leads')
            .select(
              'platform, normalized_handle, post_url, ref_code, city, state, matched_venue_slug, matched_venue_name, admin_notes, hourly_digest_included_at, morning_playbook_included_at, extracted_email, deep_crawled_at, extracted_website, nonprofit_ein, nonprofit_revenue_dollars, status'
            )
            // in-list: bounded max 100 cron-ingested post_url values
            .in('post_url', urls.slice(0, 100));
          if (!exErr && Array.isArray(exRows)) {
            for (const row of exRows) {
              if (!row?.post_url) continue;
              existingByKey.set(`${row.platform}|${row.normalized_handle}|${row.post_url}`, row);
              if (!existingByUrl.has(row.post_url)) existingByUrl.set(row.post_url, row);
            }
          }
        } catch {
          /* non-blocking existing social lead lookup */
        }
      }
    }

    const nowIso = new Date().toISOString();
    const rejected = [];
    const dedupedUpserts = new Map();

    for (let idx = 0; idx < rawLeads.length; idx += 1) {
      const item = rawLeads[idx] || {};
      const authorHandle = String(
        item.authorHandle || item.author_handle || item.author || ''
      )
        .trim()
        .slice(0, 120);
      const rawVert = String(item.vertical || 'home_games').trim().toLowerCase();
      const mappedVert = INGEST_VERTICAL_ALIASES[rawVert] || rawVert;
      const logicalVertical = INGEST_ALLOWED_VERTICALS.includes(mappedVert)
        ? mappedVert
        : 'home_games';

      const rawPlat = String(item.platform || 'web').trim().toLowerCase();
      const normLogicalPlat = rawPlat === 'twitter' ? 'x' : rawPlat;
      const logicalPlatform = INGEST_ALLOWED_PLATFORMS.includes(normLogicalPlat)
        ? normLogicalPlat
        : 'web';
      const rawLang = String(
        item.locale_preference || item.localePreference || item.language || 'en'
      )
        .trim()
        .toLowerCase()
        .slice(0, 2);
      const language = rawLang === 'es' || rawLang === 'pt' ? rawLang : 'en';
      const explicitOrgName = String(
        item.resolved_org_name ||
          item.resolvedOrgName ||
          item.org ||
          item.organizationName ||
          item.organization_name ||
          ''
      )
        .trim()
        .slice(0, 140);

      const rawText =
        typeof item.rawText === 'string'
          ? item.rawText.trim()
          : typeof item.raw_text === 'string'
            ? item.raw_text.trim()
            : typeof item.text === 'string'
              ? item.text.trim()
              : '';
      const rawPostUrl =
        typeof item.postUrl === 'string'
          ? item.postUrl.trim()
          : typeof item.post_url === 'string'
            ? item.post_url.trim()
            : typeof item.url === 'string'
              ? item.url.trim()
              : '';
      const postUrl = ingestSanitizeHttpUrl(rawPostUrl, 500);
      const rawAuthorUrl =
        typeof item.authorUrl === 'string'
          ? item.authorUrl
          : typeof item.author_url === 'string'
            ? item.author_url
            : null;
      const authorUrl = rawAuthorUrl ? ingestSanitizeHttpUrl(rawAuthorUrl, 300) : null;

      if (!rawText || !postUrl || !authorHandle) {
        rejected.push({
          index: idx,
          authorHandle,
          reason: 'Missing raw_text, valid http(s) post_url, or author_handle',
        });
        continue;
      }
      if (isNonPokerHarvestNoise(rawText)) {
        rejected.push({
          index: idx,
          authorHandle,
          reason: 'Rejected non-poker noise (Agile planning poker, music lyrics, or slot blotter)',
        });
        continue;
      }

      const normalizedHandle = ingestNormalizeHandle(authorHandle);
      if (suppressedHandles.has(normalizedHandle)) {
        rejected.push({ index: idx, authorHandle, reason: 'Suppressed in Do-Not-Contact list' });
        continue;
      }

      let verifiedProblems = toVerifiedQuoteList(
        rawText,
        item.problem || item.quoteProblem || item.quote_problem
      );
      const verifiedWishes = toVerifiedQuoteList(
        rawText,
        item.wish || item.quoteWish || item.quote_wish
      );
      const verifiedObjections = toVerifiedQuoteList(
        rawText,
        item.objection || item.quoteObjection || item.quote_objection
      );

      if (verifiedProblems.length === 0 && verifiedWishes.length === 0 && verifiedObjections.length === 0) {
        const fallbackSpan = extractFallbackVerbatimQuote(rawText);
        if (fallbackSpan) verifiedProblems = [fallbackSpan];
      }

      const dbVertical = INGEST_DB_VERTICALS.has(logicalVertical)
        ? logicalVertical
        : 'online_players';
      const dbPlatform = INGEST_DB_PLATFORMS.has(logicalPlatform)
        ? logicalPlatform
        : 'web';
      const dedupeKey = `${dbPlatform}|${normalizedHandle}|${postUrl}`;
      const existingRow = existingByKey.get(dedupeKey) || existingByUrl.get(postUrl) || null;

      const geo = extractGeoFromPokerText(rawText);
      const explicitCity = typeof item.city === 'string' && item.city.trim() ? item.city.trim().slice(0, 80) : null;
      const explicitState = typeof item.state === 'string' && item.state.trim() ? item.state.trim().slice(0, 32) : null;
      const city = explicitCity || geo.city || existingRow?.city || null;
      const state = explicitState || geo.state || existingRow?.state || null;
      const matchedVenueSlug = existingRow?.matched_venue_slug || geo.matched_venue_slug || null;
      const matchedVenueName = existingRow?.matched_venue_name || geo.matched_venue_name || null;

      const vMeta = INGEST_VERTICAL_META[logicalVertical] || INGEST_VERTICAL_META.home_games;
      const itemPublishedAt =
        item.publishedAt || item.published_at || item.createdAt || item.created_at || null;
      const urgency = detectSocialLeadUrgency({
        text: rawText,
        publishedAt: itemPublishedAt,
      });
      const scored = scoreSocialLead({
        vertical: logicalVertical,
        rawText,
        quoteProblem: verifiedProblems,
        quoteWish: verifiedWishes,
        matchedVenueSlug,
        publishedAt: itemPublishedAt,
      });

      const rawWhale = Number(item.whale_score ?? item.whaleScore);
      const whaleScore = Number.isFinite(rawWhale)
        ? Math.max(0, Math.min(100, Math.round(rawWhale)))
        : scored.whaleScore;
      const allowedTiers = ['organizer_whale', 'partner_multiplier', 'competitor_switcher', 'active_seeker'];
      const rawTier = String(item.lead_tier || item.leadTier || '').trim();
      const leadTier = allowedTiers.includes(rawTier) ? rawTier : scored.leadTier || vMeta.tier;

      const rawRefCode = item.refCode || item.ref_code;
      const refCode =
        typeof rawRefCode === 'string' && /^lf_[a-z0-9_-]{4,40}$/i.test(rawRefCode)
          ? rawRefCode
          : existingRow?.ref_code && /^lf_[a-z0-9_-]{4,40}$/i.test(existingRow.ref_code)
            ? existingRow.ref_code
            : generateRefCode();

      const drafted = draftLeadMessages({
        vertical: logicalVertical,
        language,
        quoteProblem: verifiedProblems,
        quoteWish: verifiedWishes,
        city: city || '',
        matchedVenueName: matchedVenueName || '',
        matchedVenueSlug: matchedVenueSlug || '',
        refCode,
      });
      const prebuiltAssetPath =
        buildPersonalizedStartAssetPath({
          vertical: logicalVertical,
          organizationName: explicitOrgName || null,
          authorHandle,
          rawText,
          city: city || '',
          state: state || '',
          matchedVenueSlug: matchedVenueSlug || '',
          language,
          refCode,
        }) || drafted.prebuiltAssetPath;

      const tagParts = [];
      if (urgency.adminTag) tagParts.push(urgency.adminTag);
      if (logicalVertical !== dbVertical) tagParts.push(`[${logicalVertical.toUpperCase()}]`);
      if (logicalPlatform !== dbPlatform) tagParts.push(`[PLATFORM: ${logicalPlatform.toUpperCase()}]`);
      const rawNote = typeof item.admin_notes === 'string' ? item.admin_notes.trim() : '';
      const cleanedNote = urgency.adminTag ? rawNote.replace(urgency.adminTag, '').trim() : rawNote;

      const approvalDraftText = buildGovernanceSafeSocialDraft({
        vertical: logicalVertical,
        language,
        platform: logicalPlatform,
        quote_problem: verifiedProblems,
        quote_wish: verifiedWishes,
        city: city || '',
        matched_venue_name: matchedVenueName || '',
        matched_venue_slug: matchedVenueSlug || '',
        ref_code: refCode,
        prebuilt_asset_path: prebuiltAssetPath,
      });

      const rawEventMonth = Number(item.event_month ?? item.eventMonth);
      const explicitEventMonth =
        Number.isInteger(rawEventMonth) && rawEventMonth >= 1 && rawEventMonth <= 12
          ? rawEventMonth
          : null;
      const detectedAnniv = detectEventMonthAndAnniversary(rawText, explicitEventMonth);
      const eventMonth = explicitEventMonth ?? detectedAnniv.eventMonth;
      const rawExplicitAnniv = String(
        item.next_anniversary_remind_at ?? item.nextAnniversaryRemindAt ?? ''
      ).trim();
      const nextAnniversaryRemindAt = /^\d{4}-\d{2}-\d{2}/.test(rawExplicitAnniv)
        ? rawExplicitAnniv.slice(0, 10)
        : detectedAnniv.nextAnniversaryRemindAt;

      const rawSourceKind = String(item.sourceKind || item.source_kind || '').trim();
      const rawExtractionMethod = String(
        item.email_discovery_method ??
          item.emailDiscoveryMethod ??
          item.extraction_method ??
          item.extractionMethod ??
          ''
      )
        .trim()
        .slice(0, 64);
      const extractionMethod = rawExtractionMethod || null;
      const rawVenueIdNum = Number(item.venue_id ?? item.venueId);
      const venueId =
        Number.isInteger(rawVenueIdNum) && rawVenueIdNum > 0 && rawVenueIdNum !== 1996
          ? rawVenueIdNum
          : null;
      const rawTableCountNum = Number(
        item.table_count ?? item.tableCount ?? item.poker_tables ?? item.pokerTables
      );
      const tableCount =
        Number.isFinite(rawTableCountNum) && rawTableCountNum >= 1 && rawTableCountNum <= 500
          ? Math.round(rawTableCountNum)
          : null;
      const rawBookingUrl = String(
        item.booking_url ?? item.bookingUrl ?? item.setup_booking_url ?? item.setupBookingUrl ?? ''
      ).trim();
      const bookingUrl = rawBookingUrl
        ? ingestSanitizeHttpUrl(rawBookingUrl, 500) ||
          (rawBookingUrl.startsWith('/') ? rawBookingUrl.slice(0, 240) : null)
        : null;
      const rawExtractedEmail = String(item.extractedEmail || item.extracted_email || '')
        .trim()
        .toLowerCase();
      const validExtractedEmail =
        rawExtractedEmail &&
        typeof growthLifecycle.isEligibleScrapedOutreachEmail === 'function' &&
        growthLifecycle.isEligibleScrapedOutreachEmail(rawExtractedEmail, {
          sourceMethod: extractionMethod || 'mailto',
        })
          ? rawExtractedEmail
          : null;
      const rawExtractedWebsite = String(item.extractedWebsite || item.extracted_website || '').trim();
      const validExtractedWebsite = rawExtractedWebsite
        ? ingestSanitizeHttpUrl(rawExtractedWebsite, 500)
        : null;
      const rawAltEmails = Array.isArray(item.alternateEmails || item.alternate_emails)
        ? item.alternateEmails || item.alternate_emails
        : [];
      const validAlternateEmails = rawAltEmails
        .map((e) => String(e || '').trim().toLowerCase())
        .filter(
          (e) =>
            e &&
            e !== validExtractedEmail &&
            typeof growthLifecycle.isEligibleScrapedOutreachEmail === 'function' &&
            growthLifecycle.isEligibleScrapedOutreachEmail(e, { sourceMethod: 'mailto' })
        )
        .slice(0, 4);
      const rawPhoneE164 = String(item.phoneE164 || item.phone_e164 || '').trim();
      const validPhoneE164 = /^\+[1-9]\d{7,14}$/.test(rawPhoneE164) ? rawPhoneE164 : null;
      const rawInstagramHandle = String(item.instagram_handle || item.instagramHandle || '')
        .trim()
        .replace(/^@+/, '')
        .replace(/[/?#].*$/, '')
        .trim();
      const instagramHandle = /^[A-Za-z0-9._]{1,60}$/.test(rawInstagramHandle)
        ? rawInstagramHandle
        : null;
      const validFacebookUrl = item.facebookUrl || item.facebook_url
        ? ingestSanitizeHttpUrl(String(item.facebookUrl || item.facebook_url), 300)
        : null;
      const validInstagramUrl =
        item.instagramUrl || item.instagram_url
          ? ingestSanitizeHttpUrl(String(item.instagramUrl || item.instagram_url), 300)
          : instagramHandle
            ? `https://www.instagram.com/${instagramHandle}`
            : null;
      const validContactFormUrl = item.contactFormUrl || item.contact_form_url
        ? ingestSanitizeHttpUrl(String(item.contactFormUrl || item.contact_form_url), 400)
        : null;
      const rawProspectTimezone = String(
        item.prospectTimezone || item.prospect_timezone || ''
      )
        .trim()
        .slice(0, 64);
      const resolvedProspectTimezone =
        rawProspectTimezone && typeof growthLifecycle.resolveProspectIanaTimezone === 'function'
          ? growthLifecycle.resolveProspectIanaTimezone(rawProspectTimezone)
          : state && typeof growthLifecycle.resolveProspectIanaTimezone === 'function'
            ? growthLifecycle.resolveProspectIanaTimezone(state)
            : rawProspectTimezone || null;

      const resolvedOrgName = explicitOrgName || authorHandle;
      const preservedSourceType = String(item.source_type || item.sourceType || '')
        .trim()
        .slice(0, 64);
      const directoryHygieneStatus = String(
        item.directory_hygiene_status || item.directoryHygieneStatus || ''
      )
        .trim()
        .toLowerCase()
        .slice(0, 40);
      const excludeFromOutreach = Boolean(
        item.exclude_from_outreach === true ||
          item.excludeFromOutreach === true ||
          ['permanently_closed', 'suspect_parked', 'dead_domain'].includes(directoryHygieneStatus)
      );
      const evidenceSnippet = String(
        item.evidence_snippet || item.evidenceSnippet || ''
      )
        .trim()
        .slice(0, 200);
      const evidenceSourceUrl =
        item.evidence_source_url || item.evidenceSourceUrl
          ? ingestSanitizeHttpUrl(String(item.evidence_source_url || item.evidenceSourceUrl), 500)
          : null;
      const domainConfidenceTier = String(
        item.domain_confidence_tier || item.domainConfidenceTier || ''
      )
        .trim()
        .toUpperCase()
        .slice(0, 8);
      const operatorGroupKey =
        String(item.operator_group_key || item.operatorGroupKey || '')
          .trim()
          .slice(0, 120) || null;
      const rawRollupCount = Number(item.venue_rollup_count ?? item.venueRollupCount);
      const venueRollupCount =
        Number.isFinite(rawRollupCount) && rawRollupCount >= 1
          ? Math.round(rawRollupCount)
          : null;
      const rawMultiVenue = item.is_multi_venue_operator ?? item.isMultiVenueOperator;
      const isMultiVenueOperator =
        typeof rawMultiVenue === 'boolean'
          ? rawMultiVenue
          : venueRollupCount !== null
            ? venueRollupCount > 1
            : null;
      const multiVenuePitchHook =
        String(item.multi_venue_pitch_hook || item.multiVenuePitchHook || '')
          .trim()
          .slice(0, 320) || null;
      const localizedOutreachDraft =
        item.localized_outreach_draft ?? item.localizedOutreachDraft ?? null;
      const rawPreviewUrl = String(item.preview_url || item.previewUrl || '').trim();
      const previewUrl = rawPreviewUrl
        ? ingestSanitizeHttpUrl(rawPreviewUrl, 500) ||
          (rawPreviewUrl.startsWith('/') ? rawPreviewUrl.slice(0, 240) : null)
        : null;
      const peakCrunchTrigger =
        String(item.peak_crunch_trigger || item.peakCrunchTrigger || '')
          .trim()
          .slice(0, 64) || null;
      const operationalHookLine =
        String(item.operational_hook_line || item.operationalHookLine || '')
          .trim()
          .slice(0, 320) || null;
      const switchIntent = item.switch_intent ?? item.switchIntent ?? null;
      const competitorMentioned =
        String(item.competitor_mentioned || item.competitorMentioned || '')
          .trim()
          .slice(0, 80) || null;
      const rawBuyingWindowTier = Number(item.buying_window_tier ?? item.buyingWindowTier);
      const buyingWindowTier =
        Number.isFinite(rawBuyingWindowTier) && rawBuyingWindowTier >= 0 && rawBuyingWindowTier <= 3
          ? Math.round(rawBuyingWindowTier)
          : null;
      const rawDaysUntilEvent = Number(item.days_until_event ?? item.daysUntilEvent);
      const daysUntilEvent = Number.isFinite(rawDaysUntilEvent)
        ? Math.round(rawDaysUntilEvent)
        : null;
      const rawEventKickoffDate = String(
        item.event_kickoff_date || item.eventKickoffDate || ''
      ).trim();
      const eventKickoffDate = /^\d{4}-\d{2}-\d{2}/.test(rawEventKickoffDate)
        ? rawEventKickoffDate.slice(0, 10)
        : null;
      const rawNonprofitEin = String(item.nonprofit_ein || item.nonprofitEin || '')
        .trim()
        .replace(/[^0-9-]/g, '')
        .slice(0, 20);
      const nonprofitEin = rawNonprofitEin || null;
      const rawNonprofitRev = Number(
        item.nonprofit_revenue_dollars ?? item.nonprofitRevenueDollars
      );
      const nonprofitRevenueDollars =
        Number.isFinite(rawNonprofitRev) && rawNonprofitRev >= 0
          ? Math.round(rawNonprofitRev)
          : null;
      const rawRoiUrl = String(item.roi_calculator_url || item.roiCalculatorUrl || '').trim();
      const roiCalculatorUrl = rawRoiUrl
        ? ingestSanitizeHttpUrl(rawRoiUrl, 500) ||
          (rawRoiUrl.startsWith('/') ? rawRoiUrl.slice(0, 240) : null)
        : null;
      const rawJaqkUrl = String(item.club_jaqk_demo_url || item.clubJaqkDemoUrl || '').trim();
      const clubJaqkDemoUrl = rawJaqkUrl
        ? ingestSanitizeHttpUrl(rawJaqkUrl, 500) ||
          (rawJaqkUrl.startsWith('/') ? rawJaqkUrl.slice(0, 240) : null)
        : null;
      const whalePreviewSlug =
        String(item.whale_preview_slug || item.whalePreviewSlug || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '')
          .slice(0, 120) || null;
      const rawWhalePreviewUrl = String(item.whale_preview_url || item.whalePreviewUrl || '').trim();
      const whalePreviewUrl = rawWhalePreviewUrl
        ? ingestSanitizeHttpUrl(rawWhalePreviewUrl, 500) ||
          (rawWhalePreviewUrl.startsWith('/') ? rawWhalePreviewUrl.slice(0, 240) : null)
        : null;
      const rawWhalePreviewPoster = String(
        item.whale_preview_poster || item.whalePreviewPoster || ''
      ).trim();
      const whalePreviewPoster = rawWhalePreviewPoster
        ? ingestSanitizeHttpUrl(rawWhalePreviewPoster, 500) ||
          (/^[A-Za-z0-9._-]{1,160}\.(?:png|jpe?g|webp|gif)$/i.test(rawWhalePreviewPoster)
            ? rawWhalePreviewPoster
            : null)
        : null;
      const whalePreviewMp4 =
        item.whale_preview_mp4 || item.whalePreviewMp4
          ? ingestSanitizeHttpUrl(String(item.whale_preview_mp4 || item.whalePreviewMp4), 500)
          : null;
      const whalePreviewGif =
        item.whale_preview_gif || item.whalePreviewGif
          ? ingestSanitizeHttpUrl(String(item.whale_preview_gif || item.whalePreviewGif), 500)
          : null;
      const licenseNumber =
        String(item.license_number || item.licenseNumber || '')
          .trim()
          .slice(0, 80) || null;
      const rawAnnualGala = item.is_annual_gala_recap_lead ?? item.isAnnualGalaRecapLead;
      const isAnnualGalaRecapLead = typeof rawAnnualGala === 'boolean' ? rawAnnualGala : null;
      const rawEligibleDir =
        item.eligible_for_public_directory ?? item.eligibleForPublicDirectory;
      const eligibleForPublicDirectory =
        typeof rawEligibleDir === 'boolean' ? rawEligibleDir : null;
      const quarantinedEmail =
        String(item.quarantined_email || item.quarantinedEmail || '')
          .trim()
          .toLowerCase()
          .slice(0, 160) || null;
      const extractorVersion =
        String(item.extractor_version || item.extractorVersion || '')
          .trim()
          .slice(0, 64) || null;

      const persistedExtractedEmail = excludeFromOutreach
        ? null
        : validExtractedEmail || existingRow?.extracted_email || null;
      const persistedDeepCrawledAt = validExtractedEmail
        ? nowIso
        : existingRow?.deep_crawled_at || null;
      const persistedExtractedWebsite =
        validExtractedWebsite || existingRow?.extracted_website || null;
      const persistedNonprofitEin = nonprofitEin || existingRow?.nonprofit_ein || null;
      const persistedNonprofitRevenueDollars =
        nonprofitRevenueDollars !== null
          ? nonprofitRevenueDollars
          : existingRow?.nonprofit_revenue_dollars ?? null;
      const resolvedStatus = excludeFromOutreach
        ? 'suppressed'
        : existingRow?.status || 'found';

      const adminNotes = serializeSocialLeadMeta(existingRow?.admin_notes || '', {
        ...(cleanedNote || tagParts.length > 0
          ? {
              note: [tagParts.join(' '), cleanedNote].filter(Boolean).join(' ').trim(),
            }
          : {}),
        ...(logicalPlatform !== dbPlatform ? { originalPlatform: logicalPlatform } : {}),
        ...(logicalVertical !== dbVertical ? { verticalSubtype: logicalVertical } : {}),
        ...(urgency.urgencyTier !== 'standard' ? { urgencyTier: urgency.urgencyTier } : {}),
        ...(existingRow?.hourly_digest_included_at
          ? { hourlyDigestIncludedAt: existingRow.hourly_digest_included_at }
          : {}),
        ...(existingRow?.morning_playbook_included_at
          ? { morningPlaybookIncludedAt: existingRow.morning_playbook_included_at }
          : {}),
        ...(persistedNonprofitEin ? { nonprofitEin: persistedNonprofitEin } : {}),
        ...(persistedNonprofitRevenueDollars !== null &&
        persistedNonprofitRevenueDollars !== undefined
          ? { nonprofitRevenueDollars: persistedNonprofitRevenueDollars }
          : {}),
        ...(directoryHygieneStatus ? { directoryHygieneStatus } : {}),
        ...(excludeFromOutreach ? { excludeFromOutreach: true, triageStatus: 'suppressed' } : {}),
        ...(operatorGroupKey ? { operatorGroupKey } : {}),
        ...(venueRollupCount !== null ? { venueRollupCount } : {}),
        ...(isMultiVenueOperator !== null ? { isMultiVenueOperator } : {}),
        ...(peakCrunchTrigger ? { peakCrunchTrigger } : {}),
        ...(operationalHookLine ? { operationalHookLine } : {}),
        ...(competitorMentioned ? { competitorMentioned } : {}),
        ...(buyingWindowTier !== null ? { buyingWindowTier } : {}),
        ...(eventKickoffDate ? { eventKickoffDate } : {}),
        ...(instagramHandle ? { instagramHandle } : {}),
        ...(whalePreviewSlug ? { whalePreviewSlug } : {}),
        ...(whalePreviewUrl ? { whalePreviewUrl } : {}),
        ...(whalePreviewPoster ? { whalePreviewPoster } : {}),
        ...(whalePreviewMp4 ? { whalePreviewMp4 } : {}),
        ...(whalePreviewGif ? { whalePreviewGif } : {}),
        ...(licenseNumber ? { licenseNumber } : {}),
        ...(isAnnualGalaRecapLead !== null ? { isAnnualGalaRecapLead } : {}),
        ...(eligibleForPublicDirectory !== null ? { eligibleForPublicDirectory } : {}),
        ...(quarantinedEmail ? { quarantinedEmail } : {}),
        ...(extractorVersion ? { extractorVersion } : {}),
        ...(venueId !== null ? { venueId } : {}),
        ...(tableCount !== null ? { tableCount } : {}),
        ...(bookingUrl ? { bookingUrl } : {}),
        ...(roiCalculatorUrl ? { roiCalculatorUrl } : {}),
        ...(clubJaqkDemoUrl ? { clubJaqkDemoUrl } : {}),
        ...(validAlternateEmails.length > 0 ? { alternateEmails: validAlternateEmails } : {}),
        ...(resolvedProspectTimezone ? { prospectTimezone: resolvedProspectTimezone } : {}),
        ...(extractionMethod ? { extractionMethod } : {}),
        approvalDraftText,
      });

      const extraSyncContactMeta = {
        resolvedOrgName,
        venueId,
        tableCount,
        bookingUrl,
        extractionMethod,
        sourceType: preservedSourceType || null,
        directoryHygieneStatus: directoryHygieneStatus || null,
        excludeFromOutreach,
        evidenceSnippet: evidenceSnippet || null,
        evidenceSourceUrl,
        domainConfidenceTier: domainConfidenceTier || null,
        operatorGroupKey,
        venueRollupCount,
        isMultiVenueOperator,
        multiVenuePitchHook,
        localePreference: language,
        localizedOutreachDraft,
        previewUrl,
        peakCrunchTrigger,
        operationalHookLine,
        switchIntent,
        competitorMentioned,
        buyingWindowTier,
        daysUntilEvent,
        eventKickoffDate,
        nonprofitEin: persistedNonprofitEin,
        nonprofitRevenueDollars: persistedNonprofitRevenueDollars,
        roiCalculatorUrl,
        clubJaqkDemoUrl,
        instagramHandle,
        whalePreviewSlug,
        whalePreviewUrl,
        whalePreviewPoster,
        whalePreviewMp4,
        whalePreviewGif,
        licenseNumber,
        isAnnualGalaRecapLead,
        eligibleForPublicDirectory,
        quarantinedEmail,
        extractorVersion,
        candidateExtractedEmail: validExtractedEmail,
        alternateEmails: validAlternateEmails,
        phoneE164: validPhoneE164,
        facebookUrl: validFacebookUrl,
        instagramUrl: validInstagramUrl,
        contactFormUrl: validContactFormUrl,
        prospectTimezone: resolvedProspectTimezone,
      };

      dedupedUpserts.set(dedupeKey, {
        __syncContactMeta: extraSyncContactMeta,
        ref_code: refCode,
        vertical: dbVertical,
        language,
        platform: dbPlatform,
        source_kind: ALLOWED_SOCIAL_SOURCE_KINDS.includes(rawSourceKind)
          ? toDbSocialSourceKind(rawSourceKind)
          : 'post',
        author_handle: authorHandle,
        normalized_handle: normalizedHandle,
        author_url: authorUrl,
        post_url: postUrl,
        raw_text: rawText.slice(0, 5000),
        quote_problem: verifiedProblems,
        quote_wish: verifiedWishes,
        quote_objection: verifiedObjections,
        why_fit:
          typeof (item.whyFit ?? item.why_fit) === 'string'
            ? String(item.whyFit ?? item.why_fit).trim().slice(0, 300)
            : null,
        whale_score: whaleScore,
        lead_tier: leadTier,
        urgency_tier: urgency.urgencyTier,
        city,
        state,
        matched_venue_slug: matchedVenueSlug || null,
        matched_venue_name: matchedVenueName || null,
        nonprofit_ein: persistedNonprofitEin,
        nonprofit_revenue_dollars: persistedNonprofitRevenueDollars,
        extracted_email: persistedExtractedEmail,
        deep_crawled_at: persistedDeepCrawledAt,
        extracted_website: persistedExtractedWebsite,
        status: resolvedStatus,
        event_month: eventMonth,
        next_anniversary_remind_at: nextAnniversaryRemindAt,
        search_query:
          typeof (item.searchQuery ?? item.search_query) === 'string'
            ? String(item.searchQuery ?? item.search_query).trim().slice(0, 160)
            : null,
        public_keyword_reply:
          typeof (item.publicKeywordReply ?? item.public_keyword_reply) === 'string' &&
          String(item.publicKeywordReply ?? item.public_keyword_reply).trim()
            ? String(item.publicKeywordReply ?? item.public_keyword_reply).trim().slice(0, 600)
            : drafted.publicKeywordReply,
        outreach_message:
          typeof (item.outreachMessage ?? item.outreach_message) === 'string' &&
          String(item.outreachMessage ?? item.outreach_message).trim()
            ? String(item.outreachMessage ?? item.outreach_message).trim().slice(0, 1000)
            : drafted.outreachMessage,
        prebuilt_asset_path: prebuiltAssetPath,
        admin_notes: adminNotes,
        updated_at: nowIso,
      });
    }

    const toUpsert = [...dedupedUpserts.values()].map(({ __syncContactMeta, ...dbCols }) => {
      void __syncContactMeta;
      return dbCols;
    });
    let saved = [];
    let outreachEnqueueErrors = 0;
    if (!dryRun && toUpsert.length > 0) {
      const { data: upsertedRows, error: upErr } = await supabase
        .from('growth_social_leads')
        .upsert(toUpsert, { onConflict: 'platform,normalized_handle,post_url' })
        .select('id, ref_code, platform, normalized_handle, post_url');
      if (upErr || !Array.isArray(upsertedRows)) {
        return res.status(500).json({
          ok: false,
          success: false,
          error: upErr?.message || 'Failed To Batch Ingest Social Leads.',
        });
      }
      saved = upsertedRows.map((r) => ({
        id: r.id,
        ref_code: r.ref_code,
        dedupe_key: `${r.platform}|${r.normalized_handle}|${r.post_url}`,
      }));

      // Phase 12-20: Persist & conditionally enqueue synced leads carrying an organizer email OR multi-channel contact
      if (typeof growthLifecycle.upsertScrapedLeadAndEnqueueOutreach === 'function') {
        const idByDedupe = new Map(
          upsertedRows.map((r) => [`${r.platform}|${r.normalized_handle}|${r.post_url}`, r.id])
        );
        for (const [dKey, payload] of dedupedUpserts.entries()) {
          const syncMeta = payload.__syncContactMeta || {};
          const hasMultiChannel = Boolean(
            syncMeta.contactFormUrl ||
              syncMeta.facebookUrl ||
              syncMeta.instagramUrl ||
              syncMeta.phoneE164
          );
          const syncEmail = payload.extracted_email || syncMeta.candidateExtractedEmail || null;
          if (!syncEmail && !hasMultiChannel) continue;

          const resolvedOrg = syncMeta.resolvedOrgName || payload.author_handle;
          const resolvedSourceType =
            syncMeta.sourceType ||
            (payload.vertical === 'creators' ? 'creator_channel' : 'social_lead_website');

          await growthLifecycle
            .upsertScrapedLeadAndEnqueueOutreach(supabase, {
              email: syncEmail,
              alternateEmails: syncMeta.alternateEmails || [],
              phoneE164: syncMeta.phoneE164 || null,
              contactFormUrl: syncMeta.contactFormUrl || null,
              socialLinks:
                syncMeta.facebookUrl || syncMeta.instagramUrl
                  ? {
                      ...(syncMeta.facebookUrl ? { facebookUrl: syncMeta.facebookUrl } : {}),
                      ...(syncMeta.instagramUrl ? { instagramUrl: syncMeta.instagramUrl } : {}),
                    }
                  : null,
              prospectName: resolvedOrg,
              organizationName: resolvedOrg,
              vertical: payload.vertical,
              sourceType: resolvedSourceType,
              sourceUrl: payload.post_url,
              websiteUrl: payload.extracted_website || payload.post_url,
              venueId: syncMeta.venueId || null,
              tableCount: syncMeta.tableCount ?? null,
              socialLeadId: idByDedupe.get(dKey) || null,
              sourceRefCode: payload.ref_code || null,
              city: payload.city || null,
              state: payload.state || null,
              prospectTimezone: syncMeta.prospectTimezone || null,
              language: syncMeta.localePreference || payload.language || 'en',
              localePreference: syncMeta.localePreference || payload.language || 'en',
              directoryHygieneStatus: syncMeta.directoryHygieneStatus || null,
              excludeFromOutreach: Boolean(syncMeta.excludeFromOutreach),
              eventDate: syncMeta.eventKickoffDate || null,
              prebuiltAssetPath: payload.prebuilt_asset_path || null,
              whaleScore: payload.whale_score || 82,
              extraMetadata: {
                resolvedOrgName: resolvedOrg,
                peakCrunchBoost: 0,
                ...(syncMeta.venueId ? { venueId: syncMeta.venueId } : {}),
                ...(syncMeta.tableCount !== null && syncMeta.tableCount !== undefined
                  ? { tableCount: syncMeta.tableCount, pokerTables: syncMeta.tableCount }
                  : {}),
                ...(syncMeta.bookingUrl
                  ? { bookingUrl: syncMeta.bookingUrl, setupBookingUrl: syncMeta.bookingUrl }
                  : {}),
                ...(syncMeta.extractionMethod
                  ? { extractionMethod: syncMeta.extractionMethod }
                  : {}),
                ...(syncMeta.sourceType ? { sourceType: syncMeta.sourceType } : {}),
                ...(syncMeta.directoryHygieneStatus
                  ? { directoryHygieneStatus: syncMeta.directoryHygieneStatus }
                  : {}),
                ...(syncMeta.excludeFromOutreach ? { excludeFromOutreach: true } : {}),
                ...(syncMeta.evidenceSnippet ? { evidenceSnippet: syncMeta.evidenceSnippet } : {}),
                ...(syncMeta.evidenceSourceUrl
                  ? { evidenceSourceUrl: syncMeta.evidenceSourceUrl }
                  : {}),
                ...(syncMeta.domainConfidenceTier
                  ? { domainConfidenceTier: syncMeta.domainConfidenceTier }
                  : {}),
                ...(syncMeta.operatorGroupKey
                  ? { operatorGroupKey: syncMeta.operatorGroupKey }
                  : {}),
                ...(syncMeta.venueRollupCount !== null && syncMeta.venueRollupCount !== undefined
                  ? { venueRollupCount: syncMeta.venueRollupCount }
                  : {}),
                ...(syncMeta.isMultiVenueOperator !== null &&
                syncMeta.isMultiVenueOperator !== undefined
                  ? { isMultiVenueOperator: syncMeta.isMultiVenueOperator }
                  : {}),
                ...(syncMeta.multiVenuePitchHook
                  ? { multiVenuePitchHook: syncMeta.multiVenuePitchHook }
                  : {}),
                ...(syncMeta.localePreference
                  ? { localePreference: syncMeta.localePreference }
                  : {}),
                ...(syncMeta.localizedOutreachDraft
                  ? { localizedOutreachDraft: syncMeta.localizedOutreachDraft }
                  : {}),
                ...(syncMeta.previewUrl ? { previewUrl: syncMeta.previewUrl } : {}),
                ...(syncMeta.peakCrunchTrigger
                  ? { peakCrunchTrigger: syncMeta.peakCrunchTrigger }
                  : {}),
                ...(syncMeta.operationalHookLine
                  ? { operationalHookLine: syncMeta.operationalHookLine }
                  : {}),
                ...(syncMeta.switchIntent !== null && syncMeta.switchIntent !== undefined
                  ? { switchIntent: syncMeta.switchIntent }
                  : {}),
                ...(syncMeta.competitorMentioned
                  ? { competitorMentioned: syncMeta.competitorMentioned }
                  : {}),
                ...(syncMeta.buyingWindowTier !== null &&
                syncMeta.buyingWindowTier !== undefined
                  ? { buyingWindowTier: syncMeta.buyingWindowTier }
                  : {}),
                ...(syncMeta.daysUntilEvent !== null && syncMeta.daysUntilEvent !== undefined
                  ? { daysUntilEvent: syncMeta.daysUntilEvent }
                  : {}),
                ...(syncMeta.eventKickoffDate
                  ? { eventKickoffDate: syncMeta.eventKickoffDate }
                  : {}),
                ...(syncMeta.nonprofitEin ? { nonprofitEin: syncMeta.nonprofitEin } : {}),
                ...(syncMeta.nonprofitRevenueDollars !== null &&
                syncMeta.nonprofitRevenueDollars !== undefined
                  ? { nonprofitRevenueDollars: syncMeta.nonprofitRevenueDollars }
                  : {}),
                ...(syncMeta.roiCalculatorUrl
                  ? { roiCalculatorUrl: syncMeta.roiCalculatorUrl }
                  : {}),
                ...(syncMeta.clubJaqkDemoUrl ? { clubJaqkDemoUrl: syncMeta.clubJaqkDemoUrl } : {}),
                ...(syncMeta.instagramHandle ? { instagramHandle: syncMeta.instagramHandle } : {}),
                ...(syncMeta.whalePreviewSlug
                  ? { whalePreviewSlug: syncMeta.whalePreviewSlug }
                  : {}),
                ...(syncMeta.whalePreviewUrl ? { whalePreviewUrl: syncMeta.whalePreviewUrl } : {}),
                ...(syncMeta.whalePreviewPoster
                  ? { whalePreviewPoster: syncMeta.whalePreviewPoster }
                  : {}),
                ...(syncMeta.whalePreviewMp4 ? { whalePreviewMp4: syncMeta.whalePreviewMp4 } : {}),
                ...(syncMeta.whalePreviewGif ? { whalePreviewGif: syncMeta.whalePreviewGif } : {}),
                ...(syncMeta.licenseNumber ? { licenseNumber: syncMeta.licenseNumber } : {}),
                ...(syncMeta.isAnnualGalaRecapLead !== null &&
                syncMeta.isAnnualGalaRecapLead !== undefined
                  ? { isAnnualGalaRecapLead: syncMeta.isAnnualGalaRecapLead }
                  : {}),
                ...(syncMeta.eligibleForPublicDirectory !== null &&
                syncMeta.eligibleForPublicDirectory !== undefined
                  ? { eligibleForPublicDirectory: syncMeta.eligibleForPublicDirectory }
                  : {}),
                ...(syncMeta.quarantinedEmail
                  ? { quarantinedEmail: syncMeta.quarantinedEmail }
                  : {}),
                ...(syncMeta.extractorVersion
                  ? { extractorVersion: syncMeta.extractorVersion }
                  : {}),
                ...(syncMeta.facebookUrl ? { facebookUrl: syncMeta.facebookUrl } : {}),
                ...(syncMeta.instagramUrl ? { instagramUrl: syncMeta.instagramUrl } : {}),
                ...(syncMeta.contactFormUrl ? { contactFormUrl: syncMeta.contactFormUrl } : {}),
                ...(syncMeta.prospectTimezone
                  ? { prospectTimezone: syncMeta.prospectTimezone }
                  : {}),
              },
              nowIso,
            })
            .catch((enqueueErr) => {
              outreachEnqueueErrors += 1;
              console.warn(
                '[growth-lead-ingest] upsertScrapedLeadAndEnqueueOutreach failed:',
                enqueueErr?.message || enqueueErr
              );
              return null;
            });
        }
      }
    }

    const ingestRecordedAt = new Date().toISOString();
    const ingestDurationMs = Math.max(0, Date.now() - ingestStartedMs);
    if (!dryRun) {
      await recordGrowthCronModeTelemetry('growth-lead-ingest', {
        status: 'success',
        durationMs: ingestDurationMs,
        metadata: {
          mode: 'growth-ingest',
          recordedAt: ingestRecordedAt,
          durationMs: ingestDurationMs,
          received: rawLeads.length,
          ingestedCount: saved.length,
          rejectedCount: rejected.length,
          outreachEnqueueErrors,
        },
      });
    }

    return res.status(200).json({
      ok: true,
      success: true,
      mode: 'growth-ingest',
      received: rawLeads.length,
      ingestedCount: saved.length,
      rejectedCount: rejected.length,
      outreachEnqueueErrors,
      saved,
      rejected,
    });
  } catch (err) {
    console.error('[growth-lead-ingest]', err?.message || err);
    return res.status(500).json({ ok: false, success: false, error: String(err?.message || err) });
  }
}

async function jaqkDemoHeartbeatHandler(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return res.status(500).json({ error: 'Server Misconfigured' });
  }
  if (!authorizedAlert(req, cronSecret)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.method && req.method !== 'GET' && req.method !== 'POST') {
    if (typeof res?.setHeader === 'function') res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const startedMs = Date.now();
  try {
    const dryRun = req.query?.dry === '1';
    const runHeartbeat = growthLifecycle.runClubJaqk24x7FloorHeartbeatFromHub;
    if (typeof runHeartbeat !== 'function') {
      return res.status(503).json({ success: false, error: 'Club JAQK Heartbeat Unavailable' });
    }
    const summary = await runHeartbeat(supabase, { dryRun });
    const durationMs = Math.max(0, Date.now() - startedMs);
    const recordedAt = new Date().toISOString();
    if (!dryRun) {
      await recordGrowthCronModeTelemetry('jaqk-demo-heartbeat', {
        status: summary?.ok ? 'success' : 'error',
        durationMs,
        errorMessage: summary?.ok ? null : summary?.error || 'jaqk_heartbeat_failed',
        metadata: {
          mode: 'jaqk-demo-heartbeat',
          dryRun,
          recordedAt,
          durationMs,
          venueId: summary?.venueId || 1996,
          runningCashGames: Number(summary?.runningCashGamesCount ?? summary?.runningCashGames ?? 0),
          waitlistCount: Number(summary?.waitlistCount || 0),
          tournamentsMaintained: Number(
            summary?.tournamentsMaintained ??
              (Number(summary?.registrationTournamentsCount || 0) +
                Number(summary?.completedTodayCount || 0) +
                (summary?.runningTournamentLevel ? 1 : 0))
          ),
        },
      });
    }
    return res.status(summary?.ok ? 200 : 500).json({ success: Boolean(summary?.ok), ...summary });
  } catch (err) {
    console.error('[jaqk-demo-heartbeat]', err?.message || err);
    return res.status(500).json({ success: false, error: String(err?.message || err) });
  }
}

async function growthWatchdogHandler(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return res.status(500).json({ error: 'Server Misconfigured' });
  }
  if (!authorizedAlert(req, cronSecret)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.method && req.method !== 'GET' && req.method !== 'POST') {
    if (typeof res?.setHeader === 'function') res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const startedMs = Date.now();
  try {
    const dryRun = req.query?.dry === '1';
    const scorecard = req.query?.scorecard === '1';
    const runWatchdog = growthLifecycle.runGrowthPipelineWatchdog;
    if (typeof runWatchdog !== 'function') {
      return res.status(503).json({ success: false, error: 'Growth Pipeline Watchdog Unavailable' });
    }
    const summary = await runWatchdog(supabase, {
      dryRun,
      scorecard,
      skipDnsNetworkCheck: dryRun,
    });
    const durationMs = Math.max(0, Date.now() - startedMs);
    const recordedAt = new Date().toISOString();
    if (!dryRun) {
      await recordGrowthCronModeTelemetry('growth-pipeline-watchdog', {
        status: summary?.ok ? 'success' : 'error',
        durationMs,
        errorMessage: summary?.ok ? null : summary?.error || 'growth_watchdog_failed',
        metadata: {
          mode: 'growth-watchdog',
          dryRun,
          scorecard,
          recordedAt,
          durationMs,
          healthy: Boolean(summary?.healthy),
          queuedCount: Number(summary?.queuedCount || 0),
          sentLast18h: Number(summary?.sentLast18h || 0),
          anomaliesCount: Number(summary?.anomalies?.length || 0),
          ownerAlertSent: Boolean(summary?.ownerAlertSent),
          scorecardDelivered: Boolean(summary?.scorecardDelivered),
        },
      });
    }
    return res.status(summary?.ok ? 200 : 500).json({
      success: Boolean(summary?.ok),
      mode: 'growth-watchdog',
      ...summary,
    });
  } catch (err) {
    console.error('[growth-pipeline-watchdog]', err?.message || err);
    return res.status(500).json({ success: false, error: String(err?.message || err) });
  }
}

async function growthVenueBackfillHandler(req, res) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return res.status(500).json({ error: 'Server Misconfigured' });
  }
  if (!authorizedAlert(req, cronSecret)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.method && req.method !== 'GET' && req.method !== 'POST') {
    if (typeof res?.setHeader === 'function') res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const startedMs = Date.now();
  try {
    const dryRun = req.query?.dry === '1';
    const rawLimit = Number(req.query?.limit || req.body?.maxVenues || 25);
    const maxVenues = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.round(rawLimit))) : 25;
    const runBackfill = growthLifecycle.backfillUnqueuedPokerVenues;
    if (typeof runBackfill !== 'function') {
      return res.status(503).json({ success: false, error: 'Venue Contact Backfill Unavailable' });
    }
    const summary = await runBackfill(supabase, {
      maxVenues,
      dryRun,
      nowIso: new Date().toISOString(),
    });
    const durationMs = Math.max(0, Date.now() - startedMs);
    const recordedAt = new Date().toISOString();
    if (!dryRun) {
      await recordGrowthCronModeTelemetry('growth-venue-backfill', {
        status: summary?.ok ? 'success' : 'error',
        durationMs,
        errorMessage: summary?.ok ? null : summary?.error || 'venue_backfill_failed',
        metadata: {
          mode: 'growth-venue-backfill',
          dryRun,
          recordedAt,
          durationMs,
          maxVenues,
          scanned: Number(summary?.scanned || 0),
          emailsExtracted: Number(summary?.emailsExtracted || 0),
          queuedCount: Number(summary?.queuedCount || 0),
          disqualifiedCount: Number(summary?.disqualifiedCount || 0),
          cursorStampedCount: Number(summary?.cursorStampedCount || 0),
          extractorVersion: Number(summary?.extractorVersion || 22),
        },
      });
    }
    return res.status(summary?.ok ? 200 : 500).json({
      success: Boolean(summary?.ok),
      mode: 'growth-venue-backfill',
      ...summary,
    });
  } catch (err) {
    console.error('[growth-venue-backfill]', err?.message || err);
    return res.status(500).json({ success: false, error: String(err?.message || err) });
  }
}

// cron telemetry (2026-08-14): cron_health_log had readers, a dashboard and a
// UNIQUE key — and no writer anywhere, ever. This wrapper is the supply side;
// it is fail-open and skips unauthorized (401/403) hits.
const liveReminders = withCronHealth('live-reminders', handler);
const microTaskReminders = withCronHealth('micro-task-reminders', microTaskHandler);
const growthEventReminders = withCronHealth('growth-event-reminders', growthEventRemindersHandler);
const growthHarvester = withCronHealth('growth-lead-harvester', growthHarvesterHandler);
const growthMorningPlaybook = withCronHealth('growth-morning-playbook', growthMorningPlaybookHandler);
const growthIngest = withCronHealth('growth-lead-ingest', growthIngestHandler);
const jaqkDemoHeartbeat = withCronHealth('jaqk-demo-heartbeat', jaqkDemoHeartbeatHandler);
const growthWatchdog = withCronHealth('growth-pipeline-watchdog', growthWatchdogHandler);
const growthVenueBackfill = withCronHealth('growth-venue-backfill', growthVenueBackfillHandler);

export default function reminders(req, res) {
  if (typeof res?.setHeader === 'function') {
    res.setHeader('Cache-Control', 'private, no-store');
  }
  if (req.query?.mode === 'micro-tasks') return microTaskReminders(req, res);
  if (req.query?.mode === 'growth-events') return growthEventReminders(req, res);
  if (req.query?.mode === 'growth-harvester') return growthHarvester(req, res);
  if (req.query?.mode === 'growth-morning-playbook') return growthMorningPlaybook(req, res);
  if (req.query?.mode === 'growth-ingest') return growthIngest(req, res);
  if (req.query?.mode === 'jaqk-demo-heartbeat') return jaqkDemoHeartbeat(req, res);
  if (req.query?.mode === 'growth-watchdog') return growthWatchdog(req, res);
  if (req.query?.mode === 'growth-venue-backfill') return growthVenueBackfill(req, res);
  return liveReminders(req, res);
}
