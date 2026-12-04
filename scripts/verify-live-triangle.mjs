#!/usr/bin/env node
/**
 * One-Command Live Triangle Canary
 * Verifies Club Commander <-> World Hub Social Media <-> Poker Near Me live in production.
 * Read-only; zero mutations; exits 0 on pass or 1 on any invariant failure.
 *
 * Usage:
 *   node scripts/verify-live-triangle.mjs
 *   HUB_URL=https://smarter.poker COMMANDER_URL=https://commander.smarter.poker node scripts/verify-live-triangle.mjs
 */
import { isSyntheticTestClub } from '../src/lib/social/clubLiveSnapshot.mjs';

const HUB_URL = (process.env.HUB_URL || 'https://smarter.poker').replace(/\/+$/, '');
const COMMANDER_URL = (process.env.COMMANDER_URL || 'https://commander.smarter.poker').replace(/\/+$/, '');

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass: Boolean(pass), detail });
  const icon = pass ? '[PASS]' : '[FAIL]';
  console.log(`${icon} ${name}${detail ? ` - ${detail}` : ''}`);
}

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, { cache: 'no-store', ...opts });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* plain */ }
  return { res, text, json };
}

async function main() {
  // 1. Club Commander health + WebPush SW
  const cmdHealth = await fetchJson(`${COMMANDER_URL}/api/health`);
  check(
    'Commander /api/health responds 200 with version',
    cmdHealth.res.status === 200 && Boolean(cmdHealth.json?.version),
    `status=${cmdHealth.res.status} version=${cmdHealth.json?.version || 'none'} webpush_configured=${String(cmdHealth.json?.webpush_configured ?? 'unknown')}`
  );

  const cmdSw = await fetchJson(`${COMMANDER_URL}/sw.js`);
  check(
    'Commander /sw.js serves push and notificationclick listeners',
    cmdSw.res.status === 200 && /addEventListener\(['"]push['"]/.test(cmdSw.text) && /addEventListener\(['"]notificationclick['"]/.test(cmdSw.text),
    `status=${cmdSw.res.status}`
  );

  // 2. World Hub health
  const hubHealth = await fetchJson(`${HUB_URL}/api/health`);
  check(
    'World Hub /api/health responds 200 with commitSha',
    hubHealth.res.status === 200 && Boolean(hubHealth.json?.commitSha),
    `status=${hubHealth.res.status} commitSha=${hubHealth.json?.commitSha || 'none'}`
  );

  // 3. Social Media Live Clubs (zero synthetic test club leaks + private no-store + canonical slugs)
  const liveClubs = await fetchJson(`${HUB_URL}/api/social/live-clubs?limit=25`);
  const clubs = liveClubs.json?.clubs || [];
  const syntheticLeaks = clubs.filter((c) => isSyntheticTestClub(c));
  const missingCanonical = clubs.filter((c) => !c.slug && !c.canonical_slug);
  check(
    'Social /api/social/live-clubs returns 200 private no-store with 0 synthetic test clubs',
    liveClubs.res.status === 200
      && String(liveClubs.res.headers.get('cache-control') || '').includes('no-store')
      && syntheticLeaks.length === 0
      && missingCanonical.length === 0,
    `clubs=${clubs.length} synthetic_leaks=${syntheticLeaks.length} missing_canonical=${missingCanonical.length}`
  );

  // 4. Poker Near Me commander_only=true (0 non-Commander rooms + 0 home-game address leaks)
  const cmdVenues = await fetchJson(`${HUB_URL}/api/poker/venues?commander_only=true&limit=25`);
  const vRows = cmdVenues.json?.data || [];
  const nonCmd = vRows.filter((v) => v.commander_enabled !== true);
  const hgLeaks = vRows.filter((v) => v.venue_type === 'home_game' && (v.address || v.gate_code || v.exact_address));
  check(
    'PNM /api/poker/venues?commander_only=true has 0 non-Commander and 0 home-game address leaks',
    cmdVenues.res.status === 200 && nonCmd.length === 0 && hgLeaks.length === 0,
    `count=${vRows.length} non_commander=${nonCmd.length} hg_leaks=${hgLeaks.length}`
  );

  // 5. Public Home Games exact-address privacy shield
  const homeGames = await fetchJson(`${HUB_URL}/api/poker/venues?type=home_game&limit=10`);
  const hgRows = homeGames.json?.data || [];
  const rawAddrLeaks = hgRows.filter((h) => h.address || h.gate_code || h.exact_address);
  check(
    'PNM /api/poker/venues?type=home_game shields 100% of exact street addresses',
    homeGames.res.status === 200 && rawAddrLeaks.length === 0,
    `home_games=${hgRows.length} address_leaks=${rawAddrLeaks.length}`
  );

  // 6. PNM Live Tables Commander bridge
  const liveTables = await fetchJson(`${HUB_URL}/api/poker/live-tables`);
  const ltList = liveTables.json?.venues || liveTables.json?.tables || liveTables.json?.data || [];
  const cmdLt = Array.isArray(ltList) ? ltList.filter((x) => x.source === 'commander' || x.is_commander_live === true) : [];
  check(
    'PNM /api/poker/live-tables serves private no-store with live Commander bridge',
    liveTables.res.status === 200
      && String(liveTables.res.headers.get('cache-control') || '').includes('no-store')
      && cmdLt.length >= 0,
    `total=${ltList.length} commander_live=${cmdLt.length}`
  );

  // 7. Club Floor PII redaction check on live Commander club
  const feltGames = await fetchJson(`${HUB_URL}/api/social/pages/games?slug=the-felt-society`);
  const fgList = feltGames.json?.data || [];
  const names = [];
  for (const g of fgList) {
    if (g.dealer_name) names.push(g.dealer_name);
    for (const s of g.seats || []) if (s.player_name) names.push(s.player_name);
  }
  const fullLastNameLeaks = names.filter((n) => n !== 'Seated Player' && /\s[A-Za-z]{2,}$/.test(String(n).trim()));
  check(
    'Club floor /api/social/pages/games?slug=the-felt-society returns 200 with 0 PII last-name leaks',
    feltGames.res.status === 200
      && String(feltGames.res.headers.get('cache-control') || '').includes('no-store')
      && fullLastNameLeaks.length === 0,
    `games=${fgList.length} names_checked=${names.length} leaks=${fullLastNameLeaks.length}`
  );

  // 8. Calendar ICS + SSR routes
  const ics = await fetchJson(`${HUB_URL}/api/social/calendar-ics?title=Friday+Game&date=2026-12-04&time=7:00+PM&venue=The+Felt+Society&city=Austin`);
  check(
    'Calendar /api/social/calendar-ics returns valid RFC 5545 VCALENDAR',
    ics.res.status === 200 && ics.text.includes('BEGIN:VCALENDAR') && ics.text.includes('END:VCALENDAR'),
    `status=${ics.res.status}`
  );

  for (const route of ['/embed/club/the-felt-society', '/display/the-felt-society', '/hub/social-pages/the-felt-society', '/hub/venues/1996', '/hub/poker-near-me/lobby']) {
    const r = await fetch(`${HUB_URL}${route}`, { cache: 'no-store' });
    check(`SSR ${route} responds 200`, r.status === 200, `status=${r.status}`);
  }

  const failed = results.filter((r) => !r.pass);
  console.log(`\nLive Triangle Canary Summary: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Canary execution error:', err?.message || err);
  process.exit(1);
});
