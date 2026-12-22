/**
 * LAW: no admin, debug, emergency, operator-console or clawbot route can
 * forget the second factor (2026-12-08, review F6.1 / F1.3 / F2.4).
 *
 * The edge used to accept a made-up second-factor cookie and leave the real
 * check "to the handler". About forty handlers never made it. The repair is
 * one wrapper, and this law is what keeps it one: it lists every file under
 * the route directories and fails on any file that is not exported through
 *
 *   - withAdminSecondFactor (src/lib/adminSecondFactor.js), or
 *   - withOperatorRoute / withHgOperatorRoute (src/lib/horses), which verify
 *     the same proof for an enrolled operator they have just authenticated
 *     (an operator with no enabled factor is allowed and marked until
 *     HORSES_OPERATOR_REQUIRE_SECOND_FACTOR is 'true'; see the audit file),
 *
 * unless the file is on the short allowlist below, where each entry says why
 * and is checked for what it claims to be. A new route in these directories
 * is therefore protected or the build is red.
 *
 * The behaviour itself (forged cookie refused, another user's proof refused,
 * expired refused, no secret refused) is proven by running the middleware and
 * the handlers in admin-second-factor.test.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharedRunTestFiles } from './helpers/shared-run.mjs';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(join(ROOT, file), 'utf8');

const GUARDED_DIRECTORIES = [
  'pages/api/admin',
  'pages/api/debug',
  'pages/api/emergency',
  'pages/api/horses',
  'pages/api/clawbot',
];

/**
 * Retired routes. Each is a function that answers 410 and nothing else: no
 * import, no environment read, no database. There is nothing to protect, and
 * a 410 must reach every caller so they learn the route is gone.
 */
const TOMBSTONES = new Set([
  'pages/api/admin/exec-sql.js',
  // Retired 2026-12-10 (lane WH-D5): a one-time content deletion tool nothing called.
  'pages/api/admin/emergency-cleanup.js',
  'pages/api/emergency/create-sports-table.js',
]);

/**
 * pages/api/horses/generate-avatars.js chooses between two doors itself: the
 * cron door (x-admin-secret, compared in constant time, no bearer present) and
 * the operator door, which is withOperatorRoute and so carries the proof
 * check. A request with a bearer always takes the operator door.
 */
const TWO_DOOR_OPERATOR_ROUTES = new Set(['pages/api/horses/generate-avatars.js']);

function listFiles(dir) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return [];
  const out = [];
  for (const entry of readdirSync(abs)) {
    const rel = `${dir}/${entry}`;
    if (statSync(join(ROOT, rel)).isDirectory()) out.push(...listFiles(rel));
    else out.push(rel);
  }
  return out.sort();
}

const ALL = GUARDED_DIRECTORIES.flatMap(listFiles);

function wrapperImportPath(file) {
  return relative(dirname(join(ROOT, file)), join(ROOT, 'src/lib/adminSecondFactor.js')).split('\\').join('/');
}

test('the guarded directories hold route files only, and enough of them that an empty listing cannot pass', () => {
  assert.ok(ALL.length >= 72, `expected the admin, emergency, horses and clawbot routes, found ${ALL.length}`);
  assert.equal(existsSync(join(ROOT, 'pages/api/debug')), false, 'pages/api/debug dead tombstones remain deleted');
  for (const file of ALL) assert.match(file, /\.(js|ts)$/, `${file} is a route file`);
  assert.ok(ALL.includes('pages/api/admin/execute-sql.js'));
  assert.ok(ALL.includes('pages/api/horses/mint.js'));
});

test('every admin and clawbot route is exported through withAdminSecondFactor and has no other default export', () => {
  const files = ALL.filter((file) => !file.startsWith('pages/api/horses/') && !TOMBSTONES.has(file));
  assert.ok(files.length >= 45);
  for (const file of files) {
    const source = read(file);
    const importPath = wrapperImportPath(file).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(
      source,
      new RegExp(`^import \\{[^}]*\\bwithAdminSecondFactor\\b[^}]*\\} from '${importPath}';$`, 'm'),
      `${file} imports withAdminSecondFactor from src/lib/adminSecondFactor.js`
    );
    const defaults = source.match(/^export default .*$/gm) || [];
    assert.equal(defaults.length, 1, `${file} has exactly one default export`);
    assert.match(defaults[0], /^export default withAdminSecondFactor\(/, `${file}: ${defaults[0]}`);
    assert.doesNotMatch(source, /^export \{[^}]*\bdefault\b[^}]*\}/m, `${file} re-exports no unwrapped default`);
    assert.doesNotMatch(source, /module\.exports/, `${file} has no CommonJS export beside the wrapper`);
  }
});

test('only the two existing Trivia content handlers opt into their exact owner-approved policy', () => {
  const expected = [
    'pages/api/admin/trivia-pool-curate.js',
    'pages/api/admin/trivia-question-edit.js',
  ];
  const optedIn = ALL.filter((file) => /secondFactor:\s*'trivia-content'/.test(read(file)));
  assert.deepEqual(optedIn, expected);
  for (const file of expected) {
    const source = read(file);
    const route = file.replace(/^pages/, '').replace(/\.js$/, '');
    assert.ok(source.includes(`triviaContentRoute: '${route}'`), `${file} binds its own exact route`);
    assert.match(source, /adminSession:\s*'handler'/);
    assert.match(source, /p_operator_id: operator\.user\.id/, 'the verified operator owns the immutable audit');
  }
  const proof = read('__tests__/trivia-mfa-gate-fortress-laws.test.mjs');
  assert.match(proof, /loadMiddleware/);
  assert.match(proof, /loadRoute/);
  assert.ok(sharedRunTestFiles().includes('trivia-mfa-gate-fortress-laws.test.mjs'), 'the shared run (_test-guards-exist) imports the proof by discovery');
});

test('every operator-console route is exported through the operator wrapper, which applies the operator second-factor rule on writes', () => {
  const files = ALL.filter((file) => file.startsWith('pages/api/horses/'));
  assert.ok(files.length >= 29);
  for (const file of files) {
    const source = read(file);
    const defaults = source.match(/^export default .*$/gm) || [];
    assert.equal(defaults.length, 1, `${file} has exactly one default export`);
    if (TWO_DOOR_OPERATOR_ROUTES.has(file)) continue;
    assert.match(
      defaults[0],
      /^export default with(?:Hg)?OperatorRoute\(spec, handle\);$/,
      `${file}: ${defaults[0]}`
    );
  }

  const operatorRoute = read('src/lib/horses/operatorRoute.js');
  assert.match(operatorRoute, /import \{ verifyOperatorSecondFactor \} from '\.\.\/adminSecondFactor\.js';/);
  // The check sits after the operator is authenticated and before the handler runs.
  const auth = operatorRoute.indexOf('const op = await d.requireOperator(');
  const proof = operatorRoute.indexOf('d.verifySecondFactor(req, op.user?.id)');
  const handler = operatorRoute.indexOf('const payload = await handler({');
  assert.ok(auth > 0 && proof > auth && handler > proof, 'authenticate, then verify the proof, then run the handler');
  assert.match(operatorRoute, /if \(method !== 'GET'\) \{/);
  assert.match(operatorRoute, /if \(!proof \|\| proof\.ok !== true\) \{/, 'anything but an explicit ok is a refusal');

  const hg = read('src/lib/horses/hgOperator.js');
  assert.match(hg, /import \{ withOperatorRoute \} from '\.\/operatorRoute\.js';/);
  assert.match(hg, /return withOperatorRoute\(/, 'withHgOperatorRoute is withOperatorRoute plus the caller client');
});

test('the two-door operator route sends every bearer through the operator door', () => {
  for (const file of TWO_DOOR_OPERATOR_ROUTES) {
    const source = read(file);
    assert.match(source, /const jwtRoute = withOperatorRoute\(spec, handle\);/);
    assert.match(source, /if \(!hasBearer && isCronCall\(req\)\) return runCronBatch\(req, res, requestId\);\s*return jwtRoute\(req, res\);/);
    assert.match(source, /crypto\.timingSafeEqual\(/);
    assert.doesNotMatch(source, /req\.query\??\.(secret|key)/);
  }
});

test('every allowlisted tombstone is still nothing but a 410', () => {
  assert.ok(TOMBSTONES.size >= 3);
  for (const file of TOMBSTONES) {
    assert.ok(ALL.includes(file), `${file} is on the allowlist but no longer exists; remove the entry`);
    const source = read(file);
    assert.match(source, /status\(410\)/, `${file} answers 410`);
    assert.doesNotMatch(source, /\bimport\b|\brequire\(|process\.env|createClient|\.from\(|\.rpc\(|fetch\(/, `${file} touches nothing`);
    assert.equal((source.match(/res\.status\(/g) || []).length, 1, `${file} has one answer`);
  }
});

test('the edge verifies the cookie and the old shape check is gone', () => {
  const middleware = read('middleware.ts');
  assert.doesNotMatch(middleware, /isLiveToken/, 'the shape-and-age check must not come back');
  assert.match(middleware, /verifyMfaProofCookies\(/);
  assert.match(middleware, /expectedUserId: unverifiedBearerSubject\(authHeader \|\| ''\) \|\| ''/);
  assert.match(middleware, /const hasAdminSecret = await constantTimeSecretEquals\(adminSecret \|\| '', envSecret \|\| ''\);/);
  assert.doesNotMatch(middleware, /adminSecret === envSecret|bypass === process\.env\.ADMIN_ROUTE_SECRET/);
  // Web Crypto only: nothing in the proof module may need the Node runtime.
  const proof = read('src/lib/adminMfaProof.js');
  assert.doesNotMatch(proof, /^import /m, 'adminMfaProof.js imports nothing');
  assert.doesNotMatch(proof, /require\(|Buffer\.|node:crypto|from 'crypto'/);
});

test('the SQL console has no service-role door and re-checks the proof for the user it verified', () => {
  const source = read('pages/api/admin/execute-sql.js');
  assert.doesNotMatch(source, /secretEquals\(token, process\.env\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(source, /const isServiceRole = false;/);
  assert.match(source, /const proof = await verifyAdminSecondFactor\(req, user\.id\);/);
  const proofAt = source.indexOf('const proof = await verifyAdminSecondFactor(req, user.id);');
  const authorisedAt = source.indexOf('isAuthorized = true;');
  const poolAt = source.indexOf('new Pool(');
  assert.ok(proofAt > 0 && authorisedAt > proofAt && poolAt > authorisedAt, 'proof, then authorised, then the database');
  assert.equal((source.match(/isAuthorized = true;/g) || []).length, 1, 'one way in');
});

test('the test seam is used by tests only', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(join(ROOT, dir))) {
      if (entry === 'node_modules' || entry.startsWith('.')) continue;
      const rel = `${dir}/${entry}`;
      if (statSync(join(ROOT, rel)).isDirectory()) walk(rel);
      else if (/\.(m?js|jsx|ts|tsx)$/.test(entry) && rel !== 'src/lib/adminSecondFactor.js'
        && read(rel).includes('_setAdminSecondFactorDepsForTests')) offenders.push(rel);
    }
  };
  for (const dir of ['pages', 'src', 'app']) {
    try { walk(dir); } catch (err) { if (err.code !== 'ENOENT') throw err; }
  }
  assert.deepEqual(offenders, [], 'production code never replaces the guard lookups');
});
