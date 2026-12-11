/**
 * Venue Scraper — Trigger Endpoint
 * 
 * Orchestrates Manus AI to scrape venue websites (Tier 1)
 * and aggregator sites (Tier 2 fallback) for daily tournaments, news, and updates.
 * 
 * PRIORITY ORDER:
 *   1. Venue direct website (most current — venue controls it)
 *   2. Aggregator URL (fallback — often outdated)
 *   3. Live data feeds (future — live wait list data)
 *
 * Called by GitHub Actions every 3 days (Mon/Thu midnight EST)
 *
 * Auth: header x-venue-scraper-key: VENUE_SCRAPER_SECRET (header only since 2026-12-08)
 *
 * Manus prompts carry a short-lived, batch-scoped HMAC token (never the raw
 * shared secret) for the receive endpoint. Optional cursor params —
 * ?tier=website|pokeratlas, ?offset=, ?limit= — chunk a large run across
 * invocations; the response returns next_offset when more tasks remain.
 */

import { createHmac, timingSafeEqual } from 'crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import allVenuesData from '../../../public/data/poker-venue-directory-snapshot.json';
// Pure, so the "did this run produce anything" rule is testable by running it.
import { isTotalDispatchFailure } from '../../../src/lib/scraperRunOutcome.js';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

// ~33 Manus tasks for 483 venues. Dispatched concurrently below, but keep the
// generous ceiling so a slow Manus API can't truncate the run mid-batch.
export const config = { maxDuration: 300 };

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        // Service role ONLY — the anon key cannot write scraper_runs and would
        // make a misconfigured deploy look healthy while logging nothing.
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const VENUE_SCRAPER_SECRET = process.env.VENUE_SCRAPER_SECRET;
const MANUS_API_KEY = process.env.MANUS_API_KEY;
const MANUS_API_URL = process.env.MANUS_API_URL || 'https://api.manus.im/v1';

// How many venues per Manus task (cost optimization)
const BATCH_SIZE = 15;
// How many Manus task creations to run in parallel (bursts are accepted).
const DISPATCH_CONCURRENCY = 5;
// Pause between concurrent waves so we stay polite to the Manus API.
const WAVE_DELAY_MS = 500;
// Per-batch write tokens expire after 72h — one full 3-day scrape cycle.
const TOKEN_TTL_SECONDS = 72 * 60 * 60;

/**
 * Mints a short-lived, batch-scoped write token instead of handing the raw
 * VENUE_SCRAPER_SECRET to a third-party agent. Verified by
 * pages/api/venue-scraper/receive.js (verifyBatchToken).
 */
function mintBatchToken(batchId) {
    const payload = Buffer.from(
        JSON.stringify({ b: String(batchId), e: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS }),
    ).toString('base64url');
    const signature = createHmac('sha256', VENUE_SCRAPER_SECRET).update(payload).digest('hex');
    return `${payload}.${signature}`;
}

function scraperKeyMatches(provided, expected) {
    if (typeof provided !== 'string' || typeof expected !== 'string' || !expected) return false;
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
    try {
        if (req.method !== 'GET' && req.method !== 'POST') {
            return res.status(405).json({ error: 'GET or POST only' });
        }

        // Auth. Header only, compared in constant time (2026-12-08, review
        // F6.9): `?key=` wrote the long-lived secret into Vercel, CDN and
        // proxy access logs. The one caller, .github/workflows/venue-scraper.yml,
        // already sends x-venue-scraper-key. An unset secret refuses everyone.
        if (!scraperKeyMatches(req.headers['x-venue-scraper-key'], VENUE_SCRAPER_SECRET)) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        if (!MANUS_API_KEY) {
            return res.status(500).json({ error: 'MANUS_API_KEY not configured' });
        }

        /* FAIL ON A MALFORMED KEY HERE, NOT FORTY TIMES DOWNSTREAM.
         *
         * Manus rejects the current production value with "token is malformed:
         * token contains an invalid number of segments" - a JWT-shape
         * complaint. A JWT is three dot-separated base64url segments, so the
         * shape is cheap to check and the failure becomes one clear message
         * instead of forty 401s buried in a summary that claimed success.
         *
         * Shape only. Never log, echo or return the value; whether it is VALID
         * is Manus's to say. Rotating it is Dan's - agents do not set
         * credentials (World Hub CLAUDE.md, Club Arena 10.84 rule 1). */
        if (MANUS_API_KEY.split('.').length !== 3) {
            console.error('[Venue Scraper] MANUS_API_KEY is not a three-segment JWT');
            return res.status(500).json({
                error:
                    'MANUS_API_KEY is malformed: expected a three-segment JWT. Set it in the ' +
                    'smarter.poker Vercel project (Production) and redeploy.',
            });
        }

        if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
            console.warn('[Venue Scraper] SUPABASE_SERVICE_ROLE_KEY missing - refusing to run as anon');
            return res.status(500).json({ error: 'Server misconfigured: service role key unavailable' });
        }

        // Optional cursor params so a very large run can be chunked across
        // multiple invocations: ?offset=20&limit=20 dispatches tasks 20..39.
        const taskOffset = Math.max(0, parseInt(req.query.offset, 10) || 0);
        const parsedLimit = parseInt(req.query.limit, 10);
        const taskLimit = !isNaN(parsedLimit) && parsedLimit > 0 ? parsedLimit : null;
        const tierFilter = req.query.tier ? String(req.query.tier) : null;

        // ── Load all venues from JSON (the listed directory) ──
        // The listed directory (snapshot of the live directory, refreshed at
        // every build). Its PokerAtlas identity is the slug; the URL is built
        // from it, never copied from a stale export.
        const allVenues = (allVenuesData?.venues || []).map(v => ({
            ...v,
            poker_atlas_url: v.pokeratlas_slug
                ? `https://www.pokeratlas.com/poker-room/${v.pokeratlas_slug}/tournaments`
                : null,
        }));

        if (allVenues.length === 0) {
            return res.status(200).json({ success: true, message: 'No venues found', count: 0 });
        }

        // ── Tier 1: Venues with direct websites (PRIMARY) ──
        const tier1 = allVenues.filter(v => v.website && v.website.trim().length > 3);
        
        // ── Tier 2: Venues with aggregator URL but NO direct website (FALLBACK) ──
        const tier2 = allVenues.filter(v => 
            (!v.website || v.website.trim().length <= 3) && 
            v.poker_atlas_url && v.poker_atlas_url.trim().length > 5
        );

        // ── Tier 3: Venues with no source (will be addressed by source discovery) ──
        const tier3 = allVenues.filter(v => 
            (!v.website || v.website.trim().length <= 3) && 
            (!v.poker_atlas_url || v.poker_atlas_url.trim().length <= 5)
        );

        console.debug(`[Venue Scraper] Tier 1 (website): ${tier1.length}, Tier 2 (aggregator): ${tier2.length}, Tier 3 (no source): ${tier3.length}`);

        // ── Build Manus tasks in batches ──
        const receiveUrl = `https://smarter.poker/api/venue-scraper/receive`;
        const runId = Date.now().toString(36);
        const tasks = [];
        let taskIndex = 0;

        // Batch Tier 1 venues (direct websites)
        for (let i = 0; i < tier1.length && tierFilter !== 'pokeratlas'; i += BATCH_SIZE) {
            const batch = tier1.slice(i, i + BATCH_SIZE);
            taskIndex++;
            const batchId = `${runId}-${taskIndex}`;
            const batchToken = mintBatchToken(batchId);

            const venueList = batch.map(v => {
                const url = v.website.startsWith('http') ? v.website : `https://${v.website}`;
                return `  - Venue ID: ${v.id}, Name: "${v.name}", City: ${v.city}, State: ${v.state}, URL: ${url}`;
            }).join('\n');

            const prompt = `You are a poker venue data extractor. Visit each venue website below and extract their DAILY TOURNAMENT SCHEDULE and any current PROMOTIONS or NEWS.

VENUES TO SCRAPE (Tier 1 - Direct Websites):
${venueList}

For EACH venue, extract:
1. DAILY TOURNAMENTS: day_of_week, start_time, buy_in (number), game_type (NLH/PLO/etc), format (Freezeout/Re-entry/etc), guaranteed (number), notes
2. NEWS/PROMOTIONS: title, content (brief summary), any relevant dates

RULES:
- ONLY extract data that is EXPLICITLY shown on the page. NEVER guess or assume.
- If a venue has no tournament schedule visible, report tournaments as empty array.
- If a venue website is down or unreachable, report status as "failed" and move on.
- Buy-in values must be numbers only (e.g., 120 not "$120").
- Guaranteed values must be numbers only.

When done, POST the results to: ${receiveUrl}
Use header: x-venue-scraper-key: ${batchToken}
Content-Type: application/json

POST body format:
{
  "batch_id": "${batchId}",
  "source_tier": "website",
  "venues": [
    {
      "venue_id": 123,
      "status": "success",
      "source_url": "https://venue-website.com",
      "tournaments": [
        { "day_of_week": "Monday", "start_time": "6:15 PM", "buy_in": 120, "game_type": "NLH", "format": "Freezeout", "guaranteed": 5000, "notes": "Re-entry allowed" }
      ],
      "news": [
        { "title": "Spring Series Announced", "content": "10-event series starting April 1", "published_at": null }
      ]
    }
  ]
}`;

            tasks.push({ prompt, batch, tier: 'website', index: taskIndex, batchId });
        }

        // Batch Tier 2 venues (aggregator fallback)
        for (let i = 0; i < tier2.length && tierFilter !== 'website'; i += BATCH_SIZE) {
            const batch = tier2.slice(i, i + BATCH_SIZE);
            taskIndex++;
            const batchId = `${runId}-${taskIndex}`;
            const batchToken = mintBatchToken(batchId);

            const venueList = batch.map(v =>
                `  - Venue ID: ${v.id}, Name: "${v.name}", City: ${v.city}, State: ${v.state}, URL: ${v.poker_atlas_url}`
            ).join('\n');

            const prompt = `You are a poker venue data extractor. Visit each aggregator page below and extract the DAILY TOURNAMENT SCHEDULE.

VENUES TO SCRAPE (Tier 2 - Aggregator Fallback):
${venueList}

For EACH venue, extract:
1. DAILY TOURNAMENTS: day_of_week, start_time, buy_in (number), game_type, format, guaranteed (number), notes

RULES:
- ONLY extract data explicitly shown on the page. NEVER guess.
- If tournament schedule is not visible, report empty array.
- Buy-in and guaranteed values must be numbers only.

When done, POST results to: ${receiveUrl}
Header: x-venue-scraper-key: ${batchToken}
Content-Type: application/json

POST body format:
{
  "batch_id": "${batchId}",
  "source_tier": "pokeratlas",
  "venues": [
    {
      "venue_id": 123,
      "status": "success",
      "source_url": "https://pokeratlas.com/...",
      "tournaments": [...],
      "news": []
    }
  ]
}`;

            tasks.push({ prompt, batch, tier: 'pokeratlas', index: taskIndex, batchId });
        }

        // Apply the optional cursor window so a single invocation stays well
        // inside the serverless time budget.
        const dispatchTasks = taskLimit
            ? tasks.slice(taskOffset, taskOffset + taskLimit)
            : tasks.slice(taskOffset);
        const nextOffset = taskOffset + dispatchTasks.length;
        const hasMore = nextOffset < tasks.length;

        // ── Open the run log BEFORE dispatching so a timeout still leaves a trace ──
        const startedAt = new Date().toISOString();
        let runLogId = null;
        try {
            const { data: runRow, error: runErr } = await getSupabase()
              .from('scraper_runs')
              .insert({
                    source: 'venue-scraper-trigger',
                    status: 'running',
                    stats: {
                        tier1_count: tier1.length,
                        tier2_count: tier2.length,
                        tier3_count: tier3.length,
                        total_tasks: tasks.length,
                        dispatching: dispatchTasks.length,
                        offset: taskOffset,
                    },
                    metadata: { run_id: runId, tier: tierFilter },
                    started_at: startedAt,
                })
              .select('id')
              .maybeSingle();
            if (runErr) console.warn('[Supabase] scraper_runs insert failed:', runErr.message);
            runLogId = runRow?.id ?? null;
        } catch (logErr) {
            console.warn('[Venue Scraper] Failed to open run log:', logErr.message);
        }

        // ── Send tasks to Manus AI (concurrent waves — sequential 2s sleeps blew
        //    past the serverless timeout and silently dropped later batches) ──
        let tasksCreated = 0;
        const errors = [];

        async function dispatchTask(task) {
            const manusRes = await fetch(`${MANUS_API_URL}/tasks`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${MANUS_API_KEY}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    prompt: task.prompt,
                    metadata: {
                        type: 'venue_scrape',
                        tier: task.tier,
                        batch_index: task.index,
                        batch_id: task.batchId,
                        venue_count: task.batch.length,
                        venue_ids: task.batch.map(v => v.id),
                    }
                }),
            });

            if (!manusRes.ok) {
                const errText = await manusRes.text();
                throw new Error(`${manusRes.status} - ${errText}`);
            }
            console.debug(`[Venue Scraper] Created Manus task ${task.index} (${task.tier}): ${task.batch.length} venues`);
        }

        for (let i = 0; i < dispatchTasks.length; i += DISPATCH_CONCURRENCY) {
            const wave = dispatchTasks.slice(i, i + DISPATCH_CONCURRENCY);
            const settled = await Promise.allSettled(wave.map(t => dispatchTask(t)));
            settled.forEach((outcome, idx) => {
                if (outcome.status === 'fulfilled') {
                    tasksCreated++;
                } else {
                    const task = wave[idx];
                    errors.push(`Task ${task?.index ?? '?'}: ${outcome.reason?.message || outcome.reason}`);
                }
            });
            if (i + DISPATCH_CONCURRENCY < dispatchTasks.length) {
                await new Promise(r => setTimeout(r, WAVE_DELAY_MS));
            }
        }

        // ── Close the run log ──
        const finalStats = {
            tier1_count: tier1.length,
            tier2_count: tier2.length,
            tier3_count: tier3.length,
            total_tasks: tasks.length,
            dispatched: dispatchTasks.length,
            tasks_created: tasksCreated,
            errors: errors.length,
            offset: taskOffset,
            next_offset: hasMore ? nextOffset : null,
        };
        try {
            /* THE RUN RECORD MUST AGREE WITH THE HTTP ANSWER (2026-09-07).
             *
             * The status code was fixed to 502 on a total dispatch failure, and
             * this was left saying 'partial' - so `scraper_runs`, which is what
             * a dashboard reads, still described five weeks of forty-out-of-
             * forty 401s as a partially successful run. Two truths about the
             * same event is how the failure stayed invisible in the first
             * place. 'partial' means some work was created; none is 'failed'. */
            const finalStatus = isTotalDispatchFailure(dispatchTasks.length, tasksCreated)
                ? 'failed'
                : errors.length === 0
                  ? 'success'
                  : 'partial';
            const supabase = getSupabase();
            const { error: err_scraper_runs_w7wdm } = runLogId
                ? await supabase
                    .from('scraper_runs')
                    .update({
                        status: finalStatus,
                        stats: finalStats,
                        metadata: { run_id: runId, tier: tierFilter, errors: errors.slice(0, 10) },
                        completed_at: new Date().toISOString(),
                    })
                    .eq('id', runLogId)
                : await supabase
                    .from('scraper_runs')
                    .insert({
                        source: 'venue-scraper-trigger',
                        status: finalStatus,
                        stats: finalStats,
                        metadata: { run_id: runId, tier: tierFilter, errors: errors.slice(0, 10) },
                        started_at: startedAt,
                    });
            if (err_scraper_runs_w7wdm) console.warn('[Supabase] Silent mutation failed in scraper_runs:', err_scraper_runs_w7wdm.message);
        } catch (logErr) {
            console.warn('[Venue Scraper] Failed to log run:', logErr.message);
        }

        /* ═══ A RUN THAT DISPATCHED NOTHING DID NOT SUCCEED (2026-09-07) ═════
         *
         * This returned `success: true` with HTTP 200 whatever happened. On
         * 2026-09-07 every one of forty Manus dispatches came back
         *
         *   401 {"code":16,"message":"invalid token: token is malformed:
         *        token contains an invalid number of segments"}
         *
         * and this endpoint answered `{"success":true, tasks_created:0,
         * errors:40}`. The credential has been broken since 2026-08-03 and the
         * workflow has failed 11 consecutive scheduled runs over five weeks,
         * caught ONLY by a shell health gate in a workflow nobody watches.
         * Anything else calling this endpoint was told the run worked.
         *
         * Productivity, not the absence of errors, is the test - the same rule
         * the poker-series gate now uses. Partial failure stays 200 with
         * `success: true` and a visible error list, because dispatching 39 of
         * 40 IS a successful run with a problem in it. Dispatching zero is not
         * a run at all.
         */
        const dispatchedNothing = isTotalDispatchFailure(dispatchTasks.length, tasksCreated);
        if (dispatchedNothing) {
            console.error(
                `[Venue Scraper] every dispatch failed (${errors.length}/${dispatchTasks.length}); ` +
                'returning 502 so the caller cannot read this as a successful run'
            );
        }

        return res.status(dispatchedNothing ? 502 : 200).json({
            success: !dispatchedNothing,
            ...(dispatchedNothing
                ? {
                      error:
                          'every task dispatch failed - no work was created. The usual cause is ' +
                          'a malformed or expired MANUS_API_KEY in the production environment.',
                  }
                : {}),
            summary: {
                tier1_venues: tier1.length,
                tier2_venues: tier2.length,
                tier3_no_source: tier3.length,
                total_tasks: tasks.length,
                tasks_dispatched: dispatchTasks.length,
                tasks_created: tasksCreated,
                errors: errors.length,
                next_offset: hasMore ? nextOffset : null,
                has_more: hasMore,
            },
            errors: errors.slice(0, 5),
        });

    } catch (err) {
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Venue Scraper Trigger Error]', err);
        if (!res.headersSent) return res.status(500).json({ error: err.message });
    }
}
