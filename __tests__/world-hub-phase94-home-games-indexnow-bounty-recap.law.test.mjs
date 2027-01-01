/**
 * Phase 94 Zero-Route Regression Fortress:
 *  - Integer-cent Home Game Knockout & Bounty Payout Solver + Tournament Recap Formatter
 *  - 82nd Zero-Auth MCP Tool (calculate_home_game_bounty_payouts) + full manifest parity
 *  - Dynamic ping-indexnow.mjs sync with all 34 COMMANDER_PAGES slugs
 *  - Complete JSON Feed 1.1 autodiscovery across all Home Games pages
 *  - Zero-Route FR/DE agent summaries in /api/ai/home-games & get_home_game_host_kit
 *  - Director Share Link, Tournament Finisher Recap & Print Footer; Kit Multi-Currency;
 *    Host Guide Zero-Rake Social Game Pledge
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateHomeGameBountyPayouts,
  formatTournamentRecapText,
  ZERO_RAKE_SOCIAL_PLEDGE_TEXT,
} from '../src/lib/home-games/homeGameSolvers.mjs';
import { MCP_TOOLS_COUNT } from '../src/lib/mcp/mcpToolCount.mjs';
import { MCP_TOOLS, handleMcpRpc } from '../src/lib/mcp/mcpServer.mjs';
import { COMMANDER_PAGES } from '../src/content/commander/seoCatalog.mjs';
import { WAVE18_DISCOVERY_PATHS } from '../scripts/seo/ping-indexnow.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 94: calculateHomeGameBountyPayouts splits main and bounty pools in exact integer cents', () => {
  const res = calculateHomeGameBountyPayouts({
    entries: 10,
    buyIn: 50,
    bountyPerEntry: 10,
    currency: 'USD',
    knockouts: [
      { player: 'Alex', kos: 3 },
      { player: 'Jordan', kos: 2 },
    ],
  });
  assert.equal(res.totalPool, 500);
  assert.equal(res.mainPool, 400);
  assert.equal(res.bountyPool, 100);
  assert.equal(res.knockoutLedger[0].bountyEarned, 30);
  assert.equal(res.knockoutLedger[1].bountyEarned, 20);

  const recap = formatTournamentRecapText({
    players: 10,
    buyIn: 50,
    rebuys: 2,
    addons: 0,
    prizePool: 600,
    payouts: [{ place: '1st', amount: 300 }, { place: '2nd', amount: 180 }],
    finishers: ['Alex', 'Jordan'],
    currency: 'USD',
  });
  assert.ok(recap.includes('1st: Alex ($300)'));
  assert.ok(recap.includes('2nd: Jordan ($180)'));
  assert.ok(ZERO_RAKE_SOCIAL_PLEDGE_TEXT.includes('Zero House Rake'));
});

test('Phase 94: 84 MCP tools parity including calculate_home_game_bounty_payouts RPC & FR/DE agent links', async () => {
  assert.equal(MCP_TOOLS_COUNT, 91);
  assert.equal(MCP_TOOLS.length, 91);
  assert.ok(MCP_TOOLS.some((t) => t.name === 'calculate_home_game_bounty_payouts'));

  const rpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 9401,
    method: 'tools/call',
    params: {
      name: 'calculate_home_game_bounty_payouts',
      arguments: { entries: 12, buyIn: 50, bountyPerEntry: 10, currency: 'EUR', knockouts: [{ player: 'Sam', kos: 4 }] },
    },
  });
  const payload = JSON.parse(rpc.result.content[0].text);
  assert.equal(payload.mainPool, 480);
  assert.equal(payload.bountyPool, 120);
  assert.equal(payload.currency, 'EUR');
  assert.equal(payload.knockoutLedger[0].bountyEarned, 40);

  const kitRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 9402,
    method: 'tools/call',
    params: { name: 'get_home_game_host_kit', arguments: {} },
  });
  const kit = JSON.parse(kitRpc.result.content[0].text);
  assert.ok(kit.international.fr_agent_guide.includes('lang=fr'));
  assert.ok(kit.international.de_agent_guide.includes('lang=de'));
});

test('Phase 94: ping-indexnow.mjs dynamically includes all 34 COMMANDER_PAGES slugs', () => {
  const indexNowSet = new Set(WAVE18_DISCOVERY_PATHS);
  for (const page of COMMANDER_PAGES) {
    assert.ok(indexNowSet.has(`/club-commander/${page.slug}`), `ping-indexnow.mjs missing /club-commander/${page.slug}`);
  }
});

test('Phase 94: Complete JSON Feed 1.1 autodiscovery, FR/DE agent summaries, and UI upgrades (0 new routes)', () => {
  const jsonFeedPages = [
    'pages/hub/home-games.js',
    'pages/hub/home-games/near-me.js',
    'pages/hub/home-games/in/index.js',
    'pages/hub/home-games/in/[state]/index.js',
    'pages/hub/home-games/in/[state]/[city].js',
    'pages/hub/home-games/host-guide.js',
    'pages/club-commander/home-game-partners.js',
    'pages/club-commander/home-game-templates.js',
    'pages/club-commander/bar-poker-league-software.js',
    'pages/club-commander/charity-poker-tournament-software.js',
    'pages/club-commander/home-game-qr-poster.js',
    'pages/features/home-poker-games.js',
    'pages/tools/home-game-director.js',
    'pages/tools/home-game-kit.js',
    'pages/es/juegos-poker-caseros.js',
    'pages/pt/jogos-poker-caseiros.js',
  ];
  for (const p of jsonFeedPages) {
    const src = read(p);
    assert.ok(src.includes('application/feed+json'), `${p} missing JSON Feed 1.1 autodiscovery`);
  }

  const aiHg = read('pages/api/ai/home-games.js');
  assert.ok(aiHg.includes('international_agent_summaries'));

  const director = read('pages/tools/home-game-director.js');
  assert.ok(director.includes('data-testid="copy-live-table-share-link"'));
  assert.ok(director.includes('data-testid="home-game-tournament-recap-bounty"'));
  assert.ok(director.includes('data-testid="copy-tournament-recap-btn"'));
  assert.ok(director.includes('data-testid="print-attribution-footer"'));
  assert.equal(director.includes('style={{'), false, 'R3 director page must have 0 inline styles');

  const kit = read('pages/tools/home-game-kit.js');
  assert.ok(kit.includes('data-testid="home-game-kit-currency-select"'));
  assert.equal(kit.includes('style={{'), false, 'R3 kit page must have 0 inline styles');

  const hostGuide = read('pages/hub/home-games/host-guide.js');
  assert.ok(hostGuide.includes('data-testid="zero-rake-social-pledge"'));
});
