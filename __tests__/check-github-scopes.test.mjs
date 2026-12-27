/**
 * Unit tests for `scripts/ops/check-github-scopes.mjs` (2026-12-26).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_WORLD_HUB_REPO,
  evaluateGitHubCapabilities,
  parseScopesHeader,
  probeGitHubScopes,
} from '../scripts/ops/check-github-scopes.mjs';

const SECRET_TOKEN = 'ghp_super_secret_token_value_never_print';

test('parseScopesHeader normalizes and deduplicates x-oauth-scopes', () => {
  assert.deepEqual(parseScopesHeader('repo, workflow, REPO , read:org'), ['read:org', 'repo', 'workflow']);
  assert.deepEqual(parseScopesHeader(''), []);
});

test('evaluateGitHubCapabilities distinguishes gh_cli vs github_mcp routes', () => {
  const okClassic = evaluateGitHubCapabilities({
    hasToken: true,
    status: 200,
    scopes: ['repo', 'read:org'],
    isPrivate: true,
    permissions: { push: true, pull: true },
  });
  assert.equal(okClassic.canCreatePrViaGh, true);
  assert.equal(okClassic.recommendedRoute, 'gh_cli');

  const missingScope = evaluateGitHubCapabilities({
    hasToken: true,
    status: 200,
    scopes: ['read:org'],
    isPrivate: true,
    permissions: { push: true, pull: true },
  });
  assert.equal(missingScope.canCreatePrViaGh, false);
  assert.equal(missingScope.recommendedRoute, 'github_mcp');

  const forbidden = evaluateGitHubCapabilities({
    hasToken: true,
    status: 403,
    scopes: ['repo'],
  });
  assert.equal(forbidden.canCreatePrViaGh, false);
  assert.equal(forbidden.recommendedRoute, 'github_mcp');

  const fineGrainedWrite = evaluateGitHubCapabilities({
    hasToken: true,
    status: 200,
    scopes: [],
    isPrivate: true,
    permissions: { push: true, pull: true },
  });
  assert.equal(fineGrainedWrite.canCreatePrViaGh, true);
  assert.equal(fineGrainedWrite.recommendedRoute, 'gh_cli');

  const readOnly = evaluateGitHubCapabilities({
    hasToken: true,
    status: 200,
    scopes: [],
    isPrivate: true,
    permissions: { push: false, pull: true },
  });
  assert.equal(readOnly.canCreatePrViaGh, false);
  assert.equal(readOnly.recommendedRoute, 'github_mcp');

  const noToken = evaluateGitHubCapabilities({ hasToken: false });
  assert.equal(noToken.canCreatePrViaGh, false);
  assert.equal(noToken.recommendedRoute, 'github_mcp');
});

test('probeGitHubScopes never leaks the token value in output or error paths', async () => {
  const res = await probeGitHubScopes({
    repo: DEFAULT_WORLD_HUB_REPO,
    env: { GH_TOKEN: SECRET_TOKEN },
    fetchImpl: async () => new Response(JSON.stringify({ private: true, permissions: { push: true } }), {
      status: 200,
      headers: {
        'x-oauth-scopes': 'repo, workflow',
        'github-authentication-token-expiration': '2027-02-01 00:00:00 UTC',
      },
    }),
  });
  assert.equal(res.canCreatePrViaGh, true);
  assert.equal(res.recommendedRoute, 'gh_cli');
  assert.doesNotMatch(JSON.stringify(res), new RegExp(SECRET_TOKEN));

  const errRes = await probeGitHubScopes({
    repo: DEFAULT_WORLD_HUB_REPO,
    env: { GH_TOKEN: SECRET_TOKEN },
    fetchImpl: async () => { throw new Error(`boom ${SECRET_TOKEN}`); },
  });
  assert.equal(errRes.canCreatePrViaGh, false);
  assert.equal(errRes.recommendedRoute, 'github_mcp');
  assert.doesNotMatch(JSON.stringify(errRes), new RegExp(SECRET_TOKEN));
});
