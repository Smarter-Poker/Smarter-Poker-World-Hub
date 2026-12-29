#!/usr/bin/env node
/**
 * Unified Post-Deploy Full Live SEO/AEO Regression Audit
 * Runs:
 *  1. Live Sitemap Zero-Redirect Canary (scripts/seo/verify-sitemap-zero-redirects.mjs)
 *  2. Phase 59 Club Commander Interactive & B2B Growth Routes + .md Mirrors
 *  3. /api/ai/facts Verification (25 cityMarkets + Phase 59 URLs)
 *  4. /api/mcp 74-Tool Smoke Check (get_club_commander_info)
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMMANDER_CITY_MARKETS, getCityTournamentsHref } from '../../src/content/commander/cityMarkets.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = (process.env.SITE_URL || 'https://smarter.poker').replace(/\/$/, '');

const PHASE59_PROBES = [
  { path: '/club-commander/demo', type: 'text/html' },
  { path: '/club-commander/demo.md', type: 'text/markdown' },
  { path: '/club-commander/templates', type: 'text/html' },
  { path: '/club-commander/templates.md', type: 'text/markdown' },
  { path: '/club-commander/badges', type: 'text/html' },
  { path: '/club-commander/badges.md', type: 'text/markdown' },
  { path: '/club-commander/compare', type: 'text/html' },
  { path: '/club-commander/compare.md', type: 'text/markdown' },
  { path: '/club-commander/cities/phoenix', type: 'text/html' },
  { path: '/club-commander/cities/chicago', type: 'text/html' },
  { path: '/club-commander/cities/seattle', type: 'text/html' },
  { path: '/club-commander/startup-cost-calculator', type: 'text/html' },
  { path: '/club-commander/startup-cost-calculator.md', type: 'text/markdown' },
  { path: '/club-commander/hardware-guide', type: 'text/html' },
  { path: '/club-commander/hardware-guide.md', type: 'text/markdown' },
  { path: '/club-commander/qr-posters', type: 'text/html' },
  { path: '/club-commander/qr-posters.md', type: 'text/markdown' },
  { path: '/club-commander/api-docs', type: 'text/html' },
  { path: '/club-commander/api-docs.md', type: 'text/markdown' },
  { path: '/club-commander/global/toronto', type: 'text/html' },
  { path: '/club-commander/global/toronto.md', type: 'text/markdown' },
  { path: '/club-commander/global/london', type: 'text/html' },
  { path: '/api/datasets/us-poker-rooms-2027?format=csv', type: 'text/csv' },
  { path: '/api/datasets/us-poker-rooms-2027?format=json', type: 'application/json' },
  { path: '/poker-rooms/near-airport', type: 'text/html' },
  { path: '/poker-rooms/near-airport.md', type: 'text/markdown' },
  { path: '/poker-rooms/near-airport/las', type: 'text/html' },
  { path: '/poker-rooms/near-airport/las.md', type: 'text/markdown' },
  { path: '/poker-rooms/near-airport/dfw', type: 'text/html' },
  { path: '/poker-rooms/24-hour', type: 'text/html' },
  { path: '/poker-rooms/24-hour.md', type: 'text/markdown' },
  { path: '/poker-rooms/texas-time-rake-clubs', type: 'text/html' },
  { path: '/poker-rooms/texas-time-rake-clubs.md', type: 'text/markdown' },
  { path: '/club-commander/best-poker-room-management-software', type: 'text/html' },
  { path: '/club-commander/best-poker-room-management-software.md', type: 'text/markdown' },
  { path: '/club-commander/vs-lynx-poker', type: 'text/html' },
  { path: '/club-commander/vs-the-tournament-director', type: 'text/html' },
  { path: '/compare/best-poker-home-game-apps', type: 'text/html' },
  { path: '/compare/best-poker-home-game-apps.md', type: 'text/markdown' },
  { path: '/compare/smarter-poker-vs-chips-of-fury', type: 'text/html' },
  { path: '/compare/smarter-poker-vs-pokerrrr-2', type: 'text/html' },
  { path: '/compare/best-free-gto-poker-trainers-2027', type: 'text/html' },
  { path: '/compare/best-free-gto-poker-trainers-2027.md', type: 'text/markdown' },
  { path: '/compare/smarter-poker-vs-live-poker-theory', type: 'text/html' },
  { path: '/compare/smarter-poker-vs-pokerstars-learn', type: 'text/html' },
  { path: '/compare/best-poker-trivia-and-quiz-apps', type: 'text/html' },
  { path: '/compare/best-free-poker-bankroll-tracker-apps', type: 'text/html' },
  { path: '/compare/best-poker-dealer-toke-tracker-apps', type: 'text/html' },
  { path: '/compare/best-ai-poker-coaches-2027', type: 'text/html' },
  { path: '/compare/best-ai-poker-coaches-2027.md', type: 'text/markdown' },
  { path: '/guides/how-to-run-a-poker-home-game-league', type: 'text/html' },
  { path: '/guides/how-to-run-a-poker-home-game-league.md', type: 'text/markdown' },
  { path: '/club-commander/home-game-partners', type: 'text/html' },
  { path: '/club-commander/home-game-partners?format=md', type: 'text/markdown' },
  { path: '/club-commander/home-game-templates', type: 'text/html' },
  { path: '/club-commander/home-game-templates?format=md', type: 'text/markdown' },
  { path: '/club-commander/bar-poker-league-software', type: 'text/html' },
  { path: '/club-commander/bar-poker-league-software?format=md', type: 'text/markdown' },
  { path: '/club-commander/charity-poker-tournament-software', type: 'text/html' },
  { path: '/club-commander/charity-poker-tournament-software?format=md', type: 'text/markdown' },
  { path: '/club-commander/home-game-qr-poster', type: 'text/html' },
  { path: '/club-commander/home-game-qr-poster?format=md', type: 'text/markdown' },
  { path: '/club-commander/migrate-home-game-to-club-commander', type: 'text/html' },
  { path: '/club-commander/migrate-home-game-to-club-commander?format=md', type: 'text/markdown' },
  { path: '/club-commander/vs-blind-valet', type: 'text/html' },
  { path: '/club-commander/vs-blind-valet.md', type: 'text/markdown' },
  { path: '/club-commander/vs-pokernow', type: 'text/html' },
  { path: '/club-commander/vs-pokernow.md', type: 'text/markdown' },
  { path: '/club-commander/vs-blinds-are-up', type: 'text/html' },
  { path: '/club-commander/vs-blinds-are-up.md', type: 'text/markdown' },
  { path: '/club-commander/vs-pokerrrr-2', type: 'text/html' },
  { path: '/club-commander/vs-pokerrrr-2.md', type: 'text/markdown' },
  { path: '/club-commander/vs-pokerbros', type: 'text/html' },
  { path: '/club-commander/vs-pokerbros.md', type: 'text/markdown' },
  { path: '/club-commander/vs-clubgg', type: 'text/html' },
  { path: '/club-commander/vs-clubgg.md', type: 'text/markdown' },
  { path: '/club-commander/corporate-and-office-poker-nights', type: 'text/html' },
  { path: '/club-commander/corporate-and-office-poker-nights.md', type: 'text/markdown' },
  { path: '/club-commander/vs-pppoker', type: 'text/html' },
  { path: '/club-commander/vs-pppoker.md', type: 'text/markdown' },
  { path: '/club-commander/college-and-fraternity-poker-nights', type: 'text/html' },
  { path: '/club-commander/college-and-fraternity-poker-nights.md', type: 'text/markdown' },
  { path: '/club-commander/bachelor-party-and-private-event-poker', type: 'text/html' },
  { path: '/club-commander/bachelor-party-and-private-event-poker.md', type: 'text/markdown' },
  { path: '/club-commander/vs-poker-timer-pro', type: 'text/html' },
  { path: '/club-commander/vs-poker-timer-pro.md', type: 'text/markdown' },
  { path: '/club-commander/vs-easy-poker', type: 'text/html' },
  { path: '/club-commander/vs-easy-poker.md', type: 'text/markdown' },
  { path: '/club-commander/home-game-cash-settlement-and-ledger-software', type: 'text/html' },
  { path: '/club-commander/home-game-cash-settlement-and-ledger-software.md', type: 'text/markdown' },
  { path: '/club-commander/weekly-home-poker-league-points-and-standings', type: 'text/html' },
  { path: '/club-commander/weekly-home-poker-league-points-and-standings.md', type: 'text/markdown' },
  { path: '/club-commander/home-game-poker-rules-and-variants', type: 'text/html' },
  { path: '/club-commander/home-game-poker-rules-and-variants.md', type: 'text/markdown' },
  { path: '/club-commander/2027-home-game-benchmark', type: 'text/html' },
  { path: '/club-commander/2027-home-game-benchmark.md', type: 'text/markdown' },
  { path: '/club-commander/vs-chips-of-fury', type: 'text/html' },
  { path: '/club-commander/vs-chips-of-fury.md', type: 'text/markdown' },
  { path: '/club-commander/vs-poker-ledger', type: 'text/html' },
  { path: '/club-commander/vs-poker-ledger.md', type: 'text/markdown' },
  { path: '/club-commander/nonprofit-and-community-poker-fundraisers', type: 'text/html' },
  { path: '/club-commander/nonprofit-and-community-poker-fundraisers.md', type: 'text/markdown' },
  { path: '/club-commander/home-game-bounty-and-reentry-tournaments', type: 'text/html' },
  { path: '/club-commander/home-game-bounty-and-reentry-tournaments.md', type: 'text/markdown' },
  { path: '/es/juegos-poker-caseros.md', type: 'text/markdown' },
  { path: '/pt/jogos-poker-caseiros.md', type: 'text/markdown' },
  { path: '/api/ai/home-games?dataset=2027', type: 'application/json' },
  { path: '/api/ai/home-games?dataset=2027&format=csv', type: 'text/csv' },
  { path: '/api/feeds/home-games.xml', type: 'application/rss+xml' },
  { path: '/api/feeds/home-games.json', type: 'application/feed+json' },
  { path: '/es/juegos-poker-caseros', type: 'text/html' },
  { path: '/pt/jogos-poker-caseiros', type: 'text/html' },
  { path: '/api/ai/home-games', type: 'application/json' },
];

async function main() {
  // 1. Zero-redirect sitemap canary
  execFileSync(process.execPath, [path.join(__dirname, 'verify-sitemap-zero-redirects.mjs')], {
    stdio: 'inherit',
    env: { ...process.env, SITE_URL: BASE_URL },
  });

  // 2. Phase 59 HTML & Markdown routes
  for (const probe of PHASE59_PROBES) {
    const url = `${BASE_URL}${probe.path}`;
    const res = await fetch(url, { redirect: 'manual' });
    const ct = res.headers.get('content-type') || '';
    if (res.status !== 200 || !ct.includes(probe.type)) {
      console.error(`[full-live-audit] FAIL ${url}: status=${res.status} content-type=${ct}`);
      process.exit(1);
    }
  }
  console.log(`[full-live-audit] Club Commander Growth & Open Data Routes: ${PHASE59_PROBES.length}/${PHASE59_PROBES.length} HTTP 200`);

  // 2b. Verify every Club Commander city market's outbound daily-tournaments link returns HTTP 200
  const cityLinks = [...new Set(COMMANDER_CITY_MARKETS.map((m) => getCityTournamentsHref(m)))];
  for (const href of cityLinks) {
    const r = await fetch(`${BASE_URL}${href}`, { redirect: 'manual' });
    if (r.status !== 200) {
      console.error(`[full-live-audit] FAIL city outbound link ${href}: status=${r.status}`);
      process.exit(1);
    }
  }
  console.log(`[full-live-audit] Club Commander City Outbound Tournament Links: ${cityLinks.length}/${cityLinks.length} HTTP 200`);

  // 3. /api/ai/facts verification
  const factsRes = await fetch(`${BASE_URL}/api/ai/facts`);
  if (!factsRes.ok) {
    console.error(`[full-live-audit] FAIL /api/ai/facts: status=${factsRes.status}`);
    process.exit(1);
  }
  const facts = await factsRes.json();
  const cityCount = facts?.clubCommander?.cityMarkets?.length || 0;
  const intlCount = facts?.clubCommander?.internationalCityMarkets?.length || 0;
  if (cityCount < 25 || intlCount < 8 || !facts?.clubCommander?.demoUrl || !facts?.clubCommander?.badgesUrl) {
    console.error(`[full-live-audit] FAIL /api/ai/facts: cityMarkets=${cityCount}, intl=${intlCount}`);
    process.exit(1);
  }

  // 4. /api/mcp smoke test + tool count parity
  const mcpListRes = await fetch(`${BASE_URL}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  });
  const mcpList = await mcpListRes.json();
  const actualMcpCount = mcpList?.result?.tools?.length || 0;
  if (facts.mcpToolsCount !== actualMcpCount) {
    console.error(`[full-live-audit] FAIL MCP count drift: facts=${facts.mcpToolsCount} vs live=${actualMcpCount}`);
    process.exit(1);
  }
  console.log(`[full-live-audit] /api/ai/facts: OK (cityMarkets=${cityCount}, intl=${intlCount}, mcpToolsCount=${facts.mcpToolsCount})`);
  const mcpRes = await fetch(`${BASE_URL}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'get_club_commander_info', arguments: { tables: 14 } },
    }),
  });
  if (!mcpRes.ok) {
    console.error(`[full-live-audit] FAIL /api/mcp: status=${mcpRes.status}`);
    process.exit(1);
  }
  const mcpJson = await mcpRes.json();
  if (mcpJson?.error || !mcpJson?.result) {
    console.error('[full-live-audit] FAIL /api/mcp tools/call:', JSON.stringify(mcpJson));
    process.exit(1);
  }
  console.log('[full-live-audit] /api/mcp get_club_commander_info: OK');
  const hgMcpRes = await fetch(`${BASE_URL}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'get_home_game_host_kit', arguments: { state: 'TX' } },
    }),
  });
  const hgMcpJson = await hgMcpRes.json();
  if (!hgMcpRes.ok || hgMcpJson?.error || !hgMcpJson?.result) {
    console.error('[full-live-audit] FAIL /api/mcp get_home_game_host_kit:', JSON.stringify(hgMcpJson));
    process.exit(1);
  }
  console.log('[full-live-audit] /api/mcp get_home_game_host_kit: OK');
  const planMcpRes = await fetch(`${BASE_URL}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'plan_home_game_tournament', arguments: { players: 18, buyin: 50, rebuys: 2, level_mins: 15 } },
    }),
  });
  const planMcpJson = await planMcpRes.json();
  const planPayload = planMcpJson?.result?.content?.[0]?.text ? JSON.parse(planMcpJson.result.content[0].text) : null;
  if (!planMcpRes.ok || planMcpJson?.error || planPayload?.prizePoolUsd !== 1000) {
    console.error('[full-live-audit] FAIL /api/mcp plan_home_game_tournament:', JSON.stringify(planMcpJson));
    process.exit(1);
  }
  console.log('[full-live-audit] /api/mcp plan_home_game_tournament: OK (prizePoolUsd=1000)');
  const settleMcpRes = await fetch(`${BASE_URL}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'settle_home_game_cash_ledger',
        arguments: {
          currency: 'USD',
          players: [
            { name: 'Alice', buyIn: 100, cashOut: 250 },
            { name: 'Bob', buyIn: 100, cashOut: 25 },
            { name: 'Cara', buyIn: 100, cashOut: 25 },
          ],
        },
      },
    }),
  });
  const settleMcpJson = await settleMcpRes.json();
  const settlePayload = settleMcpJson?.result?.content?.[0]?.text ? JSON.parse(settleMcpJson.result.content[0].text) : null;
  if (!settleMcpRes.ok || settleMcpJson?.error || !settlePayload?.balanced || settlePayload?.transferCount !== 2) {
    console.error('[full-live-audit] FAIL /api/mcp settle_home_game_cash_ledger:', JSON.stringify(settleMcpJson));
    process.exit(1);
  }
  console.log('[full-live-audit] /api/mcp settle_home_game_cash_ledger: OK (balanced=true, transfers=2)');
  const inviteMcpRes = await fetch(`${BASE_URL}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'generate_home_game_invite_kit',
        arguments: { gameName: 'Friday Felt', cityState: 'Austin, TX', maxSeats: 9, buyIn: 50 },
      },
    }),
  });
  const inviteMcpJson = await inviteMcpRes.json();
  const invitePayload = inviteMcpJson?.result?.content?.[0]?.text ? JSON.parse(inviteMcpJson.result.content[0].text) : null;
  if (!inviteMcpRes.ok || inviteMcpJson?.error || !invitePayload?.smsWhatsappText?.includes('Friday Felt')) {
    console.error('[full-live-audit] FAIL /api/mcp generate_home_game_invite_kit:', JSON.stringify(inviteMcpJson));
    process.exit(1);
  }
  console.log('[full-live-audit] /api/mcp generate_home_game_invite_kit: OK');
  const seatsMcpRes = await fetch(`${BASE_URL}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'draw_home_game_seats',
        arguments: { players: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'], maxPerTable: 6, seed: 42 },
      },
    }),
  });
  const seatsMcpJson = await seatsMcpRes.json();
  const seatsPayload = seatsMcpJson?.result?.content?.[0]?.text ? JSON.parse(seatsMcpJson.result.content[0].text) : null;
  if (!seatsMcpRes.ok || seatsMcpJson?.error || seatsPayload?.tableCount !== 2 || seatsPayload?.playerCount !== 10) {
    console.error('[full-live-audit] FAIL /api/mcp draw_home_game_seats:', JSON.stringify(seatsMcpJson));
    process.exit(1);
  }
  console.log('[full-live-audit] /api/mcp draw_home_game_seats: OK (10 players -> 2 balanced tables)');
  const bountyMcpRes = await fetch(`${BASE_URL}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: {
        name: 'calculate_home_game_bounty_payouts',
        arguments: { entries: 10, buyIn: 50, bountyPerEntry: 10, currency: 'USD', knockouts: [{ player: 'Alex', kos: 3 }] },
      },
    }),
  });
  const bountyMcpJson = await bountyMcpRes.json();
  const bountyPayload = bountyMcpJson?.result?.content?.[0]?.text ? JSON.parse(bountyMcpJson.result.content[0].text) : null;
  if (!bountyMcpRes.ok || bountyMcpJson?.error || bountyPayload?.mainPool !== 400 || bountyPayload?.bountyPool !== 100) {
    console.error('[full-live-audit] FAIL /api/mcp calculate_home_game_bounty_payouts:', JSON.stringify(bountyMcpJson));
    process.exit(1);
  }
  console.log('[full-live-audit] /api/mcp calculate_home_game_bounty_payouts: OK (main=400, bounty=100)');
  const rssRes = await fetch(`${BASE_URL}/api/feeds/home-games.xml`);
  const rssBody = await rssRes.text();
  const rssItems = (rssBody.match(/<item>/g) || []).length;
  if (!rssRes.ok || !rssBody.includes('<rss version="2.0"') || rssItems < 30) {
    console.error(`[full-live-audit] FAIL /api/feeds/home-games.xml: status=${rssRes.status} items=${rssItems}`);
    process.exit(1);
  }
  const jfeedRes = await fetch(`${BASE_URL}/api/feeds/home-games.json`);
  const jfeedJson = await jfeedRes.json();
  if (!jfeedRes.ok || jfeedJson?.version !== 'https://jsonfeed.org/version/1.1' || (jfeedJson?.items?.length || 0) !== rssItems) {
    console.error(`[full-live-audit] FAIL /api/feeds/home-games.json: status=${jfeedRes.status} items=${jfeedJson?.items?.length}`);
    process.exit(1);
  }
  const esHtml = await (await fetch(`${BASE_URL}/es/juegos-poker-caseros`)).text();
  const ptHtml = await (await fetch(`${BASE_URL}/pt/jogos-poker-caseiros`)).text();
  if (!/hreflang="pt"/i.test(esHtml) || !/hreflang="es"/i.test(ptHtml)) {
    console.error('[full-live-audit] FAIL ES/PT hreflang reciprocity check');
    process.exit(1);
  }
  const aiHgRes = await fetch(`${BASE_URL}/api/ai/home-games`);
  const aiHgJson = await aiHgRes.json();
  if (!aiHgRes.ok || !aiHgJson?.success || !aiHgJson?.rss_feed_url || !aiHgJson?.json_feed_url) {
    console.error(`[full-live-audit] FAIL /api/ai/home-games: status=${aiHgRes.status}`);
    process.exit(1);
  }
  const mcpRegRes = await fetch(`${BASE_URL}/.well-known/mcp-registry.json`);
  const mcpRegJson = await mcpRegRes.json();
  if (!mcpRegRes.ok || !mcpRegJson?.home_games_rss_url) {
    console.error(`[full-live-audit] FAIL /.well-known/mcp-registry.json: status=${mcpRegRes.status}`);
    process.exit(1);
  }
  console.log(`[full-live-audit] Home Games RSS & JSON Feed (${rssItems} items), ES/PT hreflang, /api/ai/home-games & mcp-registry.json: OK`);
  console.log('[full-live-audit] ALL CHECKS PASSED (100%)');
}

main().catch((err) => {
  console.error('[full-live-audit] ERROR:', err);
  process.exit(1);
});
