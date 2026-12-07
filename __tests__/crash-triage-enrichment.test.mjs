import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  buildPersistedCrashStack,
  classifyCrashFreshness,
  decodeVlqSegment,
  enrichClientCrash,
  normalizeCrashSignature,
  symbolicateStackTrace,
} from '../src/lib/crashTriage.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function encodeVlqValue(value) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let vlq = value < 0 ? ((-value) << 1) + 1 : value << 1;
  let out = '';
  do {
    let digit = vlq & 31;
    vlq >>>= 5;
    if (vlq > 0) digit |= 32;
    out += chars[digit];
  } while (vlq > 0);
  return out;
}

function encodeVlqSegment(nums) {
  return nums.map(encodeVlqValue).join('');
}

test('normalizeCrashSignature groups duplicate crashes across dynamic IDs, timestamps, and chunk hashes', () => {
  const sigA = normalizeCrashSignature({
    route: '/hub/venues/4812?tab=cash&ref=share',
    errorName: 'TypeError',
    message:
      'Cannot read properties of undefined (reading "tables") for user 550e8400-e29b-41d4-a716-446655440000 at 2026-12-06T18:10:00.000Z',
    stack:
      'TypeError: Cannot read properties of undefined\n    at renderVenue (https://smarter.poker/_next/static/chunks/pages/hub/venues-a1b2c3d4e5f6.js:1:4201)',
  });

  const sigB = normalizeCrashSignature({
    route: '/hub/venues/9921?tab=tournaments',
    errorName: 'TypeError',
    message:
      'Cannot read properties of undefined (reading "tables") for user 123e4567-e89b-12d3-a456-426614174000 at 2026-12-06T19:45:12Z',
    stack:
      'TypeError: Cannot read properties of undefined\n    at renderVenue (https://smarter.poker/_next/static/chunks/pages/hub/venues-998877665544.js:1:4201)',
  });

  const sigDifferentRoute = normalizeCrashSignature({
    route: '/hub/messenger',
    errorName: 'TypeError',
    message:
      'Cannot read properties of undefined (reading "tables") for user 123e4567-e89b-12d3-a456-426614174000 at 2026-12-06T19:45:12Z',
    stack:
      'TypeError: Cannot read properties of undefined\n    at renderVenue (https://smarter.poker/_next/static/chunks/pages/hub/venues-998877665544.js:1:4201)',
  });

  assert.equal(sigA.route, '/hub/venues/:id');
  assert.equal(sigA.fingerprint, sigB.fingerprint);
  assert.equal(sigA.signatureKey, sigB.signatureKey);
  assert.equal(sigA.fingerprint.length, 16);
  assert.notEqual(sigA.fingerprint, sigDifferentRoute.fingerprint);
});

test('classifyCrashFreshness distinguishes stale_bundle_already_fixed vs active_regression', () => {
  const serverSha = 'bf31233ec6319a8f0c1234567890abcdef123456';

  // Stale tab running older SHA behind live server
  const behind = classifyCrashFreshness({
    clientSha: '1111222233334444555566667777888899990000',
    serverSha,
  });
  assert.equal(behind.status, 'stale_bundle_already_fixed');
  assert.equal(behind.stale, true);
  assert.equal(behind.reason, 'client_sha_behind_server_sha');

  // Known-fixed SHA registry match
  const knownFixed = classifyCrashFreshness({
    clientSha: 'deadbeef1234',
    serverSha: '',
    knownFixedShas: ['deadbeef1234567890'],
  });
  assert.equal(knownFixed.status, 'stale_bundle_already_fixed');
  assert.equal(knownFixed.stale, true);
  assert.equal(knownFixed.reason, 'client_sha_in_known_fixed_registry');

  // Active regression matching current server SHA (short prefix match)
  const active = classifyCrashFreshness({
    clientSha: 'bf31233ec631',
    serverSha,
  });
  assert.equal(active.status, 'active_regression');
  assert.equal(active.stale, false);
  assert.equal(active.reason, 'matches_current_server_sha');

  // Untagged crash with known-fixed fingerprint
  const fixedFp = classifyCrashFreshness({
    clientSha: '',
    serverSha,
    fingerprint: 'abcd1234abcd1234',
    knownFixedFingerprints: new Set(['abcd1234abcd1234']),
  });
  assert.equal(fixedFp.status, 'stale_bundle_already_fixed');
  assert.equal(fixedFp.stale, true);

  // Untagged crash without known-fixed fingerprint fails safe to active_regression
  const untagged = classifyCrashFreshness({
    clientSha: '',
    serverSha,
    fingerprint: '9999888877776666',
  });
  assert.equal(untagged.status, 'active_regression');
  assert.equal(untagged.stale, false);

  // Non-hex Next.js nanoid buildId must NEVER be misclassified as stale_bundle_already_fixed
  const nanoidClientSha = classifyCrashFreshness({
    clientSha: 'V1StGXR8_Z5jdHi6B-myT',
    serverSha,
  });
  assert.equal(nanoidClientSha.status, 'active_regression');
  assert.equal(nanoidClientSha.stale, false);
  assert.equal(nanoidClientSha.reason, 'non_sha_client_build_id');
  assert.equal(nanoidClientSha.clientSha, null);

  const nanoidBuildIdOnly = classifyCrashFreshness({
    clientSha: '',
    buildId: 'k9LmN2pQ4rS6tU8vW0xYz',
    serverSha,
  });
  assert.equal(nanoidBuildIdOnly.status, 'active_regression');
  assert.equal(nanoidBuildIdOnly.stale, false);
  assert.equal(nanoidBuildIdOnly.reason, 'non_sha_client_build_id');
});

test('CRASH_KNOWN_FIXED_FINGERPRINTS env var works end-to-end in classifyCrashFreshness and enrichClientCrash', () => {
  const prev = process.env.CRASH_KNOWN_FIXED_FINGERPRINTS;
  try {
    const samplePayload = {
      route: '/hub/messenger',
      errorName: 'TypeError',
      message: 'known fixed env test',
      stack: 'TypeError: known fixed env test\n    at foo (https://smarter.poker/_next/static/chunks/pages/hub/messenger-a1b2c3d4.js:1:1)',
    };
    const sig = normalizeCrashSignature(samplePayload);
    process.env.CRASH_KNOWN_FIXED_FINGERPRINTS = `deadbeef00001111, ${sig.fingerprint}`;

    const enriched = enrichClientCrash(samplePayload, { serverSha: 'bf31233ec6319a8f0c1234567890abcdef123456' });
    assert.equal(enriched.freshness.status, 'stale_bundle_already_fixed');
    assert.equal(enriched.freshness.stale, true);
    assert.equal(enriched.freshness.reason, 'known_fixed_fingerprint');
  } finally {
    if (prev === undefined) delete process.env.CRASH_KNOWN_FIXED_FINGERPRINTS;
    else process.env.CRASH_KNOWN_FIXED_FINGERPRINTS = prev;
  }
});

test('symbolicateStackTrace decodes private Source Map v3 VLQ artifacts and rejects traversal', () => {
  assert.deepEqual(decodeVlqSegment(encodeVlqSegment([9, 0, 41, 4, 0])), [9, 0, 41, 4, 0]);

  const mapDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crash-sourcemaps-'));
  try {
    const chunkDir = path.join(mapDir, 'chunks', 'pages', 'hub');
    fs.mkdirSync(chunkDir, { recursive: true });
    // Map generated line 1, col 9 (0-based -> JS stack 1:10) to pages/hub/messenger.js line 42 (41 0-based), col 5 (4 0-based), name 'renderComposer'
    const sourceMap = {
      version: 3,
      file: 'messenger-deadbeef.js',
      sources: ['webpack://_N_E/./pages/hub/messenger.js'],
      names: ['renderComposer'],
      mappings: encodeVlqSegment([9, 0, 41, 4, 0]),
    };
    fs.writeFileSync(
      path.join(chunkDir, 'messenger-deadbeef.js.map'),
      JSON.stringify(sourceMap),
    );

    const minifiedStack = [
      "ReferenceError: Cannot access 'a' before initialization",
      '    at a (https://smarter.poker/_next/static/chunks/pages/hub/messenger-deadbeef.js:1:10)',
      '    at t (https://smarter.poker/../../etc/passwd:1:1)',
    ].join('\n');

    const sym = symbolicateStackTrace(minifiedStack, { sourceMapDir: mapDir });
    assert.equal(sym.symbolicated, true);
    assert.equal(sym.matchedFrames, 1);
    assert.equal(sym.frames[0].symbolicated, true);
    assert.equal(sym.frames[0].originalSource, 'webpack://_N_E/./pages/hub/messenger.js');
    assert.equal(sym.frames[0].originalLine, 42);
    assert.equal(sym.frames[0].originalColumn, 5);
    assert.equal(sym.frames[0].originalName, 'renderComposer');
    assert.match(sym.symbolicatedStack, /at renderComposer \(webpack:\/\/_N_E\/\.\/pages\/hub\/messenger\.js:42:5\)/);
    // Traversal frame stays unsymbolicated and never throws
    assert.equal(sym.frames[1].symbolicated, false);

    // Fail-open on malformed map JSON
    const brokenSym = symbolicateStackTrace(minifiedStack, {
      mapLoader: () => '{not valid json',
    });
    assert.equal(brokenSym.symbolicated, false);
    assert.equal(brokenSym.matchedFrames, 0);
  } finally {
    fs.rmSync(mapDir, { recursive: true, force: true });
  }
});

test('enrichClientCrash combines signature, freshness, and symbolication fail-open and is wired into /api/client-crash', () => {
  const enriched = enrichClientCrash(
    {
      route: '/hub/messenger',
      errorName: 'TypeError',
      message: 'x is not a function',
      stack: 'TypeError: x is not a function\n    at foo (https://smarter.poker/_next/static/chunks/pages/hub/messenger-a1b2c3d4.js:1:1)',
      clientSha: '000011112222',
    },
    { serverSha: 'bf31233ec631' },
  );

  assert.equal(enriched.ok, true);
  assert.equal(enriched.freshness.status, 'stale_bundle_already_fixed');
  assert.match(enriched.digestTag, /^\[fp:[0-9a-f]{16}\|stale_bundle_already_fixed\]$/);

  const apiSrc = fs.readFileSync(path.join(ROOT, 'pages/api/client-crash.js'), 'utf8');
  assert.match(apiSrc, /enrichClientCrash/, 'pages/api/client-crash.js must wire enrichClientCrash');
  assert.match(apiSrc, /from\('client_crash_log'\)/, 'pages/api/client-crash.js must keep client_crash_log sink');
  assert.match(apiSrc, /CRASH_KNOWN_FIXED_FINGERPRINTS/, 'pages/api/client-crash.js must wire CRASH_KNOWN_FIXED_FINGERPRINTS');
  assert.match(apiSrc, /buildPersistedCrashStack/, 'pages/api/client-crash.js must persist digestTag via buildPersistedCrashStack');

  const clientSrc = fs.readFileSync(path.join(ROOT, 'src/lib/reportClientCrash.js'), 'utf8');
  assert.match(clientSrc, /buildSha/, 'reportClientCrash.js must send buildSha for stale-tab detection');
  assert.match(clientSrc, /process\.env\.BUILD_COMMIT_SHA/, 'reportClientCrash.js must read process.env.BUILD_COMMIT_SHA directly for webpack DefinePlugin inlining');
  assert.doesNotMatch(clientSrc, /process\.env\?\./, 'reportClientCrash.js must not use optional chaining on process.env?. (breaks webpack DefinePlugin)');
  assert.match(clientSrc, /buildId/, 'reportClientCrash.js must send window.__NEXT_DATA__.buildId in separate buildId field');
  assert.doesNotMatch(clientSrc, /crashTriage/, 'client crash reporter must not import server-only crashTriage');
});

test('buildPersistedCrashStack always prepends digestTag even when symbolicated is false', async () => {
  // Verify unsymbolicated crash still persists [fp:<hash>|<freshness>] prefix
  const enriched = enrichClientCrash(
    {
      route: '/hub/venues/1828',
      errorName: 'TypeError',
      message: 'Cannot read properties of undefined',
      stack: 'TypeError: Cannot read properties of undefined\n    at renderVenue (https://smarter.poker/_next/static/chunks/pages/hub/venues-a1b2c3d4.js:1:42)',
      clientSha: 'bf31233ec6319a8f0c1234567890abcdef123456',
    },
    { serverSha: 'bf31233ec6319a8f0c1234567890abcdef123456' },
  );
  assert.equal(enriched.symbolication.symbolicated, false);
  assert.match(enriched.digestTag, /^\[fp:[0-9a-f]{16}\|active_regression\]$/);

  const apiSrc = fs.readFileSync(path.join(ROOT, 'pages/api/client-crash.js'), 'utf8');
  // Ensure digestTag is NOT gated behind triage?.symbolication?.symbolicated
  assert.doesNotMatch(
    apiSrc,
    /const persistedStack = triage\?\.symbolication\?\.symbolicated\s*\?\s*clip\(`\$\{triage\.digestTag\}/,
    'digestTag must be prepended regardless of whether symbolication succeeded',
  );
  const persistedUnsymbolicated = buildPersistedCrashStack(enriched, 'TypeError: boom\n    at foo (app.js:1:1)');
  assert.ok(persistedUnsymbolicated.startsWith(`${enriched.digestTag}\n`));
  assert.match(persistedUnsymbolicated, /TypeError: boom/);

  const persistedEmptyStack = buildPersistedCrashStack(enriched, '');
  assert.equal(persistedEmptyStack, enriched.digestTag);
});

test('high-traffic Hub routes zero-pageerror canary is wired into required browser gates', () => {
  const specPath = path.join(ROOT, 'e2e/038-hub-routes-zero-pageerror-canary.spec.ts');
  assert.ok(fs.existsSync(specPath), 'e2e/038-hub-routes-zero-pageerror-canary.spec.ts must exist');
  const specSrc = fs.readFileSync(specPath, 'utf8');
  assert.match(specSrc, /\/hub\/messenger/);
  assert.match(specSrc, /\/hub\/venues\//);
  assert.match(specSrc, /page\.on\('pageerror'/);
  assert.match(specSrc, /\/application error\/i/);
  assert.match(specSrc, /document\.body\.innerText\.trim\(\)\.length/);

  const wfSrc = fs.readFileSync(path.join(ROOT, '.github/workflows/global-footer-e2e.yml'), 'utf8');
  assert.match(wfSrc, /038-hub-routes-zero-pageerror-canary\.spec\.ts/);
});
