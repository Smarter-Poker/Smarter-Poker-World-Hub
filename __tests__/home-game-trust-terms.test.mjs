// The host terms and player age confirmation shown in the UI carry the same
// versions the database enforces (smarter_private.hg_terms_version).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import * as terms from '../src/lib/home-games/terms.mjs';

const root = resolve(import.meta.dirname, '..');
const sql = readFileSync(join(root, 'supabase/migrations/20261217152914_home_game_trust_safety.sql'), 'utf8');
const titleCase = text => text.split(/\s+/).every(word => !/^[a-z]/.test(word) || ['a', 'an', 'and', 'or', 'of', 'for', 'to', 'the', 'in', 'at'].includes(word));

test('versions match the one SQL definition', () => {
  const body = sql.slice(sql.indexOf('CREATE FUNCTION smarter_private.hg_terms_version'), sql.indexOf('CREATE TABLE public.hg_terms_acceptance'));
  assert.match(body, new RegExp(`WHEN 'host' THEN ${terms.HOST_TERMS_VERSION}\\b`));
  assert.match(body, new RegExp(`WHEN 'player_age' THEN ${terms.PLAYER_AGE_VERSION}\\b`));
  assert.equal(terms.termsVersion('host'), terms.HOST_TERMS_VERSION);
  assert.equal(terms.termsVersion('player_age'), terms.PLAYER_AGE_VERSION);
  assert.equal(terms.termsVersion('toString'), null);
});

test('the host terms say what the owner decided, in plain words', () => {
  const all = terms.HOST_TERMS.map(t => `${t.heading} ${t.text}`).join(' ').toLowerCase();
  for (const needle of ['rake', 'house cut', 'seat fee', 'payment for hosting', 'laws', 'legal age', 'responsible for the place', 'does not hold']) {
    assert.ok(all.includes(needle), needle);
  }
  for (const item of terms.HOST_TERMS) assert.ok(titleCase(item.heading), item.heading);
  assert.ok(titleCase(terms.PLAYER_AGE_STATEMENT));
  assert.equal(terms.PLAYER_AGE_STATEMENT, 'I Am At Least 21, Or The Legal Age For Poker Where I Live, Whichever Is Higher');
  assert.doesNotMatch(JSON.stringify(terms.HOST_TERMS) + terms.PLAYER_AGE_STATEMENT, /\u2014|\u2013/);
});

test('acceptance calls the database with the agreed signature', async () => {
  const calls = [];
  const supabase = { rpc: async (name, args) => { calls.push([name, args]); return { data: { accepted: true }, error: null }; } };
  await terms.acceptHomeGameTerms(supabase, 'host');
  assert.deepEqual(calls[0], ['hg_accept_terms', { p_kind: 'host', p_version: 1 }]);
  const refusing = { rpc: async () => ({ data: null, error: { message: 'TERMS_VERSION_STALE' } }) };
  await assert.rejects(terms.acceptHomeGameTerms(refusing, 'host'), error => error.code === 'TERMS_VERSION_STALE');
});

test('a join without a confirmation and without a stored one is refused before any request', async () => {
  const none = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }) }) }) };
  await assert.rejects(terms.ensurePlayerAge(none, false), error => error.code === 'AGE_CONFIRMATION_REQUIRED');
  const stored = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: [{ version: 1 }], error: null }) }) }) }) }) };
  assert.equal((await terms.ensurePlayerAge(stored, false)).accepted, true);
  const calls = [];
  const ticking = { rpc: async (name, args) => { calls.push(args); return { data: { accepted: true }, error: null }; } };
  await terms.ensurePlayerAge(ticking, true);
  assert.deepEqual(calls[0], { p_kind: 'player_age', p_version: 1 });
});
