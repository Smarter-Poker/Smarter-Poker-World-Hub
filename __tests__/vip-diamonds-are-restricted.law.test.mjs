/**
 * LAW: VIP DIAMONDS ARE RESTRICTED (Dan, 2026-12-31).
 *
 *   "Yes diamons purchased should deliver regular unrestricted chips. but diamonds
 *    received in a $1 vip or vip renewal are restricted"
 *
 * On Diamond Spins, Diamonds with a row in public.diamond_purchase_lots pay regular
 * chips and all others pay promo chips. Only a settled Diamond purchase may write that
 * row. This repository installs every VIP Diamond grant, so it is checked here:
 *
 *   first month         fn_sp_vip_signup_promo_award         500, through The Mint
 *   renewal             fn_sp_vip_renewal_promo_award        500, award_diamonds_v2 vip_stipend
 *   yearly, in between  pages/api/cron/vip-stipend.js        500, award_diamonds_v2 vip_stipend
 *   lifetime month      grant_lifetime_vip_monthly_diamonds  2,000, through The Mint
 *
 * Club Arena spends each grant on a spin, on PostgreSQL:
 * tests/purchased-diamond-spins-pay-unrestricted-chips.law.test.ts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

const SETTLE = 'settle_diamond_card_purchase_atomic';
const SIGNUP = 'fn_sp_vip_signup_promo_award';
const RENEWAL = 'fn_sp_vip_renewal_promo_award';
const LIFETIME = 'grant_lifetime_vip_monthly_diamonds';
const STIPEND = 'award_diamonds_v2';

const uncomment = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, '');
const migrations = readdirSync(join(ROOT, 'supabase/migrations'))
  .filter((name) => /^\d+.*\.sql$/.test(name))
  .sort()
  .map((name) => ({ name, sql: uncomment(read(`supabase/migrations/${name}`)) }));

/** Every function a file defines, whole. */
const functionsIn = (sql) =>
  [...sql.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?"?(\w+)"?\s*\([\s\S]*?\bAS\s+(\$\w*\$)[\s\S]*?\2/gi)]
    .map((m) => ({ name: m[1].toLowerCase(), text: m[0] }));

/** The newest definition of a function in the migrations. */
function newest(name, files = migrations) {
  const found = files.flatMap(({ sql }) => (sql.includes(name) ? functionsIn(sql).filter((f) => f.name === name) : []));
  assert.ok(found.length, `${name} has no definition in supabase/migrations`);
  return found.at(-1).text;
}

/** Gives Diamonds a purchase lot: a new row, or more Diamonds on one that exists. */
const GIVES_A_LOT =
  /\b(?:INSERT\s+INTO|MERGE\s+INTO|COPY)\s+(?:ONLY\s+)?(?:public\.)?"?diamond_purchase_lots\b|\bUPDATE\s+(?:ONLY\s+)?(?:public\.)?"?diamond_purchase_lots\b[^;]*?\bSET\b[^;]*?\bissued\s*=/i;

/** Files that give a lot anywhere but inside the settlement of a Diamond purchase. */
const lotGivers = (files) =>
  files
    .filter(({ sql }) => /diamond_purchase_lots/i.test(sql))
    .filter(({ sql }) => {
      let rest = sql;
      for (const f of functionsIn(sql)) if (f.name === SETTLE) rest = rest.replace(f.text, '');
      return GIVES_A_LOT.test(rest);
    })
    .map(({ name }) => name);

const PURCHASE = /diamond_purchase_lots|diamond_purchases|settle_diamond_card_purchase/i;
/** What is wrong with a grant issued by The Mint; empty when it is restricted. */
function mintFaults(body, amount) {
  const faults = PURCHASE.test(body) ? ['touches a Diamond purchase'] : [];
  const mints = [...body.matchAll(/fn_ca_mint\s*\(([\s\S]*?)\);/g)].map((m) => m[1]);
  if (mints.length !== 1) faults.push(`mints ${mints.length} times`);
  for (const args of mints) {
    if (!/'promotional'\s*$/.test(args)) faults.push('is not promotional');
    if (!new RegExp(`,\\s*${amount}\\s*,`).test(args)) faults.push(`is not ${amount} Diamonds`);
  }
  return faults;
}

test('the $1 first month and the lifetime month are promotional and touch no purchase', () => {
  assert.deepEqual(mintFaults(newest(SIGNUP), 500), []);
  assert.deepEqual(mintFaults(newest(LIFETIME), 2000), []);
});

test('a renewal is the promotional VIP stipend and touches no purchase', () => {
  const renewal = newest(RENEWAL);
  assert.match(renewal, /award_diamonds_v2\(p_user_id, 'vip_stipend', v_ref,/);
  assert.equal(renewal.match(/award_diamonds_v2\s*\(/g).length, 1);
  assert.doesNotMatch(renewal, PURCHASE);
  assert.doesNotMatch(renewal, /fn_ca_mint|add_diamonds_to_balance/);

  const stipend = newest(STIPEND);
  const row = /INSERT INTO public\.diamond_transactions\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\)\s*;/i.exec(stipend);
  assert.ok(row, 'award_diamonds_v2 no longer journals its award');
  assert.match(row[1], /issuance_class/);
  assert.match(row[2], /'promotional'/);
  assert.doesNotMatch(stipend, /'purchased'/);
  assert.doesNotMatch(stipend, PURCHASE);
});

test('the yearly months in between and the lifetime month are paid only through those two', () => {
  const cron = read('pages/api/cron/vip-stipend.js');
  const calls = [...cron.matchAll(/\.rpc\(\s*'(\w+)'/g)].map((m) => m[1]);
  // The third takes unspent lifetime Diamonds back after 90 days. It gives none.
  assert.deepEqual([...new Set(calls)].sort(), [STIPEND, 'expire_lifetime_vip_diamond_lots', LIFETIME].sort());
  assert.match(cron, /p_action_key:\s*'vip_stipend'/);
});

test('only a settled Diamond purchase gives a purchase lot', () => {
  assert.match(newest(SETTLE), GIVES_A_LOT, 'the settlement no longer records what was purchased');
  assert.deepEqual(
    lotGivers(migrations),
    [],
    'Free, earned, gifted and VIP Diamonds never have a purchase lot: with one they would pay regular chips'
  );
  const code = (dir) =>
    readdirSync(join(ROOT, dir), { recursive: true })
      .filter((file) => /\.(?:[cm]?[jt]sx?)$/.test(file))
      .map((file) => join(dir, file))
      .filter((file) => read(file).includes('diamond_purchase_lots'));
  assert.deepEqual([...code('pages/api'), ...code('src/lib')], [], 'the lots belong to the database');
});

test('it sees a VIP grant that is not restricted', () => {
  const signup = newest(SIGNUP);
  assert.deepEqual(mintFaults(signup.replace("'promotional'", "'purchased'"), 500), ['is not promotional']);
  for (const line of [
    'INSERT INTO public.diamond_purchase_lots (user_id, issued) VALUES (p_user_id, 500);',
    'insert into diamond_purchase_lots(user_id, issued) values (p_user_id, 500);',
    'UPDATE public.diamond_purchase_lots SET issued = issued + 500 WHERE user_id = p_user_id;',
  ]) {
    const planted = signup.replace('v_mint := public.fn_ca_mint(', `${line}\n$&`);
    assert.notEqual(planted, signup);
    assert.deepEqual(mintFaults(planted, 500), ['touches a Diamond purchase'], line);
    assert.deepEqual(lotGivers([{ name: 'planted.sql', sql: planted }]), ['planted.sql'], line);
  }
  assert.deepEqual(
    lotGivers([{ name: 'spends.sql', sql: 'UPDATE public.diamond_purchase_lots SET consumed = consumed + v_take;' }]),
    [],
    'spending from a lot is not giving one'
  );
});
