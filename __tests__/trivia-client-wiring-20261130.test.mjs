/**
 * Trivia client wiring guards (2026-11-30).
 *
 * Nine confirmed front-end defects, each pinned so it cannot come back:
 *   (1) a start refused before any session exists left a 'starting' recovery
 *       pointer behind, so every page offered a Resume Run that failed again;
 *   (2) Survival, the strategy rooms and PvP called the 60-day exhausted pool a
 *       connection problem;
 *   (3) friend challenge accept showed "No Longer Open" for every refusal;
 *   (4) the monthly championship and PvP Elo board left horses out by default;
 *   (5) the post-settlement review printed raw server codes;
 *   (6) the settings page offered Hints and Difficulty controls nothing reads;
 *   (7) [mode].js imported useCallback and never used it;
 *   (8) the console dialog stopped focusing its last control on open (#3388);
 *   (9) a strict RFC-4122 regex refused 167 live question ids.
 *
 * Plain node only: pure-module unit tests and source-text assertions. The
 * hook behaviour for (1) is exercised end to end in
 * trivia-phase-8-recovery-receipts.test.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    isAuthoritativeRetirementCode,
    isNoSessionStartRefusal,
    retiresRecoveryAfterStartFailure,
} from '../src/lib/trivia/runRecoveryPolicy.mjs';
import {
    NO_REPEAT_EXHAUSTED_MESSAGE,
    START_INSUFFICIENT_DIAMONDS_MESSAGE,
    startErrorMessage,
} from '../src/lib/trivia/noRepeatPolicy.mjs';
import { PVP_NO_QUESTIONS_MESSAGE, pvpErrorCopy } from '../src/components/trivia/pvp/pvpModel.mjs';
import { DIAMOND_STORE_ROUTE, friendChallengeAcceptError } from '../src/components/trivia/friendChallengeCopy.mjs';
import {
    REVIEW_ERROR_FALLBACK,
    postSettlementReviewErrorMessage,
} from '../src/components/trivia/postSettlementReviewCopy.mjs';
import { UUID_SHAPE_RE, isUuidShape } from '../src/lib/trivia/uuidShape.mjs';
import {
    createSoloRunRecovery,
    normalizeSoloRunRecovery,
} from '../src/lib/trivia/soloRunRecovery.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

function walk(rel, out = []) {
    const abs = join(ROOT, rel);
    let stat;
    try { stat = statSync(abs); } catch (_error) { return out; }
    if (!stat.isDirectory()) {
        if (/\.(js|jsx|mjs|ts|tsx)$/.test(rel)) out.push(rel);
        return out;
    }
    for (const name of readdirSync(abs)) walk(join(rel, name), out);
    return out;
}

const TRIVIA_TREE = [
    'pages/api/trivia',
    'pages/hub/trivia',
    'src/lib/trivia',
    'src/components/trivia',
    'src/hooks/useServerGradedRun.js',
].flatMap((rel) => walk(rel)).map((file) => relative(ROOT, join(ROOT, file)));

const errorWith = (code, status) => Object.assign(new Error(code), { status, payload: { success: false, error: code } });

// ---------------------------------------------------------------------------
// (1) A start refused before any session exists retires the 'starting' pointer
// ---------------------------------------------------------------------------

test('(1) no_questions_available and the other no-session start refusals retire only a starting pointer', () => {
    for (const code of [
        'no_questions_available',
        'insufficient_diamonds',
        'invalid_survival_continuation',
        'survival_continuation_used',
        'survival_complete',
        'survival_level_not_passed',
    ]) {
        assert.equal(isNoSessionStartRefusal(code), true, code);
        assert.equal(retiresRecoveryAfterStartFailure(code, 'starting'), true, `${code} retires a starting pointer`);
        assert.equal(retiresRecoveryAfterStartFailure(code, 'active'), false, `${code} never retires a confirmed run`);
        assert.equal(retiresRecoveryAfterStartFailure(code, 'settling'), false, `${code} never retires a settling run`);
        assert.equal(retiresRecoveryAfterStartFailure(code, null), false, `${code} without a sent pointer retires nothing`);
    }
    // The request may have committed: the nonce is the only key against a second charge.
    for (const code of ['session_create_failed', 'session_resume_failed', 'request_failed_500', 'Failed to fetch',
        'recovery_custody_unavailable', 'Internal server error', null]) {
        assert.equal(retiresRecoveryAfterStartFailure(code, 'starting'), false, `${code} keeps the pointer`);
    }
    // Server-confirmed retirement still applies in any phase.
    for (const code of ['session_not_found', 'session_closed', 'session_expired', 'session_not_resumable']) {
        assert.equal(isAuthoritativeRetirementCode(code), true);
        assert.equal(retiresRecoveryAfterStartFailure(code, 'active'), true, code);
    }
});

test('(1) the hook retires the pointer through the policy, keyed to the phase it sent', () => {
    const hook = read('src/hooks/useServerGradedRun.js');
    const open = hook.slice(hook.indexOf('const openSession = useCallback('), hook.indexOf('const start = useCallback('));
    assert.ok(open.length > 0, 'openSession must exist');
    assert.match(open, /let startRequestPhase = null;/);
    assert.match(open, /recovery = custody;\s*startRequestPhase = custody\.phase;/);
    assert.ok(open.indexOf('startRequestPhase = custody.phase') < open.indexOf("await postJson(\n                '/api/trivia/session-start'"),
        'the phase is captured before the request leaves');
    assert.match(open, /resolveAccessToken\s*\);\s*startRequestPhase = null;/,
        'a success clears the captured phase so a later local error cannot retire a live run');
    assert.match(open, /retiresRecoveryAfterStartFailure\(code, startRequestPhase\)\) \{\s*pendingStartNonceRef\.current = null;\s*retireRecovery\(\);/);
    assert.doesNotMatch(open, /mode !== 'pvp' && isAuthoritativeRetirementCode\(code\)/,
        'the start catch must not fall back to the resume-only retirement set');
});

test('(1) the no-session proof holds: both lookups of the nonce run before a roster is built or a fee taken', () => {
    const route = read('pages/api/trivia/session-start.js');
    const lookup = route.indexOf(".eq('id', startNonce)");
    const freshV3 = route.indexOf('return startOrResumeSoloV3(res, sb, userId, mode, startNonce, parentSessionId, false');
    assert.ok(lookup > 0 && freshV3 > lookup, 'session-start resumes an existing nonce before a fresh v3 start');
    assert.match(route, /data\?\.error === 'insufficient_eligible_pool' \? 'no_questions_available'/);

    const sql = read('supabase/migrations/20261124142200_trivia_v3_survival_difficulty_and_treasury_ops.sql');
    const body = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_start_solo_session_v3('));
    const lock = body.indexOf("pg_advisory_xact_lock(hashtextextended('trivia_session:' || p_session_id::text, 0))");
    const existing = body.indexOf('SELECT * INTO s FROM public.trivia_sessions WHERE id = p_session_id;');
    const roster = body.indexOf('public.trivia_build_roster_v1(');
    const create = body.indexOf('public.create_trivia_session_v2(');
    assert.ok(lock > 0 && existing > lock && roster > existing && create > roster,
        'lock, existence check, roster build, then charge: a refusal before create proves no session');
});

test('(1) every solo resume and start catch routes its message through startErrorMessage', () => {
    const phrases = /['`][^'`\n]*(Check Your Connection|Verify Your Connection|Could Not Resume|Could Not Be Resumed|Could Not Recover This|Start Result Could Not Be Confirmed|Could Not Load This Level|Could Not Start The Game|Could Not Load Any Questions)[^'`\n]*['`]/;
    for (const [file, expected] of [
        ['pages/hub/trivia/endless.js', 2],
        ['pages/hub/trivia/mixed.js', 2],
        ['pages/hub/trivia/time-attack.js', 2],
        ['pages/hub/trivia/survival-game.js', 2],
        ['pages/hub/trivia/[mode].js', 2],
        ['src/components/trivia/StrategyTrivia.jsx', 2],
    ]) {
        const src = read(file);
        const lines = src.split('\n').filter((line) => phrases.test(line));
        assert.ok(lines.length >= expected, `${file}: expected its start and resume copy`);
        for (const line of lines) {
            assert.match(line, /startErrorMessage\(/, `${file} shows raw connection copy: ${line.trim()}`);
        }
        assert.match(src, /import \{ startErrorMessage \} from '[./]+(?:src\/)?lib\/trivia\/noRepeatPolicy\.mjs';/, file);
    }
});

test('(1) a refused entry charge on resume is not called a connection problem', () => {
    const refused = errorWith('insufficient_diamonds', 402);
    assert.equal(startErrorMessage(refused, 'fallback'), START_INSUFFICIENT_DIAMONDS_MESSAGE);
    assert.equal(startErrorMessage(errorWith('no_questions_available', 503), 'fallback'), NO_REPEAT_EXHAUSTED_MESSAGE);
    assert.equal(startErrorMessage(errorWith('session_create_failed', 500), 'fallback'), 'fallback');
});

// ---------------------------------------------------------------------------
// (2) Survival, the strategy rooms and PvP explain the 60-day exhausted pool
// ---------------------------------------------------------------------------

test('(2) Survival and the strategy rooms show the 60-day message on a start refusal', () => {
    const survival = read('pages/hub/trivia/survival-game.js');
    assert.match(survival, /setLevelLoadError\(startErrorMessage\(e, 'We Could Not Load This Level\./);
    const strategy = read('src/components/trivia/StrategyTrivia.jsx');
    assert.match(strategy, /setEntryError\(startErrorMessage\(e, 'The Start Result Could Not Be Confirmed\./);
    for (const page of ['gto', 'cash', 'icm', 'mtt']) {
        assert.match(read(`pages/hub/trivia/${page}.js`), /StrategyTrivia/, `${page} renders StrategyTrivia`);
    }
});

test('(2) PvP explains no_questions_available with the no-repeat window', () => {
    const message = pvpErrorCopy(errorWith('no_questions_available', 503));
    assert.equal(message, PVP_NO_QUESTIONS_MESSAGE);
    assert.match(message, /Questions Never Repeat Within 60 Days/);
    assert.notEqual(message, pvpErrorCopy(errorWith('some_unknown_code', 500)));
});

// ---------------------------------------------------------------------------
// (3) Friend challenge accept refusals get accurate player copy
// ---------------------------------------------------------------------------

test('(3) every refusal the accept function can return maps to its own player copy', () => {
    const sql = read('supabase/migrations/20261124200800_trivia_elo_matchmaking_and_friend_duels.sql');
    const start = sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_friend_challenge_accept_v1(');
    const body = sql.slice(start, sql.indexOf('$function$;', start));
    const codes = new Set([...body.matchAll(/'error',\s*'([a-z_]+)'/g)].map((m) => m[1]));
    for (const code of ['challenger_insufficient_diamonds', 'accepter_insufficient_diamonds']) codes.add(code);
    assert.ok(codes.size >= 15, 'the accept function refusal codes were read from the migration');
    // Ambiguous or account-integrity failures keep the honest retry message.
    const fallbackAllowed = new Set(['match_create_failed', 'accepter_profile_not_found']);
    const fallback = friendChallengeAcceptError('an_unknown_code').message;
    for (const code of codes) {
        const { message } = friendChallengeAcceptError(code);
        assert.doesNotMatch(message, /_/, `${code} must not leak a machine code`);
        if (!fallbackAllowed.has(code)) assert.notEqual(message, fallback, `${code} needs its own copy`);
    }
    for (const code of ['accepter_insufficient_diamonds', 'challenger_insufficient_diamonds',
        'accepter_already_in_match', 'challenger_already_in_match', 'pvp_joins_paused',
        'rules_unavailable', 'unauthorized_recipient']) {
        assert.ok(codes.has(code), `${code} is a real accept refusal`);
        assert.notEqual(friendChallengeAcceptError(code).message, 'That Challenge Is No Longer Open.', code);
    }
    assert.equal(friendChallengeAcceptError('accepter_insufficient_diamonds').offerDiamondStore, true);
    assert.equal(friendChallengeAcceptError('challenger_insufficient_diamonds').offerDiamondStore, false,
        'the store link is for the player who is short, not for the other side');
    assert.equal(DIAMOND_STORE_ROUTE, '/hub/diamond-store');
});

test('(3) the panel uses the mapping and offers the diamond store link', () => {
    const panel = read('src/components/trivia/FriendChallengePanel.jsx');
    assert.match(panel, /const refusal = friendChallengeAcceptError\(err\?\.message \|\| ''\);/);
    assert.match(panel, /setStoreLinkError\(refusal\.offerDiamondStore \? refusal\.message : ''\);/);
    assert.match(panel, /error && storeLinkError === error \? \(/);
    assert.match(panel, /<TriviaGlassAction label="Get Diamonds" ink="blue" onClick=\{\(\) => router\.push\(DIAMOND_STORE_ROUTE\)\} \/>/);
    assert.doesNotMatch(panel, /code === 'cannot_accept_own_challenge'/, 'the two-code ternary must not return');
});

// ---------------------------------------------------------------------------
// (4) Horses are players: include-horses options default to true
// ---------------------------------------------------------------------------

function extractFunction(src, name) {
    const match = src.match(new RegExp(`function ${name}\\((\\w+)\\) \\{\\n([\\s\\S]*?)\\n\\}`));
    assert.ok(match, `${name} must exist`);
    // eslint-disable-next-line no-new-func
    return new Function(match[1], match[2]);
}

test('(4) the PvP ratings route includes horses unless includeHorses=false is explicit', () => {
    const route = read('pages/api/trivia/pvp/ratings.js');
    const includeHorsesFromQuery = extractFunction(route, 'includeHorsesFromQuery');
    for (const value of [undefined, null, '', 'true', 'TRUE', '1', 'yes', 'sometimes']) {
        assert.equal(includeHorsesFromQuery(value), true, `includeHorses=${JSON.stringify(value)} keeps every player`);
    }
    for (const value of ['false', 'FALSE', ' false ']) {
        assert.equal(includeHorsesFromQuery(value), false, `includeHorses=${JSON.stringify(value)} opts out`);
    }
    assert.match(route, /const includeHorses = includeHorsesFromQuery\(req\.query\?\.includeHorses\);/);
    assert.doesNotMatch(route, /includeHorses === 'true'/);
    assert.doesNotMatch(route, /humans-only default/);
});

test('(4) the championship route includes horses unless includeHorses=false is explicit', () => {
    const route = read('pages/api/trivia/championship.js');
    assert.match(route, /const includeHorses = String\(req\.query\?\.includeHorses \?\? ''\)\.trim\(\)\.toLowerCase\(\) !== 'false';/);
    assert.doesNotMatch(route, /includeHorses \|\| 'false'/);
    assert.match(route, /p_include_horses: includeHorses,/);
});

test('(4) the championship panel shows every player by default and takes qualification from the server', () => {
    const panel = read('src/components/trivia/MonthlyChampionshipPanel.jsx');
    assert.match(panel, /const \[includeHorses, setIncludeHorses\] = useState\(true\);/);
    assert.doesNotMatch(panel, /Humans Only \(Default\)/);
    assert.match(panel, /label=\{includeHorses \? 'Show Humans Only' : 'Show All Players'\}/);
    assert.match(panel, /const qualifiers = Array\.isArray\(eventStatus\?\.qualifiers\) \? eventStatus\.qualifiers : \[\];/);
    assert.match(panel, /const isQualified = qualifierIds\.has\(row\.participantId\);/);
    assert.doesNotMatch(panel, /participantKind !== 'horse'/, 'the browser must not disqualify a horse');
    assert.doesNotMatch(panel, /Top 20 Qualifier/, 'the cutoff comes from the server');
    assert.doesNotMatch(panel, /Human Finishers/);
    assert.match(panel, /\[Top \$\{qualifierCutoff\} Qualifier\]/);
});

test('(4) no PvP ratings caller narrows to humans and no board copy claims humans only', () => {
    for (const file of ['pages/hub/trivia/leaderboard.js', 'pages/hub/trivia/pvp.js', 'src/components/trivia/TriviaLobby.jsx']) {
        const src = read(file);
        assert.match(src, /\/api\/trivia\/pvp\/ratings\?limit=/, `${file} calls the ratings route`);
        assert.doesNotMatch(src, /pvp\/ratings[^'"`]*includeHorses=false/, `${file} must not opt horses out`);
    }
    const leaderboard = read('pages/hub/trivia/leaderboard.js');
    assert.doesNotMatch(leaderboard, /Ranked Human/);
    assert.match(leaderboard, /Ranked Head To Head Elo Ratings For Humans And Smarter Horses\./);
});

test('(4) no trivia surface parses includeHorses as opt-in or starts a horse filter at false', () => {
    for (const file of TRIVIA_TREE) {
        const src = read(file);
        assert.doesNotMatch(src, /includeHorses[^\n]{0,60}=== 'true'/, `${file} treats includeHorses as opt-in`);
        assert.doesNotMatch(src, /\[includeHorses, setIncludeHorses\] = useState\(false\)/, `${file} hides horses by default`);
    }
});

// ---------------------------------------------------------------------------
// (5) The post-settlement review never prints a server code
// ---------------------------------------------------------------------------

test('(5) every review refusal maps to player copy and nothing raw reaches the screen', () => {
    for (const code of ['session_not_found', 'not_your_session', 'invalid_session_id', 'authentication_required']) {
        const message = postSettlementReviewErrorMessage(code);
        assert.notEqual(message, REVIEW_ERROR_FALLBACK, code);
        assert.doesNotMatch(message, /_/, code);
    }
    for (const code of ['session_review_failed', 'internal_error', 'server_configuration_unavailable',
        'Failed to fetch', 'Load failed', '', undefined]) {
        assert.equal(postSettlementReviewErrorMessage(code), REVIEW_ERROR_FALLBACK, String(code));
    }
    const drawer = read('src/components/trivia/PostSettlementReviewDrawer.jsx');
    assert.match(drawer, /setError\(postSettlementReviewErrorMessage\(err\?\.message\)\);/);
    assert.doesNotMatch(drawer, /setError\(err\?\.message/);
});

// ---------------------------------------------------------------------------
// (6) The settings page offers no control that nothing reads
// ---------------------------------------------------------------------------

test('(6) Question Hints and Endless Difficulty are gone, and every remaining setting has a reader', () => {
    const settings = read('pages/hub/trivia/settings.js');
    assert.doesNotMatch(settings, /Question Hints|trivia-setting-hints|hintsEnabled/);
    assert.doesNotMatch(settings, /DIFFICULTY_OPTIONS|title="Difficulty"|update\('difficulty'|preferences\.difficulty/);
    assert.doesNotMatch(settings, /Endless Difficulty/);

    const readers = TRIVIA_TREE
        .concat(walk('src/hooks'))
        .filter((file) => !/pages\/hub\/trivia\/(settings|index)\.js$/.test(file) && !/src\/services\//.test(file));
    const keys = [...new Set([...settings.matchAll(/update\('([a-zA-Z]+)'/g)].map((m) => m[1]))];
    assert.ok(keys.length >= 8, 'the settings controls were read');
    for (const key of keys) {
        const re = new RegExp(`\\b${key}\\b`);
        assert.ok(readers.some((file) => re.test(read(file))), `setting ${key} has no reader outside the settings page`);
    }
});

// Removing the Difficulty row broke the browser race proof in Global Footer
// E2E, which drove the settings race through that control's button group and
// only fails once a real browser runs it. Every group the proof drives must
// still be a ChoiceRow the settings page renders, and its button names must be
// that row's options.
test('(6b) the browser race proof drives settings controls the page still renders', () => {
    const settings = read('pages/hub/trivia/settings.js');
    const proof = read('scripts/trivia/browser-race-proof/run.cjs');
    const groups = [...new Set([...proof.matchAll(/getByRole\('group', \{ name: '([^']+)' \}\)/g)].map((m) => m[1]))];
    assert.ok(groups.length >= 1, 'the race proof still drives a settings choice group');
    for (const group of groups) {
        const row = settings.match(new RegExp(`<ChoiceRow label="${group}" options=\\{([A-Z_]+)\\}`));
        assert.ok(row, `the race proof drives "${group}", which the settings page no longer renders`);
        const optionsDecl = settings.match(new RegExp(`const ${row[1]} = \\[([^\\]]+)\\]`));
        assert.ok(optionsDecl, `${row[1]} is declared`);
        const options = [...optionsDecl[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
        const buttons = [...proof.matchAll(new RegExp(`name: '${group}' \\}\\)\\s*\\.getByRole\\('button', \\{ name: '([^']+)' \\}\\)`, 'g'))].map((m) => m[1]);
        assert.ok(buttons.length >= 1, `the proof presses a button in "${group}"`);
        for (const b of buttons) assert.ok(options.map((o) => o[0].toUpperCase() + o.slice(1)).includes(b), `"${b}" is not an option of "${group}"`);
        const values = [...proof.matchAll(/trivia_preferences: \{ ([a-z]+): /g)].map((m) => m[1]);
        for (const v of values) assert.match(settings, new RegExp(`update\\('${v}'`), `the proof seeds ${v}, which the page no longer edits`);
    }
});

// ---------------------------------------------------------------------------
// (7) No trivia surface imports a React hook it never uses
// ---------------------------------------------------------------------------

test('(7) every React hook a trivia file imports is used, including default-plus-named imports', () => {
    // CHECK 2 in build-safety-gate.yml only matches `import { ... }`, so
    // `import React, { ..., useCallback }` in [mode].js was never scanned.
    const IMPORT_RE = /import\s+(?:[A-Za-z_$][\w$]*\s*,\s*)?\{([^}]*)\}\s*from\s*['"]react['"];?/g;
    const files = TRIVIA_TREE.concat(walk('src/hooks').filter((file) => /useTrivia|useServerGradedRun/.test(file)));
    for (const file of files) {
        const src = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        for (const match of src.matchAll(IMPORT_RE)) {
            const rest = src.slice(0, match.index) + src.slice(match.index + match[0].length);
            for (const spec of match[1].split(',').map((part) => part.trim()).filter(Boolean)) {
                const local = spec.split(/\s+as\s+/).pop().trim();
                if (!/^use[A-Z]/.test(local)) continue;
                assert.match(rest, new RegExp(`\\b${local}\\b`), `${file} imports ${local} and never uses it`);
            }
        }
    }
    assert.match(read('pages/hub/trivia/[mode].js'), /^import React, \{ useState, useEffect, useRef \} from 'react';$/m);
});

// ---------------------------------------------------------------------------
// (8) The console dialog focuses its last control without scrolling
// ---------------------------------------------------------------------------

test('(8) on open the dialog resets scroll, then focuses its last control with preventScroll', () => {
    const dialog = read('src/components/trivia/console/TriviaConsoleDialog.jsx');
    const start = dialog.indexOf('const rafId = window.requestAnimationFrame(() => {');
    assert.ok(start > 0);
    const raf = dialog.slice(start, dialog.indexOf('\n        });', start));
    const resetBackdrop = raf.indexOf('if (backdrop) backdrop.scrollTop = 0;');
    const resetDialog = raf.indexOf('if (dialog) dialog.scrollTop = 0;');
    const focus = raf.indexOf('(nodes[nodes.length - 1] || dialog)?.focus({ preventScroll: true });');
    assert.ok(resetBackdrop > 0 && resetDialog > 0, 'both scroll containers reset to the top (#3388)');
    assert.ok(focus > resetBackdrop && focus > resetDialog, 'focus moves after the scroll reset');
    assert.match(raf, /const nodes = focusables\(\);/);
    assert.doesNotMatch(raf, /\.focus\(\)/, 'a plain focus() scrolls a tall modal past its top');
    assert.doesNotMatch(raf, /dialog\.focus\(\{ preventScroll: true \}\);/,
        'the container is only a fallback for a dialog with no control');
    // The e2e keyboard contract this restores.
    const spec = read('e2e/trivia-performance-budget.spec.ts');
    assert.match(spec, /await expect\(closeHelp\)\.toBeFocused\(\);\s*await expect\(closeHelp\)\.toBeInViewport\(\{ ratio: 1 \}\);/);
});

// ---------------------------------------------------------------------------
// (9) Question ids are checked for UUID shape, never for RFC-4122 version bits
// ---------------------------------------------------------------------------

test('(9) the shared shape check accepts a live non-v4 question id and still refuses junk', () => {
    const liveNonV4 = '00830eac-0670-c443-e16d-0a2054b7981b';
    assert.equal(isUuidShape(liveNonV4), true);
    assert.equal(isUuidShape(liveNonV4.toUpperCase()), true);
    assert.equal(isUuidShape('11111111-1111-4111-8111-111111111111'), true);
    for (const junk of ['', 'not-a-uuid', `${liveNonV4}x`, liveNonV4.replace(/-/g, ''), null, undefined, 42, {}]) {
        assert.equal(isUuidShape(junk), false, String(junk));
    }
    assert.equal(UUID_SHAPE_RE.source, '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

    // The durable Endless/Survival timeout pointer keeps such a question.
    const now = Date.parse('2026-11-30T12:00:00Z');
    const record = createSoloRunRecovery({
        mode: 'endless',
        accountId: 'acct-1',
        sessionId: '11111111-1111-4111-8111-111111111111',
        phase: 'active',
        createdAt: now,
        pendingTimeoutQuestionId: liveNonV4,
    });
    assert.equal(record?.pendingTimeoutQuestionId, liveNonV4);
    assert.equal(normalizeSoloRunRecovery({ ...record }, { mode: 'endless', accountId: 'acct-1', now })
        ?.pendingTimeoutQuestionId, liveNonV4);
});

// Modules that still carry the strict pattern. Each validates an id this
// change did not touch; remove a file here in the same change that moves it to
// isUuidShape. Two of them check QUESTION ids and still refuse the non-v4
// rows: awardResponsePolicy.mjs (validateTriviaSessionRoster) and
// operationsSnapshot.mjs ('question' operator targets).
const STRICT_PATTERN_NOT_YET_MIGRATED = new Set([
    'src/lib/trivia/awardResponsePolicy.mjs',
    'src/lib/trivia/highScoreProjectionPolicy.mjs',
    'src/lib/trivia/integrityAndElo.mjs',
    'src/lib/trivia/operationsSnapshot.mjs',
    'src/lib/trivia/paidSkipPolicy.mjs',
    'src/lib/trivia/pvpSettlementPolicy.mjs',
    'src/lib/trivia/settlementReceiptPolicy.mjs',
    'src/lib/trivia/solverEvPolicy.mjs',
]);

test('(9) the strict RFC-4122 pattern never returns to the trivia tree', () => {
    const STRICT = /\[1-5\]\[0-9a-f\]\{3\}-\[89ab\]/i;
    const offenders = TRIVIA_TREE.filter((file) => STRICT.test(read(file)));
    for (const file of offenders) {
        assert.ok(STRICT_PATTERN_NOT_YET_MIGRATED.has(file),
            `${file} uses a strict RFC-4122 UUID pattern; use isUuidShape from src/lib/trivia/uuidShape.mjs`);
    }
    for (const file of STRICT_PATTERN_NOT_YET_MIGRATED) {
        assert.ok(offenders.includes(file), `${file} no longer needs its exemption; remove it from the list`);
    }
    for (const [file, specifier] of [
        ['pages/api/trivia/session-paid-skip.js', '../../../src/lib/trivia/uuidShape.mjs'],
        ['src/hooks/useServerGradedRun.js', '../lib/trivia/uuidShape.mjs'],
        ['src/lib/trivia/soloRunRecovery.mjs', './uuidShape.mjs'],
    ]) {
        const src = read(file);
        assert.ok(src.includes(`import { isUuidShape } from '${specifier}';`), `${file} imports the shared check`);
        assert.doesNotMatch(src, /const UUID_RE = /, `${file} must not keep a private UUID pattern`);
    }
});
