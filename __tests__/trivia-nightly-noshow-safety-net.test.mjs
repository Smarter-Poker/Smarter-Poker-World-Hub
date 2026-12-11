// Nightly no-show safety net (2026-12-06).
// - The play API records every round open/view request and the server's answer.
// - trivia_nightly_noshow_review_v1 tells a platform-caused no-show (the page
//   asked inside the round window) from an absent player, returns the entry
//   through the ledger's idempotent repair path, and returns one alert event
//   per platform-caused case.
// - The hourly trivia-pool-guard runs the review and delivers the alerts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const migrationName = readdirSync(new URL('../supabase/migrations/', import.meta.url))
    .find((f) => /^\d{14}_trivia_nightly_noshow_safety_net\.sql$/.test(f));
const sql = migrationName ? read(`supabase/migrations/${migrationName}`) : '';
const handler = read('src/lib/trivia/nightlyTournamentApiHandler.js');
const guard = read('pages/api/cron/trivia-pool-guard.js');

test('the migration is present and recorded as installed', () => {
    assert.ok(migrationName, 'migration file present');
    const history = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    const entry = history.files.find((f) => f.path === `supabase/migrations/${migrationName}`);
    assert.ok(entry, 'history entry present');
    assert.equal(entry.installedName, 'trivia_nightly_noshow_safety_net');
    assert.equal(entry.installedVersion, migrationName.slice(0, 14));
});

test('every round open and view request is recorded, success and failure alike', () => {
    assert.match(handler, /export async function recordPlayAttempt\(sb, action, input, userId, built, outcome\)/);
    assert.match(handler, /if \(playAction !== 'open' && playAction !== 'view'\) return;/);
    assert.match(handler, /sb\.rpc\('trivia_tournament_record_play_attempt_v1'/);
    assert.match(handler, /await recordPlayAttempt\(sb, action, input, user\?\.id, built, 'rpc_error'\);/);
    assert.match(handler, /await recordPlayAttempt\(sb, action, input, user\?\.id, built, code\);/);
    assert.match(handler, /await recordPlayAttempt\(sb, action, input, user\?\.id, built, 'ok'\);/);
    assert.match(handler, /p_participant_id: userId/, 'identity comes from the verified user, never the body');
});

test('the review decides cause from requests inside the round window', () => {
    assert.match(sql, /a\.created_at BETWEEN x\.opens_at - interval '30 seconds' AND x\.deadline_at \+ interval '30 seconds'/);
    assert.match(sql, /v_cause := CASE WHEN v_attempts > 0 THEN 'system' ELSE 'absent' END;/);
    assert.match(sql, /AND t\.settled_at >= timestamptz '2026-12-07 00:00:00\+00'/, 'no event without presence records is judged');
});

test('money follows the rules and can never be paid twice', () => {
    assert.match(sql, /ELSIF v_cause = 'system' AND x\.funding_source IN \('player_wallet', 'promo_treasury'\) THEN\s+v_action := 'refunded';/);
    assert.match(sql, /ELSIF v_cause = 'absent' AND x\.funding_source = 'player_wallet' THEN/);
    assert.match(sql, /o\.action = 'grace_refunded'\s+AND o\.decided_at > now\(\) - interval '30 days'/);
    assert.match(sql, /v_key := 'trivia_nightly_noshow_refund_' \|\| x\.tournament_id::text \|\| '_' \|\| x\.participant_id::text;/);
    assert.match(sql, /public\.trivia_ledger_repair\(/);
    assert.match(sql, /PRIMARY KEY \(tournament_id, participant_id\)/, 'one outcome per entrant');
    assert.match(sql, /'account', 'treasury:trivia', 'amount', -v_amount/);
    assert.doesNotMatch(sql, /UPDATE public\.trivia_tournament_entrants|UPDATE public\.trivia_settlements/, 'settled history is never edited');
});

test('horses are reviewed exactly like humans; outcome follows who funded the entry', () => {
    const loop = sql.slice(sql.indexOf('FOR x IN'), sql.indexOf('LOOP'));
    assert.doesNotMatch(loop, /participant_kind\s*=\s*'human'|is_horse/);
});

test('new tables and functions are service-only', () => {
    assert.match(sql, /REVOKE ALL ON public\.trivia_tournament_play_attempts FROM PUBLIC, anon, authenticated;/);
    assert.match(sql, /REVOKE ALL ON public\.trivia_nightly_noshow_outcomes FROM PUBLIC, anon, authenticated;/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.trivia_nightly_noshow_review_v1\(integer\) TO service_role;/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.trivia_tournament_record_play_attempt_v1\(uuid, uuid, text, text\) TO service_role;/);
});

test('the hourly guard runs the review and delivers each case as an alert', () => {
    assert.match(guard, /export async function runNightlyNoShowReview\(supabase, record = recordOperationalAlerts\)/);
    assert.match(guard, /supabase\.rpc\('trivia_nightly_noshow_review_v1', \{ p_days: 3 \}\)/);
    assert.match(guard, /const noShowReview = await runNightlyNoShowReview\(supabase\);/);
    assert.match(guard, /if \(noShowReview\.error\) actions\.push/);
});

// 2026-12-06 audit hardening: an alert is delivered from the durable pending
// list and stamped only after a good receipt, so an alerts outage delays it
// instead of losing it; the money and alert steps run before anything that
// can throw, and a failed step makes the run unhealthy.
test('no-show alerts stay pending until delivered, worded by cause', () => {
    const fix = readFileSync(new URL('../supabase/migrations/20261207011357_trivia_nightly_noshow_alerts_redeliver_and_digest_accuracy.sql', import.meta.url), 'utf8');
    assert.match(fix, /ADD COLUMN IF NOT EXISTS alert_delivered_at timestamptz/);
    assert.match(fix, /WHERE o\.alert_delivered_at IS NULL\s+AND \(o\.cause = 'system' OR o\.action = 'refund_failed'\)/);
    assert.match(fix, /ELSE 'missed Round ' \|\| o\.round_number \|\| ' \(no requests\)/);
    const g = guard;
    const pendingAt = g.indexOf("supabase.rpc('trivia_nightly_noshow_pending_alerts_v1')");
    const recordAt = g.indexOf('await record(events.map(', pendingAt);
    const stampAt = g.indexOf("supabase.rpc('trivia_nightly_noshow_alerts_delivered_v1'", recordAt);
    assert.ok(pendingAt > 0 && recordAt > pendingAt && stampAt > recordAt, 'read pending, deliver, then stamp');
    assert.doesNotMatch(g, /data\.events\) \? data\.events : \[\];\n\s+if \(events\.length > 0\) \{\n\s+await record\(events\.map\(e => \(\{\n[\s\S]{0,400}\}\)\)\);\n\s+out\.delivered = events\.length;\n\s+\}\n\s+\} catch/, 'never delivers from the review return');
    const handlerStart = g.indexOf('async function handler(');
    const moneyAt = g.indexOf('const noShowReview = await runNightlyNoShowReview(supabase);', handlerStart);
    const poolAt = g.indexOf('getPoolDepthReport(', handlerStart);
    assert.ok(moneyAt > handlerStart && moneyAt < poolAt, 'money and alerts run before the pool-depth checks');
    assert.match(g, /const stepsHealthy = !seatTickets\.error && !noShowReview\.error;/);
    assert.match(g, /const healthy = poolHealthy && phase3Healthy && stepsHealthy;/);
});

test('a refused, thrown or forbidden-key open is recorded as an attempt too', () => {
    assert.doesNotMatch(handler, /if \(action !== 'play' \|\| !userId \|\| !built\?\.ok\) return;/);
    assert.match(handler, /const tournamentId = built\?\.args\?\.p_tournament_id \|\| \(UUID_RE\.test\(raw\) \? raw : null\);/);
    assert.match(handler, /await recordPlayAttempt\(sb, action, input, user\?\.id, built, `refused_\$\{built\.error\}`\);/);
    assert.match(handler, /await recordPlayAttempt\(sb, action, input, user\?\.id, built, 'rpc_threw'\);\n\s+throw e;/);
    assert.match(handler, /await recordPlayAttempt\(sb, action, input, user\?\.id, built, 'forbidden_keys'\);/);
});
