#!/usr/bin/env node
// REFUSED-RETRIES-WAIT-FOR-THE-SERVER-1 (2026-12-21)
//
// Finds client code that treats a refusal (HTTP 429) as something to retry on
// its own timer: a status check or a "retryable" set that names 429, in a file
// that retries (a loop or a timer), and that never reads the wait the server
// named (Retry-After / `retryAfter`) or hands the request to the shared helper
// (src/lib/refusedRequest.mjs fetchWithRefusalRetry, src/lib/retryAfter.mjs).
//
// Why: rule 2 of docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md. The
// limiter's window is 60 seconds and it counts refused requests too, so a
// retry 250 ms, 500 ms or 2.5 s after a refusal is certain to be refused again
// and uses up more of the allowance. Three such loops were found on
// 2026-12-21 (Poker Near Me lobby reads, messenger read receipts, the Supabase
// retry helper), each written independently, each passing its own tests.
//
// It is a static reader. It never runs code. What it cannot see is listed in
// BLIND_SPOTS. Used by __tests__/refused-writes-are-kept-and-sent.law.test.mjs.
// By hand: node scripts/ci/hand-rolled-refusal-retry-scan.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BLIND_SPOTS = Object.freeze([
    'a loop that retries every failure without naming 429 (it is caught only if the file names 429 somewhere)',
    'a retry that lives in another file than the 429 check',
    'requests made through the Supabase client, whose errors rarely carry a status',
]);

const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx']);
const SKIP_DIRS = new Set(['node_modules', '__tests__', '.next', 'vendor']);

// "429 is retryable": a status comparison, or 429 inside a list or set of statuses.
const NAMES_429 = /status\s*(?:===?|!==?)\s*429\b|\[[^\]\n]*\b429\b[^\]\n]*\]|Set\(\s*\[[^\]]*\b429\b/;
const RETRIES = /\b(?:retry|retries|attempt|backoff)\w*/i;
const SLEEPS = /setTimeout\s*\(|\bsleep\s*\(|\bwait(?:For)?\s*\(/;
const READS_THE_WAIT = /retryAfter|Retry-After|retry-after|fetchWithRefusalRetry|createThrottleGate|describeRefusal|statedRefusalWaitMs|refusalWaitMs|sendKeptWrite/;

/**
 * Files that match and are right as they are. Each entry names why. An entry
 * whose file no longer matches FAILS the law: delete it in the same change.
 */
export const ALLOWLIST = Object.freeze({
    'src/lib/operationalAlerts.mjs': 'server only: retries the operator inbox provider, not one of our routes',
    'src/lib/dailyDigest/delivery.mjs': 'server only: retries the mail provider for the daily digest',
    'src/lib/email/transactionalEmail.mjs': 'server only: one opt-in retry of the mail provider',
    'src/lib/store/marketplaceReadiness.js': 'server only: readiness probe of the payment provider; a 429 ends the probe',
    'src/lib/poker-engine/brain/SupabaseResilience.js': 'server only: engine writes to Supabase, never through the site limiter',
    'src/components/personal-assistant/LiveSpotQuickEntry.jsx': 'a 429 stops the batch run; nothing is sent again',
    'src/hooks/useYouTubeErrorManager.js': 'names 429 only to leave it out of what it reports',
    'src/services/pokerNearMePlayerPlanning.js': 'names 429 only to mark it as not a confirmed refusal; no retry',
    'src/lib/pendingSignupCodes.mjs': 'keeps a code for the next verification page; no timer retries it',
    'pages/hub/trivia/tournaments.js': 'maps a 429 to a message; its poll waits on the trivia reload gate',
    'pages/hub/personal-assistant/review.js': 'treats a 429 as possibly committed and asks the person; no retry',
    'pages/auth/signup.js': 'a 429 on the e-mail resend starts the visible resend countdown; nothing is sent by itself',
});

function walk(dir, root, out) {
    let entries = [];
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
        return out;
    }
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        const rel = path.relative(root, full).split(path.sep).join('/');
        if (entry.isDirectory()) {
            if (SKIP_DIRS.has(entry.name) || rel === 'pages/api') continue;
            walk(full, root, out);
        } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
            out.push(rel);
        }
    }
    return out;
}

/** True when this source names 429 as retryable, retries on a timer and never reads the server's wait. */
export function handRollsARefusalRetry(source) {
    return NAMES_429.test(source) && RETRIES.test(source) && SLEEPS.test(source) && !READS_THE_WAIT.test(source);
}

export function scan(root) {
    const files = [...walk(path.join(root, 'src'), root, []), ...walk(path.join(root, 'pages'), root, [])].sort();
    const offenders = [];
    const allowed = [];
    for (const rel of files) {
        const source = fs.readFileSync(path.join(root, rel), 'utf8');
        if (!handRollsARefusalRetry(source)) continue;
        (ALLOWLIST[rel] ? allowed : offenders).push(rel);
    }
    const stale = Object.keys(ALLOWLIST).filter((rel) => !allowed.includes(rel));
    return { offenders, allowed, stale };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    const { offenders, stale } = scan(root);
    for (const rel of offenders) console.log(`retries a refusal without the server's wait: ${rel}`);
    for (const rel of stale) console.log(`allowlist entry no longer needed: ${rel}`);
    console.log(`blind spots: ${BLIND_SPOTS.join('; ')}`);
    process.exitCode = offenders.length || stale.length ? 1 : 0;
}
