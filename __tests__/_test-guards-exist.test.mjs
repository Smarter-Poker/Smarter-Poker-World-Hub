import { fileURLToPath } from 'node:url';
/**
 * META-GUARD: __tests__/_test-guards-exist.test.mjs
 * ─────────────────────────────────────────────────────────────────────────
 * Asserts that all OTHER signup-related test files still exist on disk.
 * Closes the "delete the guard" meta failure mode caught by the chaos
 * drill: if signup-hardening.test.mjs is deleted, no other assertion can
 * fail because there's no assertion left to fire. THIS file fires that
 * assertion from a different file.
 *
 * Filename is `_test-guards-exist.test.mjs` (leading underscore) so it
 * sorts FIRST alphabetically — node --test runs files in lexical order.
 * If you delete this one, build-safety-gate.yml CHECK 8 catches it
 * (the workflow greps for `node --test __tests__` and fails if no test
 * files match).
 *
 * The full chain of self-protection:
 *   - Delete this file → build-safety-gate workflow misses an expected
 *     test invocation → CI fails
 *   - Delete signup-hardening.test.mjs → THIS file fails
 *   - Delete auth-routes-exist.test.mjs → THIS file fails AND
 *     next.config.js IIFE fails the build
 *   - Delete a critical auth file → next.config.js IIFE +
 *     auth-routes-exist + signup-hardening all fail
 *
 * No single deletion can hide a regression.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXCLUSIONS_FILE, SHARED_RUN_PART_FILES, sharedRunExclusions, sharedRunPart, sharedRunParts, sharedRunTestFiles } from './helpers/shared-run.mjs';
import { runSharedPart, sharedRunSpecifiers } from './helpers/shared-run-loader.mjs';

// ─────────────────────────────────────────────────────────────────────────
// Club shop rules suite, executed HERE on purpose.
//
// CI invokes an explicit list of test files inside
// .github/workflows/build-safety-gate.yml (CHECK 8). Adding a file to that
// list requires a token with the GitHub `workflow` permission, which the
// automation PAT does not have. Importing the suite from a file CI ALREADY
// runs makes its 20 cases execute in CI regardless — node:test registers
// every test declared during module evaluation, including imported ones.
//
// If CHECK 16 is ever added to the workflow, this import becomes redundant
// (the cases would simply run twice) and can be dropped.
// See .agent/handoffs/2026-08-19-ci-check16-shop-rules.md
// The list is OUTSIDE_TESTS_DIR in helpers/shared-run-loader.mjs.

// ─────────────────────────────────────────────────────────────────────────
// EVERY TEST IN __tests__ IS IMPORTED BY DISCOVERY (2026-12-21).
//
// This file used to carry about 1,070 hand-written `import './x.test.mjs'`
// lines, and every new test added one more at the same place, so nearly every
// pull request that added a test conflicted with every other one here. Now
// each __tests__/*.test.mjs is imported in name order, except the files in
// __tests__/helpers/shared-run-exclusions.json, which must not run in this
// process (process.exit() on import, or their own workflow step or npm
// script). A new test needs no line anywhere. The exclusions were seeded with
// exactly the files the old list did not import, so the same tests run.
// node:test registers every case declared while a module is evaluated, and
// the imports below are awaited one at a time, in order, before any test runs.
// Rules: helpers/shared-run.mjs; a test changes no process state at import
// (tests-do-not-leak-process-state.law.test.mjs).
// ─────────────────────────────────────────────────────────────────────────
//
// CHECK 8 splits this run across four processes (SHARED_RUN_PARTS, 2026-12-24).
// This file is part 1; helpers/shared-run.mjs says why. Run alone, without that
// variable, it still runs every file.
runSharedPart(1);

const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

const REQUIRED_TEST_FILES = [
    '__tests__/auth-routes-exist.test.mjs',
    // A monitor must never revoke a person's sessions (2026-09-04 outage).
    '__tests__/synthetic-probes-never-sign-out-a-person.law.test.mjs',
    '__tests__/a-script-never-wears-a-persons-face.law.test.mjs',
    '__tests__/the-hub-notices-a-revoked-session.law.test.mjs',
    '__tests__/a-probe-that-cannot-run-says-so.law.test.mjs',
    // A call naming a function the database no longer has is PGRST202, a 404
    // in an `error` object. Deleting this law un-gates CHECK 26.
    '__tests__/an-rpc-call-names-a-live-function.law.test.mjs',
    // An env var cannot change unseen (2026-09-03 began with exactly one).
    '__tests__/an-env-var-cannot-change-unseen.law.test.mjs',
    // Pins the two-hop cron auth boundary (Vercel 200 / workers 404). Deleting
    // it would silently un-protect the 2026-08-31 workers outage fix.
    '__tests__/openclaw-workers-secret.test.mjs',
    '__tests__/signup-hardening.test.mjs',
    // Bot and fake-account blocking at the front door (BotID + durable caps + signup pass).
    '__tests__/front-door-bot-and-abuse-blocking.test.mjs',
    '__tests__/build-2-deliverables.test.mjs',
    '__tests__/retired-error-provider.test.mjs',
    '__tests__/phase-3-deliverables.test.mjs',
    '__tests__/phase-4-deliverables.test.mjs',
    // Personal Assistant guards. menu-routes catches dead hamburger links;
    // pa-no-undef catches the undefined-identifier class that white-screened
    // the Leak Finder in production. Both run in `prebuild`.
    '__tests__/menu-routes-exist.test.mjs',
    '__tests__/pa-no-undef.test.mjs',
    // The Log Out fix (2026-09-04). menu-routes-exist above is deliberately
    // NOT a substitute for query-params-are-real: it strips ?query before it
    // resolves a path, so it proves the destination file exists and nothing
    // about whether the destination reads the parameter the row sends it.
    '__tests__/hamburger-signout-contract.test.mjs',
    '__tests__/menu-query-params-are-real.test.mjs',
    // Proves the Blob-URL equity worker still computes the same numbers as
    // EquityEngine.js — the worker holds a generated COPY of the Monte Carlo
    // core, so drift is silent and user-visible.
    '__tests__/equity-worker-parity.test.mjs',
    // Body-scroll locking (roadmap #47). This bug has been fixed twice and
    // regressed once, each attempt trading one failure mode for another:
    // recover leaked locks and you stomp live ones, refuse to stomp live ones
    // and a leaked lock strands the app forever. The guard pins BOTH halves.
    '__tests__/scroll-lock.test.mjs',
    // The Trivia lobby catalogue is the shared contract for all fifteen
    // destinations, the retained Daily/Quick Stakes artwork, and the two
    // competitive modes that must fail closed until their audits land.
    '__tests__/trivia-ui-foundation.test.mjs',
    '__tests__/trivia-pvp-containment.test.mjs',
    // Phase 5 server-owned PvP engine v2 source contracts and transport policy.
    '__tests__/trivia-pvp-engine-v2.test.mjs',
    '__tests__/trivia-tournament-containment.test.mjs',
    // Phase 6 nightly tournament API policy, release gate, legacy entry rewire and OpenClaw job gate.
    '__tests__/trivia-nightly-tournament.test.mjs',
    // Phase 3 question eligibility + deterministic engine v3 (1,000 golden seeds).
    '__tests__/trivia-phase-3-engine.test.mjs',
    // The spend route refuses a trivia_entry charge; entry is charged at session start.
    '__tests__/trivia-entry-spend-retired.test.mjs',
    // The console contract: chassis, inks, footer law and artwork families.
    '__tests__/trivia-console-contract.test.mjs',
    // Trivia Phase 2 ledger: the rules registry seed is generated from the one
    // JS module and every paid solo mode is seeded exactly as it runs today.
    '__tests__/trivia-ledger-phase-2.test.mjs',
    // Club shop item rules. shopItemRules.js is the single validator shared by
    // BOTH admin write paths; before it existed the two disagreed and items
    // created from the World Hub granted nothing on redeem, accepted any image
    // URL, and could be hard-deleted along with their purchase history.
    'tests/shop-item-rules.test.mjs',
    // Ratchet: money RPCs that RETURN {success:false} instead of raising, whose
    // return value is never read. This exact shape shipped a free-item exploit
    // in marketplace-purchase — a REJECTED debit looked identical to a
    // successful one because only the (null) transport error was checked.
    'tests/unchecked-money-rpc.test.mjs',
    'scripts/check-unchecked-money-rpc.mjs',
    // ClubLedger envelope contract. debit() had an insufficient-balance branch
    // that could never fire, because fn_debit_chips RETURNS {success:false}
    // rather than raising — so an over-draw reached the audit writer as a
    // completed debit. Five of these seven cases fail against the old code.
    'tests/club-ledger-rpc-envelope.test.mjs',
    // The retired 500x Spin tier. Dropping a column that a deployed client
    // still selects answers 42703 for the WHOLE request - that is how every
    // Spin lobby badge went dark at once on 2026-08-21. This guard keeps a
    // select off the three columns being removed from v_spin_reserve_health,
    // so the reader can never come back after the columns are gone.
    'tests/spin-500x-retired.test.mjs',
    // A stray Club Arena build at the repo root. 966 files and 108 MB landed
    // there in one commit on 2026-08-21, none of it reachable, 345 of them
    // chunks from a build that no longer existed - so a grep for a symbol
    // found it twice with nothing to say which copy production served.
    'tests/no-stray-club-arena-build.test.mjs',
    // One build command. The E2E workflow built the app its own way, without
    // the patch step or the heap headroom package.json sets, and OOM'd on 14 of
    // 14 runs across every branch - so "E2E Tests: failure" became the normal
    // state of every PR and the job stopped meaning anything.
    'tests/one-build-command.test.mjs',
    // The union Spin reserve fund control. Two functions in the database differ
    // by a suffix: one claims an op id and refuses to mint, the other does
    // neither and returns the identical shape. This pins the endpoint to the
    // safe one, and pins it to reading { ok } rather than the { success } every
    // neighbouring money RPC returns.
    'tests/spin-reserve-fund-contract.test.mjs',
    '__tests__/newsletter-forensic-pass-hardening.law.test.mjs',
    '__tests__/weekly-wire-v5-ecosystem-suite.law.test.mjs',
    '__tests__/smarter-poker-magazine.law.test.mjs',
    '__tests__/magazine-editorial-gate.law.test.mjs',
    '__tests__/magazine-promised-items.law.test.mjs',
    '__tests__/magazine-reader-and-preview.law.test.mjs',
    '__tests__/magazine-vault-plate.law.test.mjs',
    '__tests__/magazine-reader-accessibility.law.test.mjs',
    '__tests__/magazine-layout-pass3.law.test.mjs',
    '__tests__/magazine-pdf-photos.law.test.mjs',
    '__tests__/magazine-layout-pass4.law.test.mjs',
    '__tests__/magazine-benchmark-rules.law.test.mjs',
    '__tests__/magazine-screen-images.law.test.mjs',
    '__tests__/magazine-house-sections.law.test.mjs',
    '__tests__/magazine-critical-css.law.test.mjs',
    '__tests__/magazine-feature-runs.law.test.mjs',
    '__tests__/magazine-decks-cover.law.test.mjs',
    '__tests__/magazine-reader-counts.law.test.mjs',
    '__tests__/magazine-manifest-edit-clears-pdf.law.test.mjs',
    '__tests__/magazine-welcome-offer.law.test.mjs',
    '__tests__/magazine-tool-count.law.test.mjs',
    '__tests__/merge-check-names-the-pr-head.law.test.mjs',
    '__tests__/api-routes-never-trace-static-pages.law.test.mjs',
    '__tests__/module-parse-and-bindings.law.test.mjs',
    '__tests__/sitemap-indexing-hygiene-20261203.law.test.mjs',
    '__tests__/seo-indexation-archive-cwv-20261205.law.test.mjs',
    '__tests__/forensic-seo-cls-heading-ui-20261205.law.test.mjs',
];

test('every signup-related guard test file exists on disk', () => {
    const missing = REQUIRED_TEST_FILES.filter(
        (rel) => !fs.existsSync(path.join(REPO, rel)),
    );
    assert.deepEqual(
        missing,
        [],
        `Guard test file(s) deleted — without these, regressions to the\nsignup flow can land without any CI signal. If you genuinely need to\nremove one, REPLACE it with a new guard that protects the same\nfailure class. Missing:\n${missing.map((m) => '  - ' + m).join('\n')}`,
    );
});

test('every signup-related guard test file is non-trivial (>500 bytes)', () => {
    for (const rel of REQUIRED_TEST_FILES) {
        const full = path.join(REPO, rel);
        if (!fs.existsSync(full)) continue; // covered above
        const size = fs.statSync(full).size;
        assert.ok(
            size > 500,
            `${rel} is suspiciously small (${size} bytes). Was it stubbed out / truncated?`,
        );
    }
});

// ─────────────────────────────────────────────────────────────────────────
// META-GUARD: no guard file may be unreachable by CI.
//
// This is the actual fix for #1312. Everything above it is paying down the
// backlog so this can go green. A test nobody runs is worse than no test: it
// reads as coverage on the directory listing and asserts nothing on any pull
// request. Four of the 52 orphans found on 2026-09-04 were failing, and had
// been for days.
//
// A guard counts as reachable when it is named in a workflow, named in
// package.json, or imported by this file (by discovery, see above). Anything else must be allowlisted
// here WITH A REASON, so the exclusion is a decision somebody wrote down
// rather than an oversight nobody can see.
// ─────────────────────────────────────────────────────────────────────────
const CI_UNREACHABLE_ON_PURPOSE = {
    // Run their own harness and call process.exit() on import, which would
    // truncate this entire run and silently hide every case declared after
    // them. They pass standalone; they are simply not importable suites.
    'messenger-utils.test.mjs': 'self-executing harness, process.exit() on import',
    'server-auth-asymmetric.test.mjs': 'self-executing harness, process.exit() on import',
};

test('every guard in __tests__ is reachable by CI', () => {
    const here = fs.readFileSync(path.join(REPO, '__tests__', '_test-guards-exist.test.mjs'), 'utf8');
    const workflows = fs.readdirSync(path.join(REPO, '.github', 'workflows'))
        .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
        .map((f) => fs.readFileSync(path.join(REPO, '.github', 'workflows', f), 'utf8'))
        .join('\n');
    const pkg = fs.readFileSync(path.join(REPO, 'package.json'), 'utf8');
    const shared = new Set(sharedRunTestFiles());

    const orphans = fs.readdirSync(path.join(REPO, '__tests__'))
        .filter((f) => f.endsWith('.test.mjs'))
        .filter((f) => f !== '_test-guards-exist.test.mjs')
        .filter((f) => !(f in CI_UNREACHABLE_ON_PURPOSE))
        .filter((f) => !workflows.includes(f) && !pkg.includes(f) && !shared.has(f) && !here.includes(`'./${f}'`));

    assert.deepEqual(
        orphans,
        [],
        `${orphans.length} guard file(s) are executed by NOTHING - no workflow, no npm script, ` +
        `no import. A test CI never runs asserts nothing. Either import it above, add it to a ` +
        `workflow, or record it in CI_UNREACHABLE_ON_PURPOSE with a reason:\n  ` +
        orphans.join('\n  '),
    );
});

// ─────────────────────────────────────────────────────────────────────────
// The discovery list stays honest.
// ─────────────────────────────────────────────────────────────────────────
test('discovery imports every test file except the shared run and the listed exclusions', () => {
    const names = ['_test-guards-exist.test.mjs', 'b.test.mjs', 'a.law.test.mjs', 'own-step.test.mjs', 'route-harness.mjs', 'notes.md'];
    assert.deepEqual(sharedRunTestFiles(REPO, { names, exclusions: { 'own-step.test.mjs': 'run by its own step' } }),
        ['a.law.test.mjs', 'b.test.mjs']);
    const discovered = sharedRunTestFiles();
    assert.ok(discovered.length > 1000, `discovery found ${discovered.length} files`);
});

test('every shared-run exclusion names a file that exists and a reason that is still true', () => {
    const exclusions = sharedRunExclusions();
    const workflowText = Object.fromEntries(fs.readdirSync(path.join(REPO, '.github', 'workflows'))
        .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
        .map((f) => [f, fs.readFileSync(path.join(REPO, '.github', 'workflows', f), 'utf8')]));
    const scripts = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8')).scripts || {};
    const problems = [];
    for (const [file, reason] of Object.entries(exclusions)) {
        if (!fs.existsSync(path.join(REPO, '__tests__', file))) { problems.push(`${file}: no such file`); continue; }
        const step = reason.match(/^run by its own step in (.+)$/);
        const npm = reason.match(/^run by npm script (.+)$/);
        if (step) {
            for (const wf of step[1].split(', ')) if (!workflowText[wf]?.includes(file)) problems.push(`${file}: ${wf} no longer runs it`);
        } else if (npm) {
            for (const name of npm[1].split(', ')) if (!scripts[name]?.includes(file)) problems.push(`${file}: npm script ${name} no longer runs it`);
        } else if (/process\.exit\(\) on import/.test(reason)) {
            if (!(file in CI_UNREACHABLE_ON_PURPOSE)) problems.push(`${file}: excluded for process.exit() but not in CI_UNREACHABLE_ON_PURPOSE`);
        } else {
            problems.push(`${file}: reason must say where it runs instead ("run by its own step in <workflow>", "run by npm script <name>") or that it calls process.exit() on import`);
        }
    }
    assert.deepEqual(problems, [], `Fix __tests__/${EXCLUSIONS_FILE}. A file whose own step or script is gone belongs in the shared run: delete its line.`);
});

test('the parts of the shared run are every file, once, and CHECK 8 starts all of them', () => {
    const all = sharedRunSpecifiers();
    const parts = SHARED_RUN_PART_FILES.length;
    const dealt = SHARED_RUN_PART_FILES.flatMap((_, i) => sharedRunPart(all, i + 1, parts));
    assert.equal(dealt.length, all.length);
    assert.deepEqual([...dealt].sort(), [...all].sort());
    assert.equal(sharedRunParts(''), 1);
    assert.equal(sharedRunParts(String(parts)), parts);
    assert.throws(() => sharedRunParts('3'), /must be 4/);

    // The variable makes part 1 skip the other parts' files, so whatever sets it
    // must also run those parts, in the same command.
    const gate = fs.readFileSync(path.join(REPO, '.github', 'workflows', 'build-safety-gate.yml'), 'utf8');
    const step = gate.slice(gate.indexOf('- name: "CHECK 8: Auth-critical files exist"')).split(/\n      - name: /)[0];
    assert.match(step, new RegExp(`SHARED_RUN_PARTS: '${parts}'`));
    for (const file of SHARED_RUN_PART_FILES) {
        assert.ok(step.includes(`            ${file} \\\n`), `CHECK 8 does not run ${file}`);
        assert.ok(fs.existsSync(path.join(REPO, file)), `${file} is missing`);
    }
    assert.equal(gate.split('SHARED_RUN_PARTS').length, 2, 'only CHECK 8 sets SHARED_RUN_PARTS');
    SHARED_RUN_PART_FILES.slice(1).forEach((file, i) => {
        assert.ok(fs.readFileSync(path.join(REPO, file), 'utf8').includes(`runSharedPart(${i + 2});`), `${file} runs another part`);
    });
});
