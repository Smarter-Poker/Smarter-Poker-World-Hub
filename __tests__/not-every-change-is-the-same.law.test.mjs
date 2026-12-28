// LAW (2026-12-27, owner order): a change runs the checks it can break, and no others.
//
// Dan: "YOU CAN NOT TREAT EVERY SINGLE MERGE THE SAME! ... IF ITS NOT PART OF A MONEY SYSTEM IT
// DOESN'T NEED 30 CHECKS!"
//
// Why it broke: every fault that reached main was given a new check, each one ran for every change,
// and nobody weighed what a change waits for. A picture ran 34 checks on GitHub and up to 400 test
// files on the author's own drive before it could even be pushed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brokenFiles } from '../scripts/ci/changed-files-open.mjs';
import { needsABuild, partsFor, reachesABrowser, tierOf } from '../scripts/ci/change-tier.mjs';
import { requiredGate } from './helpers/required-gate.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { workflow, required } = requiredGate();
const PARTS = required.needs.filter((key) => key !== 'change');

test('an avatar, a style, words, a screen and an ordinary server route are simple', () => {
    for (const files of [
        ['public/avatars/free/ninja.webp'], ['public/images/store/vip-crown.webp', 'docs/changelog/x.md'], ['src/components/poker-near-me/VenueCard.jsx', '__tests__/venue-card.test.mjs'],
        ['pages/hub/video-library.js'], ['src/components/home-games/Card.module.css'], ['pages/hub/session-history.js'], ['pages/api/friends/list.js'], ['data/venues.json'],
    ]) assert.equal(tierOf(files, () => '+  const a = 1;').tier, 'simple', files.join());
});

test('money, sign-in, the database, every page and the checks themselves are full', () => {
    for (const file of [
        'pages/api/poker/venues.js', 'pages/api/public/home-game/[code].js', 'src/lib/home-games/socialPrivacyServer.mjs', 'src/lib/home-games/pageReadAccess.mjs',
        'pages/api/store/checkout.js', 'pages/hub/vip-membership.js', 'src/lib/diamonds/config.js', 'src/lib/promo/x.mjs', 'pages/api/offerwall/feed.js', 'src/components/store/Cart.jsx',
        'src/components/hub/WalletCard.jsx', 'pages/auth/login.js', 'src/lib/authUtils.js', 'pages/hub/verify-phone.js', 'pages/api/admin/x.js', 'src/lib/gates/livesAccess.js', 'src/lib/security/x.mjs',
        'supabase/migrations/1_a.sql', 'pages/_app.js', 'src/components/ui/BottomNavBar.jsx', 'src/lib/supabaseServerClient.js', 'src/stores/x.js', 'middleware.ts', 'next.config.js', 'package-lock.json',
        'vercel.json', 'public/sw.js', 'public/push/sw.js', 'scripts/ci/x.mjs', '.github/workflows/build-safety-gate.yml', '.husky/pre-push', 'vendor/commander-shared/a.js', 'e2e/a.spec.ts', 'scripts/pokeratlas_scraper.py',
    ]) assert.equal(tierOf(['docs/x.md', file], () => '+  const a = 1;').tier, 'full', file);
    for (const unread of [[], undefined, null]) assert.equal(tierOf(unread).tier, 'full', 'could not tell runs everything');
});

test('every path the owners list as sensitive is full', () => {
    const listed = read('.github/CODEOWNERS').split('\n').map((line) => line.split(/\s+/)[0]).filter((path) => path.startsWith('/') && !/^\/(?:docs|__tests__)\//.test(path));
    assert.ok(listed.length > 40);
    const missed = listed.map((path) => path.slice(1)).map((path) => (path.endsWith('/') ? `${path}a-new-file.${path.startsWith('src') ? 'mjs' : 'js'}` : path)).filter((file) => tierOf([file], () => '+const a = 1;').tier !== 'full');
    assert.deepEqual(missed, []);
});

test('a server file that moves money without saying so in its name is full', () => {
    const tier = (diff) => tierOf(['pages/api/friends/note.js'], () => diff).tier;
    assert.equal(tier("+  await db.rpc('add_diamonds_to_balance', {});"), 'full');
    assert.equal(tier('-  const { data } = await db.auth.getUser(token);'), 'full');
    assert.equal(tier('+  // a wallet, said in a comment'), 'simple');
    assert.equal(tierOf(['pages/api/friends/note.js']).tier, 'full', 'a file whose change cannot be read');
});

// 2026-12-28. The names above were a list written from examples, so everything not on it was simple:
// the staff pages, the gift route, the merchandise the checkout reads, and any fix two lines away
// from a purchase call. A file is now judged by what it holds, and a screen by what is near the change.
test('staff pages, and files that hold money anywhere in them, are full', () => {
    for (const file of ['src/data/signatureMerch.mjs', 'pages/api/horses/economy-admin.js', 'pages/api/horses/stable-admin.js', 'pages/api/live/gift.js', 'pages/api/commander-invite/claim.js', 'lib/supabaseAdmin.ts', 'lib/adminAudit.js', 'pages/admin/index.js'])
        assert.equal(tierOf([file], () => '+  const a = 1;').tier, 'full', file);
    const body = (text) => tierOf(['pages/api/friends/list.js'], () => '+  const a = 1;', () => text).tier;
    assert.equal(body("await db.rpc('deduct_diamonds', {})"), 'full');
    assert.equal(body('// deduct_diamonds is said here only'), 'simple');
    assert.equal(tierOf(['pages/hub/cards.js'], () => "   await fetch('/api/store/buy', {\n-    amount: 1,\n+    amount: 2,").tier, 'full');
    assert.equal(tierOf(['pages/hub/cards.js'], () => '-  color: red\n+  color: blue').tier, 'simple');
});

test('listing a test in a workflow does not make a change full, and anything else in one does', () => {
    const tier = (diff) => tierOf(['.github/workflows/build-safety-gate.yml'], () => diff).tier;
    assert.equal(tier('+            __tests__/a-rule.law.test.mjs \\'), 'simple');
    assert.equal(tier('+            __tests__/a-rule.law.test.mjs \\\n+          node scripts/x.mjs'), 'full');
    assert.equal(tier(''), 'full');
});

test('a full change runs only the parts it can break', () => {
    assert.deepEqual(partsFor('simple', ['a.png']), ['safety-simple']);
    assert.deepEqual(partsFor('full', []), PARTS.filter((key) => key !== 'safety-simple'), 'could not tell runs every part');
    assert.ok(!partsFor('full', ['src/components/store/Cart.jsx']).some((part) => /postgres|scrapers/.test(part)));
    assert.ok(partsFor('full', ['supabase/migrations/1_a.sql']).includes('safety-postgres'));
    assert.ok(partsFor('full', ['scripts/pokeratlas_scraper.py']).includes('safety-scrapers'));
    assert.ok(partsFor('full', ['package-lock.json']).length === 5);
    for (const file of ['pages/api/store/checkout.js', 'supabase/migrations/1_a.sql', 'scripts/ci/x.mjs']) assert.equal(reachesABrowser([file]), false, file);
    for (const file of ['src/components/store/Cart.jsx', 'pages/_app.js', 'e2e/a.spec.ts', 'next.config.js', 'src/lib/authUtils.js']) assert.equal(reachesABrowser([file]), true, file);
    assert.equal(reachesABrowser([]), true);
    assert.equal(needsABuild(['public/a.webp', 'docs/a.md', '__tests__/a.test.mjs']), false);
    assert.equal(needsABuild(['src/a.css']), true);
});

test('the simple job asks for everything a simple change can break', () => {
    const run = workflow.jobs['safety-simple'].steps.map((step) => step.run ?? '').join('\n');
    for (const need of ['gitleaks-pr-scan', 'check-module-parse-and-bindings', 'check-phantom-columns', 'check-phantom-rpcs', 'check-ui-text', 'check-title-case', 'check-internal-links', 'first-try-checks.mjs']) assert.ok(run.includes(need), need);
    const browser = read('.github/workflows/global-footer-e2e.yml');
    assert.match(browser, /id: production_build\n\s+if: steps\.scope\.outputs\.build == 'true'/, 'a page that cannot be built never merges');
});

// Dan, the same evening: "NO MERGE SHOULD EVER HAVE ZERO CHECKS!" The basics never stand down.
test('every merge is compiled, and every changed picture and data file is opened', async () => {
    const compile = workflow.jobs['type-check'];
    assert.equal(compile.name, 'TypeScript Check', 'the ruleset matches this exact name');
    assert.doesNotMatch(compile.if, /tier|parts/);
    const tsc = compile.steps.find((step) => /tsc --noEmit/.test(step.run ?? ''));
    assert.equal(tsc.run, 'npx tsc --noEmit');
    assert.equal(tsc.if ?? tsc['continue-on-error'], undefined);
    for (const part of ['safety-simple', 'safety-source']) assert.ok(workflow.jobs[part].steps.some((step) => step.run === 'node scripts/ci/changed-files-open.mjs' && !step.if), part);
    assert.ok(partsFor('simple', ['docs/a.md']).length > 0);

    const dir = mkdtempSync(join(tmpdir(), 'opens-'));
    try {
        const sharp = createRequire(import.meta.url)('sharp');
        const whole = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#123456', noise: { type: 'gaussian', mean: 100, sigma: 40 } } }).png().toBuffer();
        const put = { 'good.png': whole, 'cut.png': whole.subarray(0, whole.length / 2), 'page.webp': '<html>Not Found</html>', 'other.jpg': whole, 'empty.svg': '', 'good.json': '{"a":1}', 'bad.json': '{"a":1,}' };
        for (const [name, bytes] of Object.entries(put)) writeFileSync(join(dir, name), bytes);
        const broken = await brokenFiles(dir, [...Object.keys(put), 'removed.png']);
        assert.deepEqual(broken.map((line) => line.split(':')[0]), ['cut.png', 'page.webp', 'other.jpg', 'empty.svg', 'bad.json']);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

// The push. Nothing here may read or run the whole repository on the author's drive.
test('a push runs no tests, no Python and no second checkout', () => {
    for (const file of ['.husky/pre-push', 'scripts/hooks/pre-push-js-safety.sh']) {
        const code = read(file).replace(/^\s*#.*$/gm, '').replace(/npm run \(/g, '');
        assert.doesNotMatch(code, /node --test|python3|vitest|worktree add|\btsc\b|npm (?:run|ci|install) |first-try-checks|check-(?:ui-text|title-case)/, file);
    }
    assert.match(read('.husky/pre-push'), /guard-merged-branch\.sh[\s\S]*pre-push-js-safety\.sh/);
});

test('the required check follows the answer exactly', () => {
    const verdict = (due, results, change = 'success') => spawnSync('bash', ['-c', required.steps[0].run], {
        encoding: 'utf8',
        env: { ...process.env, PARTS: JSON.stringify({ change: { result: change, outputs: due === undefined ? {} : { parts: JSON.stringify(due) } }, ...Object.fromEntries(PARTS.map((key) => [key, { result: results[key] ?? 'skipped', outputs: {} }])) }) },
    }).status;
    assert.equal(verdict(['safety-simple'], { 'safety-simple': 'success' }), 0);
    assert.notEqual(verdict(['safety-simple'], { 'safety-simple': 'failure' }), 0);
    assert.notEqual(verdict(['safety-simple'], {}), 0, 'a simple change that checked nothing');
    assert.notEqual(verdict([], {}), 0);
    assert.notEqual(verdict(undefined, {}), 0, 'no answer is not a pass');
    assert.notEqual(verdict(['safety-simple'], { 'safety-simple': 'success' }, 'failure'), 0);
});
