#!/usr/bin/env node
/**
 * Read-only, zero-PII post-deploy live smoke check for the Smarter.Poker
 * acquisition, signup, verification, and admin health surfaces.
 *
 * Performs zero writes and creates zero synthetic accounts.
 * Usage: node scripts/ops/verify-signup-funnel-live.mjs [baseUrl]
 */

const BASE = String(process.argv[2] || 'https://smarter.poker').replace(/\/+$/, '');
const ROUTES = [
  '/admin/signup-health',
  '/admin/trivia-pool',
  '/admin/venue-contributions',
  '/admin/newsletter',
  '/admin/push-health',
  '/admin/notification-health',
  '/hub/admin/video-rights-moderation',
  '/hub/admin/home-game-operations',
  '/i/ZG9YGMZ',
  '/auth/signup',
  '/hub/verify-phone',
];

async function run() {
  const failures = [];

  const healthRes = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(10000) });
  const health = await healthRes.json().catch(() => null);
  if (!healthRes.ok || health?.status !== 'ok') {
    failures.push(`/api/health returned HTTP ${healthRes.status} (${health?.status || 'invalid'})`);
  }

  const signupRes = await fetch(`${BASE}/api/health/signup`, { signal: AbortSignal.timeout(15000) });
  const signup = await signupRes.json().catch(() => null);
  if (!signupRes.ok || !signup?.counts) {
    failures.push(`/api/health/signup returned HTTP ${signupRes.status}`);
  }
  const rate = signup?.seoFunnel?.rates?.engagedToSheetPct;
  if (typeof rate === 'number' && rate > 100) {
    failures.push(`seoFunnel.rates.engagedToSheetPct exceeded 100 (${rate})`);
  }

  const aliasRes = await fetch(`${BASE}/api/profile/signup-alias`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pokerAlias: 'emberlockhart' }),
    signal: AbortSignal.timeout(10000),
  });
  const aliasJson = await aliasRes.json().catch(() => null);
  if (!aliasRes.ok || aliasJson?.available !== false || !Array.isArray(aliasJson?.suggestions)) {
    failures.push(`/api/profile/signup-alias did not return suggestions array (HTTP ${aliasRes.status})`);
  }

  const routeResults = await Promise.all(
    ROUTES.map(async (route) => {
      const r = await fetch(`${BASE}${route}`, { redirect: 'follow', signal: AbortSignal.timeout(10000) });
      return { route, status: r.status };
    }),
  );
  for (const { route, status } of routeResults) {
    if (status !== 200) failures.push(`${route} returned HTTP ${status}`);
  }

  const summary = {
    ok: failures.length === 0,
    base: BASE,
    commitSha: health?.commitSha || null,
    deploymentId: health?.deploymentId || null,
    signupHealthStatus: signup?.status || null,
    newUsers24h: signup?.counts?.new_users_24h ?? null,
    newUsers7d: signup?.attribution?.realCounts?.new_users_7d ?? null,
    engagedToSheetPct: rate ?? null,
    routesChecked: routeResults.length,
    failures,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (failures.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error('[verify-signup-funnel-live] fatal:', err?.message || err);
  process.exit(1);
});
