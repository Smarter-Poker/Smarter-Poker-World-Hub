#!/usr/bin/env node
/**
 * Read-Only 7:50 PM CT Live HTTP Pre-Flight Verification CLI for Smarter.Poker Trivia.
 *
 * Strictly GET-only: never submits answers, never enters tournaments, never
 * mutates wallets or sessions. Verifies live production endpoints, status codes,
 * Nightly 100-Diamond pricing, Server-Timing instrumentation, ICS calendar feed,
 * and public SEO quiz availability.
 *
 * Usage:
 *   node scripts/trivia/verify-nightly-preflight-http.mjs --base=https://smarter.poker
 */

export const DEFAULT_PREFLIGHT_BASE = 'https://smarter.poker';

export function parsePreflightArgs(argv = []) {
    let base = DEFAULT_PREFLIGHT_BASE;
    let timeoutMs = 15000;
    for (const arg of argv) {
        if (typeof arg !== 'string') continue;
        if (arg.startsWith('--base=')) {
            const candidate = arg.slice('--base='.length).trim().replace(/\/+$/, '');
            if (!/^https?:\/\/[^/\s]+/i.test(candidate)) {
                throw new Error(`Invalid --base URL: ${candidate}`);
            }
            base = candidate;
        } else if (arg.startsWith('--timeoutMs=')) {
            const parsed = Number.parseInt(arg.slice('--timeoutMs='.length), 10);
            if (Number.isFinite(parsed) && parsed >= 1000 && parsed <= 60000) {
                timeoutMs = parsed;
            }
        }
    }
    return { base, timeoutMs };
}

export function buildPreflightSpecs(base = DEFAULT_PREFLIGHT_BASE) {
    const root = String(base || DEFAULT_PREFLIGHT_BASE).replace(/\/+$/, '');
    return [
        {
            id: 'health',
            url: `${root}/api/health`,
            validate: async (res) => {
                const body = await res.json().catch(() => null);
                const sha = body?.commitSha || body?.version?.sha || null;
                return {
                    passed: res.status === 200 && Boolean(sha),
                    detail: sha ? `HTTP 200 | SHA ${String(sha).slice(0, 12)}` : `HTTP ${res.status} | Missing commitSha`,
                };
            },
        },
        {
            id: 'tournaments_page',
            url: `${root}/hub/trivia/tournaments`,
            validate: async (res) => {
                const text = await res.text();
                return {
                    passed: res.status === 200 && /Nightly/i.test(text),
                    detail: `HTTP ${res.status} | ${text.length} bytes`,
                };
            },
        },
        {
            id: 'nightly_schedule',
            url: `${root}/api/trivia/nightly/schedule?days=7`,
            validate: async (res, context) => {
                const serverTiming = res.headers.get('server-timing') || '';
                const cacheControl = res.headers.get('cache-control') || '';
                const body = await res.json().catch(() => null);
                const instances = Array.isArray(body?.instances) ? body.instances : [];
                const upcoming = instances.find((ev) => ev && !['settled', 'cancelled'].includes(ev.state)) || instances[0] || null;
                const unsettled = instances.find((ev) => (
                    ev
                    && ev.tournamentId
                    && !['settled', 'cancelled'].includes(String(ev.state || '').toLowerCase())
                )) || null;
                if (context && unsettled?.tournamentId) {
                    context.upcomingUnsettledId = String(unsettled.tournamentId);
                }
                const feeOk = upcoming ? Number(upcoming.entryFee) === 100 : false;
                const timingOk = /total;dur=/i.test(serverTiming);
                return {
                    passed: res.status === 200 && body?.success === true && feeOk && timingOk,
                    detail: `HTTP ${res.status} | Fee=${upcoming?.entryFee ?? 'none'} | Server-Timing=${serverTiming || 'missing'} | Cache=${cacheControl}`,
                };
            },
        },
        {
            id: 'pvp_ratings',
            url: `${root}/api/trivia/pvp/ratings?limit=10`,
            validate: async (res) => {
                const serverTiming = res.headers.get('server-timing') || '';
                const cacheControl = res.headers.get('cache-control') || '';
                const body = await res.json().catch(() => null);
                const timingOk = /total;dur=/i.test(serverTiming);
                return {
                    passed: res.status === 200 && body?.success === true && Array.isArray(body?.leaderboard) && timingOk,
                    detail: `HTTP ${res.status} | Leaderboard=${Array.isArray(body?.leaderboard) ? body.leaderboard.length : 0} | Server-Timing=${serverTiming || 'missing'} | Cache=${cacheControl}`,
                };
            },
        },
        {
            id: 'championship_standings',
            url: `${root}/api/trivia/championship?limit=10`,
            validate: async (res) => {
                const serverTiming = res.headers.get('server-timing') || '';
                const cacheControl = res.headers.get('cache-control') || '';
                const body = await res.json().catch(() => null);
                const timingOk = /total;dur=/i.test(serverTiming);
                return {
                    passed: res.status === 200 && body?.success === true && Array.isArray(body?.items) && timingOk,
                    detail: `HTTP ${res.status} | Standings=${Array.isArray(body?.items) ? body.items.length : 0} | Server-Timing=${serverTiming || 'missing'} | Cache=${cacheControl}`,
                };
            },
        },
        {
            id: 'nightly_calendar_ics',
            url: `${root}/api/trivia/nightly-calendar.ics`,
            validate: async (res) => {
                const contentType = res.headers.get('content-type') || '';
                const text = await res.text();
                const ok = res.status === 200 && /text\/calendar/i.test(contentType) && text.includes('BEGIN:VCALENDAR') && text.includes('RRULE:FREQ=DAILY');
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | Content-Type=${contentType}`,
                };
            },
        },
        {
            id: 'seo_quiz_index',
            url: `${root}/hub/trivia/quiz`,
            validate: async (res) => {
                const text = await res.text();
                const ok = res.status === 200 && text.includes('CollectionPage') && text.includes('ItemList');
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | CollectionPage+ItemList=${ok}`,
                };
            },
        },
        {
            id: 'seo_quiz_topic',
            url: `${root}/hub/trivia/quiz/icm-bubble-basics`,
            validate: async (res) => {
                const text = await res.text();
                const ok = res.status === 200 && text.includes('application/ld+json');
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | JSON-LD=${text.includes('application/ld+json')}`,
                };
            },
        },
        {
            id: 'og_tool_card',
            url: `${root}/api/og/tool-card?tool=trivia&badge=8+PM+CT+NIGHTLY&title=Nightly+Poker+Trivia`,
            validate: async (res) => {
                const contentType = res.headers.get('content-type') || '';
                const ok = res.status === 200 && /image\/png/i.test(contentType);
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | Content-Type=${contentType || 'missing'}`,
                };
            },
        },
        {
            id: 'sitemap_trivia_quiz',
            url: `${root}/sitemap.xml`,
            validate: async (res) => {
                const text = await res.text();
                const hasHub = text.includes('/hub/trivia/quiz</loc>');
                const hasTopic = text.includes('/hub/trivia/quiz/icm-bubble-basics</loc>');
                const ok = res.status === 200 && hasHub && hasTopic;
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | QuizHub=${hasHub} | SampleTopic=${hasTopic}`,
                };
            },
        },
        {
            id: 'embed_quiz_no_xfo',
            url: `${root}/embed/trivia-quiz/pot-odds-and-equity`,
            validate: async (res) => {
                const xfo = res.headers.get('x-frame-options');
                const csp = res.headers.get('content-security-policy') || '';
                const text = await res.text();
                const ok = res.status === 200 && xfo === null && /frame-ancestors/i.test(csp) && text.includes('data-trivia-embed-widget');
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | XFO=${xfo ?? 'none'} | FrameAncestors=${/frame-ancestors/i.test(csp)}`,
                };
            },
        },
        {
            id: 'ai_trivia_accuracy',
            url: `${root}/api/ai/trivia`,
            validate: async (res) => {
                const text = await res.text();
                const ok = res.status === 200 && !text.includes('QhJh2c') && !text.includes('100% Free Forever');
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | Clean=${ok}`,
                };
            },
        },
        {
            id: 'quiz_feed_json',
            url: `${root}/api/trivia/quiz-feed.json`,
            validate: async (res) => {
                const body = await res.json().catch(() => null);
                const items = Array.isArray(body?.items) ? body.items : [];
                const ok = res.status === 200 && items.length >= 32 && items.every((it) => Boolean(it?.id && it?.summary));
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | Topics=${items.length}`,
                };
            },
        },
        {
            id: 'plo_seo_quiz_topic',
            url: `${root}/hub/trivia/quiz/pot-limit-omaha-wraps-and-outs`,
            validate: async (res) => {
                const text = await res.text();
                const ok = res.status === 200 && text.includes('application/ld+json');
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | PLO-JSON-LD=${text.includes('application/ld+json')}`,
                };
            },
        },
        {
            id: 'daily_leaderboard',
            url: `${root}/api/trivia/daily-leaderboard`,
            validate: async (res) => {
                const serverTiming = res.headers.get('server-timing') || '';
                const body = await res.json().catch(() => null);
                const timingOk = /total;dur=/i.test(serverTiming);
                const entriesOk = Array.isArray(body?.entries);
                return {
                    passed: res.status === 200 && timingOk && entriesOk,
                    detail: `HTTP ${res.status} | Entries=${entriesOk ? body.entries.length : 'missing'} | Server-Timing=${serverTiming || 'missing'}`,
                };
            },
        },
        {
            id: 'unified_leaderboard',
            url: `${root}/api/trivia/leaderboard?mode=all&period=all&limit=10`,
            validate: async (res) => {
                const serverTiming = res.headers.get('server-timing') || '';
                const body = await res.json().catch(() => null);
                const timingOk = /total;dur=/i.test(serverTiming);
                return {
                    passed: res.status === 200 && body?.success !== false && timingOk,
                    detail: `HTTP ${res.status} | Server-Timing=${serverTiming || 'missing'}`,
                };
            },
        },
        {
            id: 'embed_live_latest_no_xfo',
            url: `${root}/embed/trivia-live/latest`,
            validate: async (res) => {
                const xfo = res.headers.get('x-frame-options');
                const csp = res.headers.get('content-security-policy') || '';
                const text = await res.text();
                const ok = res.status === 200 && xfo === null && /frame-ancestors/i.test(csp) && text.includes('data-trivia-live-embed');
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | XFO=${xfo ?? 'none'} | FrameAncestors=${/frame-ancestors/i.test(csp)}`,
                };
            },
        },
        {
            id: 'tournament_highlights_fail_closed',
            url: `${root}/api/trivia/tournament-highlights?tournamentId=not-a-uuid`,
            validate: async (res, context) => {
                const badUuidOk = res.status === 400;
                let unsettledDetail = 'NoUpcomingUnsettled';
                let unsettledOk = true;
                if (badUuidOk && context?.upcomingUnsettledId && typeof context.fetchImpl === 'function') {
                    const unsettledUrl = `${root}/api/trivia/tournament-highlights?tournamentId=${encodeURIComponent(context.upcomingUnsettledId)}`;
                    const unsettledRes = await context.fetchImpl(unsettledUrl, {
                        method: 'GET',
                        headers: { Accept: 'application/json' },
                        signal: AbortSignal.timeout(context.timeoutMs || 15000),
                    });
                    const unsettledBody = await unsettledRes.json().catch(() => null);
                    unsettledOk = unsettledRes.status === 409 && unsettledBody?.error === 'tournament_not_settled';
                    unsettledDetail = `UnsettledHTTP=${unsettledRes.status} (${unsettledBody?.error || 'none'})`;
                }
                return {
                    passed: badUuidOk && unsettledOk,
                    detail: `BadUuidHTTP=${res.status} | ${unsettledDetail}`,
                };
            },
        },
        {
            id: 'ai_trivia_method_not_allowed',
            method: 'POST',
            url: `${root}/api/ai/trivia`,
            validate: async (res) => {
                const allowHeader = res.headers.get('allow') || '';
                const body = await res.json().catch(() => null);
                const ok = res.status === 405 && body?.error === 'method_not_allowed' && Boolean(allowHeader);
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | Error=${body?.error || 'none'} | Allow=${allowHeader || 'missing'}`,
                };
            },
        },
        {
            id: 'matinee_calendar_ics',
            url: `${root}/api/trivia/nightly-calendar.ics?slot=matinee`,
            validate: async (res) => {
                const contentType = res.headers.get('content-type') || '';
                const disposition = res.headers.get('content-disposition') || '';
                const text = await res.text();
                const ok = res.status === 200
                    && /text\/calendar/i.test(contentType)
                    && /smarter-poker-matinee-trivia\.ics/i.test(disposition)
                    && text.includes('BEGIN:VCALENDAR');
                return {
                    passed: ok,
                    detail: `HTTP ${res.status} | Content-Type=${contentType} | Disposition=${disposition || 'missing'}`,
                };
            },
        },
    ];
}

export async function runPreflightChecks({ base = DEFAULT_PREFLIGHT_BASE, timeoutMs = 15000, fetchImpl = fetch } = {}) {
    const specs = buildPreflightSpecs(base);
    const results = [];
    const context = {
        upcomingUnsettledId: '',
        timeoutMs,
        fetchImpl,
    };
    for (const spec of specs) {
        const startedAt = Date.now();
        const method = String(spec.method || 'GET').toUpperCase();
        try {
            const res = await fetchImpl(spec.url, {
                method,
                headers: {
                    Accept: 'application/json, text/html, text/calendar;q=0.9',
                    ...(spec.headers || {}),
                },
                signal: AbortSignal.timeout(timeoutMs),
            });
            const outcome = await spec.validate(res, context);
            results.push({
                id: spec.id,
                method,
                url: spec.url,
                passed: Boolean(outcome.passed),
                durationMs: Date.now() - startedAt,
                detail: outcome.detail,
            });
        } catch (err) {
            results.push({
                id: spec.id,
                method,
                url: spec.url,
                passed: false,
                durationMs: Date.now() - startedAt,
                detail: `Request Failed: ${err?.message || String(err)}`,
            });
        }
    }
    const passedCount = results.filter((r) => r.passed).length;
    return {
        ok: passedCount === results.length,
        passedCount,
        totalCount: results.length,
        checkedAt: new Date().toISOString(),
        results,
    };
}

async function main() {
    const opts = parsePreflightArgs(process.argv.slice(2));
    const report = await runPreflightChecks(opts);
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) {
        process.exitCode = 1;
    }
}

const isDirectRun = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^.*\//, ''));
if (isDirectRun) {
    main().catch((err) => {
        console.error(err?.message || err);
        process.exit(1);
    });
}
