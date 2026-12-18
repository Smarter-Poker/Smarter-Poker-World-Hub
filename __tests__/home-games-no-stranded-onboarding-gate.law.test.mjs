// LAW (2026-12-18): no Home Games gate may require a profile flag that nothing
// sets any more.
//
// fn_hg_require_onboarded_on_write refused every write unless
// profiles.home_games_onboarded_at was set, and only the retired welcome flow
// set it, so every account created after 2026-04-27 was locked out of joining,
// seating and RSVPs for eight months (Club Arena #13644). This law finds every
// Home Games function whose newest definition in supabase/migrations reads a
// profile flag and raises when it is empty, and requires one of:
//   - the definition also accepts a current Home Game terms or age acceptance
//     (hg_terms_acceptance), which the screens record today; or
//   - product code (src, pages) still sets the flag; or
//   - nothing in this repository calls the function (a retired RPC), recorded
//     below with its reason.
// A new gate of this shape fails here until one of those is true.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const dir = join(root, 'supabase/migrations');
// The Home Games schema snapshot is the baseline; dated migrations follow in order.
const files = ['ZZZZ_snapshot_home_games_schema.sql', ...readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort()];

// Gates nothing here calls, with the reason they are harmless today.
const RETIRED = Object.freeze({
  'public.create_home_group': 'retired RPC: groups are created by Commander POST /api/home-games/groups with the service role; no World Hub or Commander code calls it (checked 2026-12-18)',
});

function walk(d, out = []) {
  for (const name of readdirSync(d)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(d, name);
    if (statSync(p).isDirectory()) walk(p, out); else if (/\.(js|jsx|mjs|ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}
// Product code only: a test fixture or qualification script setting the flag
// (scripts/qualify-home-games-phase3.mjs does) is exactly what hid the defect.
const code = ['src', 'pages'].flatMap((d) => walk(join(root, d))).map((p) => readFileSync(p, 'utf8')).join('\n');

/** Functions whose body reads `SELECT <flag> INTO v FROM public.profiles` and raises when v IS NULL. */
function gatesIn(sql) {
  const out = [];
  for (const m of sql.matchAll(/FUNCTION\s+((?:public|smarter_private)\.[a-z0-9_]+)\s*\(([\s\S]*?)\$(\w*)\$([\s\S]*?)\$\3\$/gi)) {
    const body = m[4];
    for (const g of body.matchAll(/SELECT\s+([a-z_]+)\s+INTO\s+(\w+)\s+FROM\s+(?:public\.)?profiles\b[\s\S]{0,200}?IF\s+\2\s+IS\s+(?:NULL\s+THEN\s+RAISE|NOT\s+NULL\s+THEN\s+RETURN\s+NEW;\s*END\s+IF;[\s\S]{0,600}?RAISE)/gi)) {
      out.push({ fn: m[1].toLowerCase(), flag: g[1].toLowerCase() });
    }
  }
  return out;
}

test('every profile-flag gate in a Home Games function can still be satisfied', () => {
  const latest = new Map();
  assert.ok(files.length > 100, 'the migration history was found');
  for (const f of files) {
    const sql = readFileSync(join(dir, f), 'utf8');
    for (const g of gatesIn(sql)) latest.set(g.fn, { ...g, file: f });
  }
  assert.ok(latest.has('public.fn_hg_require_onboarded_on_write'), 'the onboarding trigger gate is found');
  const stranded = [];
  for (const [fn, g] of latest) {
    // The newest migration that touches the function, a definition or an in-place edit.
    const touching = files.filter((f) => readFileSync(join(dir, f), 'utf8').includes(fn.split('.')[1]));
    const newest = readFileSync(join(dir, touching.at(-1)), 'utf8');
    // The acceptance must sit in that function's own definition or in-place edit:
    // within the text that follows its name, not anywhere in the file.
    const name = fn.split('.')[1];
    const acceptance = [...newest.matchAll(new RegExp(name, 'g'))]
      .some((m) => /hg_terms_acceptance[\s\S]{0,400}hg_terms_version|hg_terms_version[\s\S]{0,400}hg_terms_acceptance/.test(newest.slice(m.index, m.index + 4000)));
    const setter = new RegExp(`\\b${g.flag}\\s*[:=]`).test(code);
    const called = new RegExp(`\\b${fn.split('.')[1]}\\b\\s*['"]?\\s*[,)]|rpc\\(['"]${fn.split('.')[1]}['"]`).test(code);
    if (acceptance || setter) continue;
    if (RETIRED[fn] && !called) continue;
    stranded.push(`${fn} requires profiles.${g.flag} (${g.file}); nothing sets it and no current acceptance satisfies it`);
  }
  assert.deepEqual(stranded, []);
});

test('a retired gate stays uncalled', () => {
  for (const fn of Object.keys(RETIRED)) {
    assert.doesNotMatch(code, new RegExp(`rpc\\(['"]${fn.split('.')[1]}['"]`), `${fn} is called again: it needs a satisfiable gate`);
  }
});
