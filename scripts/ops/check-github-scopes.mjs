#!/usr/bin/env node
/**
 * Read-only GitHub token scope & PR-creation capability preflight for World Hub.
 *
 * Probes the active GitHub token's permissions against
 * `Smarter-Poker/Smarter-Poker-World-Hub` without ever printing, logging, or
 * returning any token value. Reports whether `gh pr create` can be used or if
 * the `github` MCP `create_pull_request` route must be used instead.
 *
 * Usage:
 *   node scripts/ops/check-github-scopes.mjs [--repo owner/name] [--json] [--require-gh-pr]
 */

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const DEFAULT_WORLD_HUB_REPO = 'Smarter-Poker/Smarter-Poker-World-Hub';

export function parseScopesHeader(headerValue) {
  if (typeof headerValue !== 'string' || !headerValue.trim()) return [];
  return [...new Set(headerValue.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))].sort();
}

/**
 * Pure capability evaluator.
 * Classic PATs expose `x-oauth-scopes`; fine-grained PATs omit `x-oauth-scopes`
 * and rely on repository-level permissions (`permissions.push` / `permissions.pull`).
 */
export function evaluateGitHubCapabilities({
  repo = DEFAULT_WORLD_HUB_REPO,
  hasToken = false,
  status = null,
  scopes = [],
  isPrivate = true,
  permissions = null,
  tokenExpiration = null,
  error = null,
} = {}) {
  const normalizedScopes = Array.isArray(scopes) ? scopes.map((s) => String(s).toLowerCase()) : parseScopesHeader(scopes);
  const scopeSet = new Set(normalizedScopes);

  if (!hasToken) {
    return {
      repo,
      status: null,
      tokenPresent: false,
      canCreatePrViaGh: false,
      recommendedRoute: 'github_mcp',
      reason: 'No active GH_TOKEN / GITHUB_TOKEN or gh auth token found; use github MCP create_pull_request.',
      scopes: [],
      permissions: null,
      tokenExpiration: null,
    };
  }

  if (error || status === null) {
    return {
      repo,
      status,
      tokenPresent: true,
      canCreatePrViaGh: false,
      recommendedRoute: 'github_mcp',
      reason: `GitHub API probe failed (${error || 'network error'}); fall back to github MCP create_pull_request.`,
      scopes: normalizedScopes,
      permissions: permissions || null,
      tokenExpiration: tokenExpiration || null,
    };
  }

  if (status === 401 || status === 403 || status === 404) {
    return {
      repo,
      status,
      tokenPresent: true,
      canCreatePrViaGh: false,
      recommendedRoute: 'github_mcp',
      reason: `Active GitHub token returned HTTP ${status} for ${repo}; gh pr create will fail, use github MCP create_pull_request.`,
      scopes: normalizedScopes,
      permissions: permissions || null,
      tokenExpiration: tokenExpiration || null,
    };
  }

  const isClassicPat = normalizedScopes.length > 0;
  const hasClassicRepoScope = scopeSet.has('repo') || (!isPrivate && scopeSet.has('public_repo'));
  const hasWritePerm = Boolean(permissions?.push || permissions?.admin || permissions?.maintain);

  if (status >= 200 && status < 300) {
    if (isClassicPat && !hasClassicRepoScope) {
      return {
        repo,
        status,
        tokenPresent: true,
        canCreatePrViaGh: false,
        recommendedRoute: 'github_mcp',
        reason: `Active classic PAT lacks required repo scope (has: ${normalizedScopes.join(', ')}); use github MCP create_pull_request.`,
        scopes: normalizedScopes,
        permissions: permissions || null,
        tokenExpiration: tokenExpiration || null,
      };
    }
    if (!hasWritePerm) {
      return {
        repo,
        status,
        tokenPresent: true,
        canCreatePrViaGh: false,
        recommendedRoute: 'github_mcp',
        reason: `Active token lacks push/write permissions on ${repo}; use github MCP create_pull_request.`,
        scopes: normalizedScopes,
        permissions: permissions || null,
        tokenExpiration: tokenExpiration || null,
      };
    }
    return {
      repo,
      status,
      tokenPresent: true,
      canCreatePrViaGh: true,
      recommendedRoute: 'gh_cli',
      reason: `Active token has write access on ${repo}; gh pr create is permitted.`,
      scopes: normalizedScopes,
      permissions: permissions || null,
      tokenExpiration: tokenExpiration || null,
    };
  }

  return {
    repo,
    status,
    tokenPresent: true,
    canCreatePrViaGh: false,
    recommendedRoute: 'github_mcp',
    reason: `Unexpected HTTP ${status} from GitHub API; use github MCP create_pull_request.`,
    scopes: normalizedScopes,
    permissions: permissions || null,
    tokenExpiration: tokenExpiration || null,
  };
}

function resolveToken({ env = process.env, execGhAuthToken } = {}) {
  const fromEnv = String(env?.GH_TOKEN || env?.GITHUB_TOKEN || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const out = execGhAuthToken
      ? execGhAuthToken()
      : execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return String(out || '').trim() || null;
  } catch {
    return null;
  }
}

export async function probeGitHubScopes({
  repo = DEFAULT_WORLD_HUB_REPO,
  env = process.env,
  fetchImpl = globalThis.fetch,
  execGhAuthToken,
  timeoutMs = 8000,
} = {}) {
  const token = resolveToken({ env, execGhAuthToken });
  if (!token) {
    return evaluateGitHubCapabilities({ repo, hasToken: false });
  }

  try {
    const res = await fetchImpl(`https://api.github.com/repos/${repo}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await res.json().catch(() => null);
    const scopes = parseScopesHeader(res.headers?.get?.('x-oauth-scopes') || '');
    const tokenExpiration = res.headers?.get?.('github-authentication-token-expiration') || null;
    return evaluateGitHubCapabilities({
      repo,
      hasToken: true,
      status: res.status,
      scopes,
      isPrivate: body?.private !== false,
      permissions: body?.permissions || null,
      tokenExpiration,
    });
  } catch (err) {
    return evaluateGitHubCapabilities({
      repo,
      hasToken: true,
      status: null,
      error: String(err?.name || 'request_failed'),
    });
  }
}

async function main() {
  const argv = process.argv.slice(2);
  let repo = DEFAULT_WORLD_HUB_REPO;
  let json = false;
  let requireGhPr = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repo' && argv[i + 1]) repo = argv[++i];
    else if (argv[i] === '--json') json = true;
    else if (argv[i] === '--require-gh-pr') requireGhPr = true;
  }
  const result = await probeGitHubScopes({ repo });
  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`[check-github-scopes] repo=${result.repo} route=${result.recommendedRoute} canCreatePrViaGh=${result.canCreatePrViaGh}`);
    console.log(`  reason: ${result.reason}`);
    if (result.scopes.length) console.log(`  scopes: ${result.scopes.join(', ')}`);
    if (result.tokenExpiration) console.log(`  expires: ${result.tokenExpiration}`);
  }
  if (requireGhPr && !result.canCreatePrViaGh) process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('[check-github-scopes] fatal:', err?.message || err);
    process.exit(1);
  });
}
