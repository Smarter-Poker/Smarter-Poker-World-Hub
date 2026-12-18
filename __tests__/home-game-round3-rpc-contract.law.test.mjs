// LAW (2026-12-18): round three was built by two lanes at once. The screens
// call these RPCs with exactly these parameter names, and the database lane
// builds them to the same list. A rename on either side fails here before it
// ships (a call with a wrong parameter name is a 404 at runtime).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

export const ROUND3_RPCS = Object.freeze({
  hg_address_view_log: ['p_game'],
  hg_rate: ['p_game', 'p_user', 'p_up'],
  hg_reputation: ['p_user'],
  hg_safety_alert: ['p_game', 'p_kind', 'p_note'],
  hg_flag_underage: ['p_group', 'p_user', 'p_note'],
  hg_transfer_group: ['p_group', 'p_to_user'],
  hg_my_data_export: [],
  hg_host_roster_export: ['p_group'],
});

const root = new URL('../', import.meta.url);
const sources = ['src/lib/home-games', 'src/components/home-games'].flatMap((dir) =>
  readdirSync(new URL(dir + '/', root)).filter((f) => /\.(mjs|js|jsx)$/.test(f)).map((f) => readFileSync(new URL(dir + '/' + f, root), 'utf8'))).join('\n');

test('every round three RPC the screens call uses exactly the agreed parameters', () => {
  for (const [name, params] of Object.entries(ROUND3_RPCS)) {
    const calls = [...sources.matchAll(new RegExp(`rpc\\('${name}'(?:,\\s*\\{([^}]*)\\})?\\)`, 'g'))];
    assert.ok(calls.length, `${name} is never called`);
    for (const call of calls) {
      const used = (call[1] || '').match(/p_[a-z_]+/g) || [];
      assert.deepEqual([...used].sort(), [...params].sort(), name);
    }
  }
});

test('once the database lane lands its migrations, each RPC exists with those parameters', () => {
  const sql = readdirSync(new URL('supabase/migrations/', root)).filter((f) => f >= '20261218' && /home_game/.test(f))
    .map((f) => readFileSync(new URL('supabase/migrations/' + f, root), 'utf8')).join('\n');
  for (const [name, params] of Object.entries(ROUND3_RPCS)) {
    const m = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\(([^)]*)\\)`, 'i').exec(sql);
    if (!m) continue; // not landed yet; the first test still pins the screens
    const declared = (m[1].match(/\bp_[a-z_]+/g) || []);
    assert.deepEqual(declared, params, name);
  }
});
