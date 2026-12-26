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
function probe(env) {
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', `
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

test('the hosted wallet probe is opt-in on protected main, never scheduled', () => {
  const workflow = readFileSync(new URL('../.github/workflows/hub-live-check.yml', import.meta.url), 'utf8');
  assert.match(workflow, /workflow_dispatch:\s+inputs:\s+diamond_wallet:[\s\S]*?type: boolean\s+default: false/);
  const steps = workflow.split(/\n      - /).filter(step => step.includes('npm run smoke:diamond-wallet'));
  assert.equal(steps.length, 1);
  assert.match(steps[0], /if: github.event_name == 'workflow_dispatch' && github.ref == 'refs\/heads\/main' && inputs.diamond_wallet\n/);
  assert.match(steps[0], /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
});
