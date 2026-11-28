// "1 Cups", "1 Hands", "1 Questions": Training printed counts with a fixed
// plural. Every counted label now goes through countLabel(); this guard fails
// if a `{n} Hands` style label comes back on a Training surface.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { countLabel } from '../src/lib/format/countLabel.mjs';

test('countLabel agrees with its number', () => {
  assert.equal(countLabel(1, 'Cup'), '1 Cup');
  assert.equal(countLabel(0, 'Cup'), '0 Cups');
  assert.equal(countLabel(2, 'Hand'), '2 Hands');
  assert.equal(countLabel(1250, 'Hand'), '1,250 Hands');
  assert.equal(countLabel(1.5, 'Cup'), '1.5 Cups');
  assert.equal(countLabel(-1, 'Day'), '-1 Day');
  assert.equal(countLabel(null, 'Session'), '0 Sessions');
  assert.equal(countLabel(undefined, 'Note'), '0 Notes');
  assert.equal(countLabel('3', 'Game'), '3 Games');
  assert.equal(countLabel(1, 'Entry', 'Entries'), '1 Entry');
  assert.equal(countLabel(4, 'Entry', 'Entries'), '4 Entries');
});

const ROOTS = ['pages/hub/training', 'pages/hub/memory-games', 'pages/hub/preflop-charts', 'src/components/training'];
const WORDS = 'Cups|Questions|Sessions|Hands|Days|Answers|Drills|Games|Players|Notes|Mistakes|Decisions|Attempts|Goals';
const FIXED_PLURAL = new RegExp(`(?<![$\\w])\\{([^{}\\n]+?)\\} (${WORDS})\\b|\\$\\{([^{}\\n]+?)\\} (${WORDS})\\b`, 'g');
// Places where the expression before the word is not a count.
const NOT_A_COUNT = [
  /\{category\} Questions/,
  /\{category\.title\} Drills/,
  /\{spot\.street\} Spots/,
  /\$\{group\.label\} Games/,
  /\/\{[^}]+\} (Days|Goals)/, // "3/7 Days", "2/5 Goals": the denominator is the plural
  /config\.label\.toLowerCase\(\)\} Decisions/,
  /MAX_SPOT_RETRIES \+ 1\} Attempts/,
  /'ALL' \? totalCount : counts\?\.\[id\] \?\? 0\} Games/,
];

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(js|jsx|ts|tsx)$/.test(name) ? [p] : [];
  });
}

test('no Training label prints a fixed plural after a count', () => {
  const offenders = [];
  for (const root of ROOTS) {
    for (const file of files(root)) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        for (const m of line.matchAll(FIXED_PLURAL)) {
          if (NOT_A_COUNT.some((re) => re.test(m[0]) || re.test(line))) continue;
          offenders.push(`${file}:${i + 1} ${m[0]}`);
        }
      });
    }
  }
  assert.deepEqual(offenders, [], 'Use countLabel(n, singular) so "1" reads singular');
});
