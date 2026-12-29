// LAW (2026-12-18): every code the Home Games database raises reaches the
// player as a client answer with words, never HTTP 500 or "Something went
// wrong".
//
// ONBOARDING_REQUIRED was raised on every new account's join for eight months
// and read as a server error, because routes and screens knew only the codes
// someone had listed. src/lib/home-games/dbRefusal.mjs (here) and Commander's
// homeGamesDbError.js now map every raised UPPER_CODE. This law:
//   - re-reads every Home Games migration and fails when it raises a code that
//     __tests__/fixtures/home-games-raised-codes.json does not list (copy the
//     updated file to Commander's tests/fixtures too: its law reads it);
//   - runs every listed code through the seat routes' mapper and the screens'
//     words, and requires a 4xx and a sentence for each.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { mapRpcError } from '../src/lib/home-games/rpcErrors.mjs';
import { statusForRefusal, homeGameErrorMessage, mapRefusal } from '../src/lib/home-games/dbRefusal.mjs';

const root = resolve(import.meta.dirname, '..');
const { codes } = JSON.parse(readFileSync(join(root, '__tests__/fixtures/home-games-raised-codes.json'), 'utf8'));
const dir = join(root, 'supabase/migrations');
const homeGames = readdirSync(dir).filter((f) => /home_?game|home_group|hg_/i.test(f));

test('the fixture lists every code a Home Games migration raises', () => {
  assert.ok(homeGames.length > 60);
  const raised = new Set();
  for (const f of homeGames) for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/RAISE EXCEPTION '([A-Z][A-Z0-9_]{2,63})'/g)) raised.add(m[1]);
  const missing = [...raised].filter((c) => !codes.includes(c)).sort();
  assert.deepEqual(missing, [], 'add these to __tests__/fixtures/home-games-raised-codes.json and to Commander tests/fixtures/home-games-raised-codes.json, then give any that needs one a sentence in trustMessages.mjs');
});

test('every raised code is a 4xx with words on the seat routes and on the screens', () => {
  for (const sqlstate of ['P0001', '42501', '22023', 'P0002']) {
    for (const code of codes) {
      const mapped = mapRpcError({ code: sqlstate, message: code });
      assert.ok(mapped.status >= 400 && mapped.status < 500, `${code} (${sqlstate}) -> ${mapped.status}`);
      assert.ok(typeof mapped.message === 'string' && mapped.message.trim(), `${code} has no words on the route`);
      assert.ok(homeGameErrorMessage({ code: sqlstate, message: code }), `${code} has no words on the screens`);
    }
  }
});

test('tonight\'s codes and the round three codes have their own sentences', () => {
  for (const code of ['PAUSE_UNCONFIRMED', 'ROOM_BUSY', 'ONBOARDING_REQUIRED', 'FEATURE_PAUSED', 'HOST_VERIFICATION_REQUIRED', 'AGE_REVIEW_PENDING']) {
    assert.ok(codes.includes(code), code);
    assert.doesNotMatch(homeGameErrorMessage({ code: 'P0001', message: code }), /Not Available To You|Something Changed/, `${code} needs its own sentence`);
  }
});

test('the status table matches Commander homeGamesDbError.js', () => {
  // The same samples Commander's law asserts; change both together.
  const table = { ONBOARDING_REQUIRED: 403, FEATURE_PAUSED: 403, AGE_REVIEW_PENDING: 403, GROUP_NOT_FOUND: 404, SEAT_TAKEN: 409, INVALID_LAYOUT: 400, AUTH_REQUIRED: 401, GROUP_QUOTA_EXCEEDED: 429 };
  for (const [code, status] of Object.entries(table)) assert.equal(statusForRefusal(code, 'P0001'), status, code);
});

test('server faults stay server faults', () => {
  assert.equal(mapRefusal({ code: '08006', message: 'connection failure' }), null);
  assert.equal(mapRefusal({ code: 'P0001', message: 'Something odd happened' }), null);
  assert.equal(mapRpcError({ code: '42P01', message: 'relation "x" does not exist' }).status, 500);
});
