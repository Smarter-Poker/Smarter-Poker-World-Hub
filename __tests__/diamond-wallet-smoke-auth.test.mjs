import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const named = 'sb_secret_' + 'fixture_only_not_a_real_key';
const fixtureJwt = role => 'eyJfixture.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.only';
const legacy = fixtureJwt('service_role');

// Exercise the actual command in a process with no inherited credentials or network requests.
function probe(env, setup = '') {
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', `
    ${setup}
    globalThis.fetch = async (url, init) => {
      if (url.includes('/rest/v1/')) {
        const headers = new Headers(init.headers);
        const key = headers.get('apikey');
        const bearer = headers.get('authorization');
        console.log(JSON.stringify({
          named: key === '${named}',
          jwt: key === '${legacy}' && bearer === 'Bearer ${legacy}',
          hasBearer: Boolean(bearer),
          redirect: init.redirect,
        }));
        return Response.json({ message: 'private diagnostic ' + key }, { status: 401 });
      }
      return Response.json({ ca_sha: 'same', status: 'ok', commitSha: 'fixture' });
    };
    await import('./scripts/ci/diamond-wallet-live-smoke.mjs');
  `], { cwd: root, encoding: 'utf8', env });
  assert.equal(run.status, 3, run.stderr);
  assert.match(run.stdout, /UNKNOWN \(exit 3\)/);
  assert.doesNotMatch(run.stdout + run.stderr, /private diagnostic|fixture_only|eyJfixture/);
  return run.stdout;
}

test('wallet smoke prefers the Hub key, never sends an opaque bearer and reports a rejected key', () => {
  for (const env of [
    { SUPABASE_SECRET_KEY: named, SUPABASE_SERVICE_ROLE_KEY: legacy },
    { SUPABASE_SERVICE_ROLE_KEY: named },
  ]) {
    const output = probe(env);
    assert.deepEqual(JSON.parse(output.split('\n')[0]), {
      named: true, jwt: false, hasBearer: false, redirect: 'error',
    });
    assert.match(output, /HTTP 401.*Hub Live Check/);
  }
});

test('the legacy service JWT remains supported, and a public key cannot authorize the smoke', () => {
  assert.match(probe({ SUPABASE_SERVICE_ROLE_KEY: legacy }), /"jwt":true/);
  for (const key of ['sb_publishable_fixture', fixtureJwt('anon'), '']) {
    const output = probe({ SUPABASE_SECRET_KEY: 'sb_publishable_fixture', SUPABASE_KEY: key });
    assert.doesNotMatch(output, /"hasBearer"/);
    assert.match(output, /Hub Live Check/);
  }
});

test('only a local production Mac can prefer the wallet Keychain item over a stale legacy variable', () => {
  const setup = `
    import childProcess from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    childProcess.spawnSync = (file, args) => {
      if (file !== '/usr/bin/security' || !args.includes('Smarter.Poker Diamond Wallet Smoke') ||
          !args.includes('kuklfnapbkmacvwxktbh')) throw Error('wrong Keychain lookup');
      console.log('keychain lookup');
      return { status: 0, stdout: '${named}' };
    };
    syncBuiltinESMExports();
  `;
  const env = { HOME: '/fixture', SUPABASE_SERVICE_ROLE_KEY: legacy };
  assert.match(probe(env, setup), /keychain lookup[\s\S]*"named":true/);
  for (const override of [
    { CI: 'true' }, { SUPABASE_SECRET_KEY: named },
    { SUPABASE_URL: 'https://kuklfnapbkmacvwxktbh.supabase.co.example.org' },
  ]) {
    assert.doesNotMatch(probe({ ...env, ...override }, setup), /keychain lookup/);
  }
});

test('the hosted wallet probe is opt-in on protected main, never scheduled', () => {
  const workflow = readFileSync(new URL('../.github/workflows/hub-live-check.yml', import.meta.url), 'utf8');
  assert.match(workflow, /workflow_dispatch:\s+inputs:\s+diamond_wallet:[\s\S]*?type: boolean\s+default: false/);
  const steps = workflow.split(/\n      - /).filter(step => step.includes('npm run smoke:diamond-wallet'));
  assert.equal(steps.length, 1);
  assert.match(steps[0], /if: github.event_name == 'workflow_dispatch' && github.ref == 'refs\/heads\/main' && inputs.diamond_wallet\n/);
  assert.match(steps[0], /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
});

// Use a literal response independent of the snapshot so removing a field cannot
// silently update the fixture. Ticket value is separate from spendable diamonds.
test('wallet smoke requires numeric ticket value and still reports unexpected fields', () => {
  for (const [ticket, expected] of [
    [{ ticket_value: 25 }, 0],
    [{ ticket_value: 0 }, 0],
    [{}, 1],
    [{ ticket_value: null }, 1],
    [{ ticket_value: 'invalid' }, 1],
    [{ ticket_value: 25, future_field: 0 }, 3],
  ]) {
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', `
      globalThis.fetch = async url => {
        const responses = {
          fn_diamond_wallet_summary: {
            user_id: 'test', on_hand: 100, collateral: 20, sendable: 80, in_arena: 0,
            arena_seats: 0, arena_entries: 0, arena: null, lifetime_earned: 100,
            lifetime_spent: 0, read_at: 'now', ...${JSON.stringify(ticket)}
          },
          fn_diamond_lifetime_totals: [{ lifetime_earned: 100, lifetime_spent: 0, credits: 1, debits: 0 }],
          fn_diamond_flow_by_kind: {
            user_id: 'test', spent: [], earned: [], spent_total: 0, earned_total: 100,
            spent_last30: 0, earned_last30: 100, read_at: 'now'
          },
          fn_diamond_kind_bucket: [{ bucket: 'gifts_sent' }],
          fn_diamond_kind_row_label: 'Gift',
          fn_diamond_ledger_line: 'Gift sent',
        };
        if (url.includes('/diamond_transactions?')) return Response.json([{ user_id: 'test', player_line: 'Gift' }]);
        if (url.includes('/rpc/')) return Response.json(responses[url.split('/').pop()]);
        return Response.json({ ca_sha: 'same', status: 'ok', commitSha: 'fixture' });
      };
      await import('./scripts/ci/diamond-wallet-live-smoke.mjs');
    `], { cwd: root, encoding: 'utf8', env: { SUPABASE_SECRET_KEY: named } });
    assert.equal(run.status, expected, run.stdout + run.stderr);
    if (expected === 1) assert.match(run.stdout, /ticket_value/);
    if (expected === 3) assert.match(run.stdout, /future_field/);
  }
});
