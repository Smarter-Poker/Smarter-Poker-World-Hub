// Trivia crowd rehearsal (2026-12-06): N anonymous viewers hammer the public
// Nightly surfaces while a real event runs - the lobby page, the schedule and
// the live bracket - the reads every spectator and entrant makes. It proves
// the site stays up under a crowd: no 5xx, no network failures and a bounded
// p95 for every answered request. A 429 is the per-address limiter doing its
// job (one runner is one address), so it is counted, never a failure.
//
// Env: TRIVIA_CROWD_CLIENTS (default 100), TRIVIA_CROWD_SECONDS (default 240),
//      TRIVIA_CROWD_BASE (default https://smarter.poker),
//      TRIVIA_CROWD_WAIT_FOR_START=1 (start at the event's first round, at most
//      45 minutes ahead), TRIVIA_LIVE_EVIDENCE_DIR (optional, writes crowd-summary.json).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = String(process.env.TRIVIA_CROWD_BASE || 'https://smarter.poker').replace(/\/$/, '');
const CLIENTS = Math.min(200, Math.max(1, Number(process.env.TRIVIA_CROWD_CLIENTS) || 100));
const SECONDS = Math.min(1800, Math.max(10, Number(process.env.TRIVIA_CROWD_SECONDS) || 240));
const P95_LIMIT_MS = Number(process.env.TRIVIA_CROWD_P95_MS) || 3000;

export function percentile(sorted, p) {
    if (!sorted.length) return 0;
    const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
    return sorted[Math.max(0, i)];
}

export function summarize(samples, clients, seconds) {
    const ok = samples.filter((s) => s.status >= 200 && s.status < 400);
    const throttled = samples.filter((s) => s.status === 429).length;
    const serverErrors = samples.filter((s) => s.status >= 500).length;
    const networkErrors = samples.filter((s) => s.status === 0).length;
    const latencies = ok.map((s) => s.ms).sort((a, b) => a - b);
    const byPath = {};
    for (const s of samples) {
        const row = (byPath[s.path] ||= { requests: 0, ok: 0, throttled: 0, serverErrors: 0 });
        row.requests += 1;
        if (s.status >= 200 && s.status < 400) row.ok += 1;
        if (s.status === 429) row.throttled += 1;
        if (s.status >= 500) row.serverErrors += 1;
    }
    const p95 = percentile(latencies, 95);
    return {
        clients, seconds, requests: samples.length, answered: ok.length, throttled, serverErrors, networkErrors,
        p50Ms: percentile(latencies, 50), p95Ms: p95, maxMs: latencies.at(-1) || 0, byPath,
        pass: serverErrors === 0 && networkErrors === 0 && ok.length > 0 && p95 <= P95_LIMIT_MS,
    };
}

async function timed(path) {
    const started = performance.now();
    try {
        const res = await fetch(`${BASE}${path}`, { headers: { 'user-agent': 'smarter-poker-trivia-crowd-rehearsal' } });
        await res.arrayBuffer();
        return { path: path.split('?')[0], status: res.status, ms: Math.round(performance.now() - started) };
    } catch {
        return { path: path.split('?')[0], status: 0, ms: Math.round(performance.now() - started) };
    }
}

async function currentNightly() {
    const res = await fetch(`${BASE}/api/trivia/nightly/schedule?days=2`);
    const body = await res.json().catch(() => ({}));
    const list = Array.isArray(body.instances) ? body.instances : [];
    return list.find((t) => t.state === 'live') || list.find((t) => t.state === 'held')
        || list.find((t) => ['registration', 'scheduled'].includes(t.state)) || null;
}

async function main() {
    const event = await currentNightly();
    const tournamentId = event?.tournamentId || null;
    if (process.env.TRIVIA_CROWD_WAIT_FOR_START === '1' && event?.startsAt) {
        const wait = Date.parse(event.startsAt) - Date.now();
        const maxWait = Math.min(45, Number(process.env.TRIVIA_CROWD_MAX_WAIT_MINUTES) || 25) * 60 * 1000;
        if (wait > 0 && wait <= maxWait) {
            console.log(`crowd waits ${Math.round(wait / 1000)}s for round 1`);
            await new Promise((r) => setTimeout(r, wait));
        }
    }
    const paths = ['/hub/trivia/tournaments', '/api/trivia/nightly/schedule?days=2'];
    if (tournamentId) {
        paths.push(`/api/trivia/nightly/bracket?tournamentId=${tournamentId}`);
        paths.push(`/api/trivia/nightly/summary?tournamentId=${tournamentId}`);
    }
    const deadline = Date.now() + SECONDS * 1000;
    const samples = [];
    await Promise.all(Array.from({ length: CLIENTS }, async (_, c) => {
        let i = c;
        while (Date.now() < deadline) {
            samples.push(await timed(paths[i % paths.length]));
            i += 1;
            await new Promise((r) => setTimeout(r, 250 + Math.random() * 750));
        }
    }));
    const summary = { tournamentId, base: BASE, ...summarize(samples, CLIENTS, SECONDS) };
    if (process.env.TRIVIA_LIVE_EVIDENCE_DIR) {
        mkdirSync(process.env.TRIVIA_LIVE_EVIDENCE_DIR, { recursive: true });
        writeFileSync(join(process.env.TRIVIA_LIVE_EVIDENCE_DIR, 'crowd-summary.json'), JSON.stringify(summary, null, 2));
    }
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.pass) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
