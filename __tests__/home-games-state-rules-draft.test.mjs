// The DRAFT state law table (src/lib/home-games/stateRules.mjs) is complete,
// sourced, labelled as a draft, and wired to nothing until a lawyer reviews it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { STATE_RULES, STATE_RULES_DRAFT, STATE_RULES_REVIEW, NOTICES, draftNoticeFor } from '../src/lib/home-games/stateRules.mjs';

const STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');

test('every state and DC has a sourced entry with a known status and a notice', () => {
  assert.equal(STATES.length, 51);
  assert.deepEqual(Object.keys(STATE_RULES).sort(), [...STATES].sort());
  for (const ab of STATES) {
    const r = STATE_RULES[ab];
    assert.ok(['social-exception', 'restricted', 'unclear'].includes(r.status), ab);
    assert.ok(r.sources.length >= 1 && r.sources.every((u) => /^https:\/\//.test(u)), `${ab} needs a source`);
    assert.ok(draftNoticeFor(ab), ab);
  }
  for (const text of Object.values(NOTICES)) assert.doesNotMatch(text, /\blegal\b|is allowed\b/i, 'a notice never tells a player a game is legal');
});

test('it stays a draft, labelled for lawyer review, until someone records the review', () => {
  assert.equal(STATE_RULES_DRAFT, true);
  assert.equal(STATE_RULES_REVIEW.reviewedBy, null);
  assert.match(readFileSync(new URL('../src/lib/home-games/stateRules.mjs', import.meta.url), 'utf8'), /DRAFT - REQUIRES LAWYER REVIEW/);
});

test('nothing imports the draft', () => {
  const root = resolve(import.meta.dirname, '..');
  const walk = (d, out = []) => { for (const n of readdirSync(d)) { if (n === 'node_modules' || n.startsWith('.')) continue; const p = join(d, n); if (statSync(p).isDirectory()) walk(p, out); else if (/\.(js|jsx|mjs|ts|tsx)$/.test(n)) out.push(p); } return out; };
  const users = ['src', 'pages'].flatMap((d) => walk(join(root, d))).filter((p) => !p.endsWith('stateRules.mjs') && /home-games\/stateRules/.test(readFileSync(p, 'utf8')));
  assert.deepEqual(users, [], 'the draft state rules must not be wired to any screen or route before a lawyer reviews them');
});
