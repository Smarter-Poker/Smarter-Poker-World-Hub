/**
 * A VIP MONTHLY ALLOWANCE HAS ONE COPY IN WORLD HUB (2026-12-22).
 *
 * Owner ruling, December 22, 2026: a monthly VIP gets 500 rabbit hunts, 500
 * throwables and 200 time banks a month (200 uses of 20 seconds).
 *
 * Until then the Diamond Store typed the allowances into its sentences: "100
 * Free Rabbit Hunts Every Month", "Hunts Beyond The First 100", "100/Mo",
 * "120 Extra Time Bank Seconds Every Month", "+120s/Mo" in
 * src/data/diamondStoreData.js, and "100 Free Rabbit Hunts, 500 Free
 * Throwables, And 120 Extra Time Bank Seconds" in the VIP questions of
 * pages/hub/diamond-store.js. Club Arena enforces the numbers; nothing tied
 * these sentences to it, so a ruling changed the game and left the store
 * selling the old membership.
 *
 * Now src/data/vipMonthlyAllowances.js is the one copy (of Club Arena's
 * public.fn_vip_monthly_allowances()), and every sentence reads it. This law
 * fails when the copy leaves the ruling, or when any page, component or data
 * file writes an allowance as a number again.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import test from 'node:test';
import {
  VIP_MONTHLY_ALLOWANCES,
  VIP_MONTHLY_TIME_BANK_SECONDS,
} from '../src/data/vipMonthlyAllowances.js';

const root = resolve(import.meta.dirname, '..');
const COPY = 'src/data/vipMonthlyAllowances.js';

/** A number written next to the thing it is an allowance of. */
const HARD_CODED = [
  /\b\d{2,}[\d,]*\s+(?:Free\s+|Extra\s+)?(?:Rabbit\s+Hunts?|Time\s+Banks?(?:\s+Seconds)?|Throwables)\b/g,
  /\bBeyond\s+The\s+First\s+\d+/g,
  // value: '100/Mo'  value: '+120s/Mo'  (a benefit row's value; prices such as $99/Mo are not)
  /\bvalue:\s*['"`]\+?\d{2,}s?\/Mo\b/g,
  /\b(?:rabbitHunts|timeBanks|timeBankSeconds|throwables)\s*:\s*\d{3,}\b/g,
];

const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');

function hardCoded(src) {
  const code = stripComments(src);
  return HARD_CODED.flatMap((re) => [...code.matchAll(re)].map((m) => m[0]));
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(?:js|jsx|mjs|ts|tsx)$/.test(entry)) out.push(path);
  }
  return out;
}

test('the copy holds the ruling of December 22, 2026', () => {
  assert.deepEqual(
    { ...VIP_MONTHLY_ALLOWANCES },
    { rabbitHunts: 500, timeBanks: 200, timeBankSecondsPerUse: 20, throwables: 500 }
  );
  assert.equal(VIP_MONTHLY_TIME_BANK_SECONDS, 4000);
  assert.ok(Object.isFrozen(VIP_MONTHLY_ALLOWANCES));
});

test('the check recognises every sentence the store used to hold', () => {
  for (const old of [
    "title: '100 Free Rabbit Hunts Every Month',",
    "'Hunts Beyond The First 100 Cost 5 Diamonds Each'",
    "value: '100/Mo',",
    "title: '120 Extra Time Bank Seconds Every Month',",
    "value: '+120s/Mo',",
    "title: '500 Free Throwables Every Month',",
    "a: 'Three Honest Monthly Ceilings: 100 Free Rabbit Hunts, 500 Free Throwables, And 120 Extra Time Bank Seconds.'",
    'const A = { rabbitHunts: 100 };',
  ]) {
    assert.notDeepEqual(hardCoded(old), [], old);
  }
  assert.deepEqual(hardCoded('// VIP used to get 100 Free Rabbit Hunts\n'), []);
  assert.deepEqual(
    hardCoded('title: `${VIP_MONTHLY_ALLOWANCES.rabbitHunts} Free Rabbit Hunts Every Month`,'),
    []
  );
});

test('no page, component or data file writes an allowance as a number', () => {
  const offenders = [];
  for (const dir of ['src', 'pages']) {
    for (const path of walk(join(root, dir))) {
      const rel = relative(root, path).split('\\').join('/');
      if (rel === COPY) continue;
      const hits = hardCoded(readFileSync(path, 'utf8'));
      if (hits.length) offenders.push(`${rel}: ${hits.join(' | ')}`);
    }
  }
  assert.deepEqual(offenders, [], `read ${COPY} instead`);
});

test('the store builds its three allowance sentences from the copy', () => {
  const catalog = readFileSync(join(root, 'src/data/diamondStoreData.js'), 'utf8');
  const store = readFileSync(join(root, 'pages/hub/diamond-store.js'), 'utf8');
  assert.match(catalog, /import \{ VIP_MONTHLY_ALLOWANCES \} from '\.\/vipMonthlyAllowances';/);
  assert.match(store, /from '\.\.\/\.\.\/src\/data\/vipMonthlyAllowances';/);
  for (const title of [
    '${VIP_MONTHLY_ALLOWANCES.rabbitHunts} Free Rabbit Hunts Every Month',
    '${VIP_MONTHLY_ALLOWANCES.timeBanks} Free Time Banks Every Month',
    '${VIP_MONTHLY_ALLOWANCES.throwables} Free Throwables Every Month',
  ]) {
    assert.ok(catalog.includes(`title: \`${title}\`,`), title);
  }
  assert.ok(
    store.includes(
      '${VIP_MONTHLY_ALLOWANCES.rabbitHunts} Free Rabbit Hunts, ${VIP_MONTHLY_ALLOWANCES.throwables} Free Throwables, And ${VIP_MONTHLY_ALLOWANCES.timeBanks} Free Time Banks.'
    )
  );
});
