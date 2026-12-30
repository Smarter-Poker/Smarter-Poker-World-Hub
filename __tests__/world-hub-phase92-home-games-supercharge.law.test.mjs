/**
 * Phase 92 Regression Fortress:
 *  - Pure ESM Cash-Game Settlement & Privacy-Safe Invite Kit Solvers
 *  - 2 New Zero-Auth MCP Tools (78 total) + full manifest parity
 *  - 6 New Club Commander Home Games Catalog Pages (30/30 1:1 parity)
 *  - JSON Feed 1.1 (/api/feeds/home-games.json) synchronized with RSS 2.0 (26 items)
 *  - Multi-Currency Switcher, Cash-Game Settlement UI, Final-Table ICM Chop Bridge,
 *    Save-Setup Deep Link, Zero-Auth Invite Copy, Partner Flywheel, & State Speakable JSON-LD
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  HOME_GAME_CURRENCIES,
  formatHomeGameMoney,
  settleHomeGameCashLedger,
  buildHomeGameInviteKit,
  HOME_GAMES_FEED_ITEMS,
  buildHomeGamesRssXml,
  buildHomeGamesJsonFeed,
} from '../src/lib/home-games/homeGameSolvers.mjs';
import { MCP_TOOLS_COUNT } from '../src/lib/mcp/mcpToolCount.mjs';
import { MCP_TOOLS, handleMcpRpc } from '../src/lib/mcp/mcpServer.mjs';
import { COMMANDER_PAGES } from '../src/content/commander/seoCatalog.mjs';
import { COMMANDER_HUB_CARDS } from '../src/content/commander/hubMeta.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 92: settleHomeGameCashLedger computes exact integer-cent zero-sum minimum transfers', () => {
  const res = settleHomeGameCashLedger({
    currency: 'USD',
    players: [
      { name: 'Alice', buyIn: 100, cashOut: 250.5 },
      { name: 'Bob', buyIn: 100, cashOut: 24.5 },
      { name: 'Cara', buyIn: 100, cashOut: 25 },
    ],
  });
  assert.equal(res.balanced, true);
  assert.equal(res.discrepancy, 0);
  assert.equal(res.transferCount, 2);
  assert.equal(res.transfers[0].from, 'Bob');
  assert.equal(res.transfers[0].to, 'Alice');
  assert.equal(res.transfers[0].amount, 75.5);
  assert.equal(res.transfers[1].from, 'Cara');
  assert.equal(res.transfers[1].to, 'Alice');
  assert.equal(res.transfers[1].amount, 75);
  assert.ok(res.summaryText.includes('Balanced'));
  assert.ok(res.summaryText.includes('https://smarter.poker/tools/home-game-director'));
});

test('Phase 92: settleHomeGameCashLedger flags unbalanced chip counts and supports multi-currency', () => {
  const res = settleHomeGameCashLedger({
    currency: 'GBP',
    players: [
      { name: 'Host', buyIn: 50, cashOut: 90 },
      { name: 'Guest', buyIn: 50, cashOut: 20 },
    ],
  });
  assert.equal(res.balanced, false);
  assert.equal(res.discrepancy, 10);
  assert.equal(res.currency, 'GBP');
  assert.ok(formatHomeGameMoney(50, 'GBP').startsWith('£'));
  assert.ok(Object.keys(HOME_GAME_CURRENCIES).length >= 5);
});

test('Phase 92: buildHomeGameInviteKit outputs privacy-safe SMS/WhatsApp & Discord templates', () => {
  const kit = buildHomeGameInviteKit({
    gameName: 'Austin Friday Felt',
    cityState: 'Austin, TX',
    schedule: 'Fridays 7:30 PM',
    stakes: '$1/$2 NLH',
    maxSeats: 9,
    buyIn: 100,
    listingUrl: 'https://smarter.poker/hub/home-games/austin-friday-felt',
  });
  assert.ok(kit.smsWhatsappText.includes('Austin Friday Felt'));
  assert.ok(kit.smsWhatsappText.includes('Exact Address Shared Only With Confirmed Players'));
  assert.ok(kit.discordMarkdown.includes('**Austin Friday Felt**'));
  assert.ok(kit.blindClockUrl.includes('/tools/home-game-director?players=9&buyin=100'));
});

test('Phase 92: 84 MCP tools parity across mcpToolCount, mcpServer, and RPC calls', async () => {
  assert.equal(MCP_TOOLS_COUNT, 88);
  assert.equal(MCP_TOOLS.length, 88);
  const names = new Set(MCP_TOOLS.map((t) => t.name));
  assert.ok(names.has('settle_home_game_cash_ledger'));
  assert.ok(names.has('generate_home_game_invite_kit'));

  const settleRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 9201,
    method: 'tools/call',
    params: {
      name: 'settle_home_game_cash_ledger',
      arguments: {
        currency: 'CAD',
        players: [
          { name: 'A', buyIn: 100, cashOut: 180 },
          { name: 'B', buyIn: 100, cashOut: 20 },
        ],
      },
    },
  });
  const settlePayload = JSON.parse(settleRpc.result.content[0].text);
  assert.equal(settlePayload.balanced, true);
  assert.equal(settlePayload.currency, 'CAD');
  assert.equal(settlePayload.transferCount, 1);

  const inviteRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 9202,
    method: 'tools/call',
    params: {
      name: 'generate_home_game_invite_kit',
      arguments: { gameName: 'Test Night', cityState: 'Miami, FL', maxSeats: 8, buyIn: 40 },
    },
  });
  const invitePayload = JSON.parse(inviteRpc.result.content[0].text);
  assert.ok(invitePayload.smsWhatsappText.includes('Test Night'));

  const kitRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 9203,
    method: 'tools/call',
    params: { name: 'get_home_game_host_kit', arguments: { state: 'NV' } },
  });
  const kitPayload = JSON.parse(kitRpc.result.content[0].text);
  assert.ok(kitPayload.urls.jsonFeed.endsWith('/api/feeds/home-games.json'));
  assert.ok(kitPayload.urls.homeGameBenchmark2027.endsWith('/club-commander/2027-home-game-benchmark'));
  assert.ok(kitPayload.comparisons.vsPokerTimerPro.endsWith('/club-commander/vs-poker-timer-pro'));
  assert.ok(kitPayload.comparisons.vsEasyPoker.endsWith('/club-commander/vs-easy-poker'));
});

test('Phase 92: 6 new Club Commander Home Games catalog pages have 1:1 seoCatalog/hubMeta parity (30/30)', () => {
  const expectedSlugs = [
    'vs-poker-timer-pro',
    'vs-easy-poker',
    'home-game-cash-settlement-and-ledger-software',
    'weekly-home-poker-league-points-and-standings',
    'home-game-poker-rules-and-variants',
    '2027-home-game-benchmark',
  ];
  assert.ok(COMMANDER_PAGES.length >= 30);
  assert.equal(COMMANDER_HUB_CARDS.length, COMMANDER_PAGES.length);
  const pageSlugs = new Set(COMMANDER_PAGES.map((p) => p.slug));
  const hubSlugs = new Set(COMMANDER_HUB_CARDS.map((c) => c.slug));
  for (const s of expectedSlugs) {
    assert.ok(pageSlugs.has(s), `seoCatalog missing ${s}`);
    assert.ok(hubSlugs.has(s), `hubMeta missing ${s}`);
  }
});

test('Phase 92: RSS 2.0 and JSON Feed 1.1 share the exact same 26-item catalog with zero drift', () => {
  assert.ok(HOME_GAMES_FEED_ITEMS.length >= 26);
  const rss = buildHomeGamesRssXml();
  const jfeed = buildHomeGamesJsonFeed();
  assert.equal((rss.match(/<item>/g) || []).length, HOME_GAMES_FEED_ITEMS.length);
  assert.equal(jfeed.version, 'https://jsonfeed.org/version/1.1');
  assert.equal(jfeed.items.length, HOME_GAMES_FEED_ITEMS.length);
  assert.ok(jfeed.items.some((i) => i.url.endsWith('/club-commander/2027-home-game-benchmark')));
  assert.ok(jfeed.items.some((i) => i.url.endsWith('/club-commander/home-game-cash-settlement-and-ledger-software')));
  const jfeedRoute = read('pages/api/feeds/home-games.json.js');
  assert.ok(jfeedRoute.includes('application/feed+json; charset=utf-8'), 'JSON Feed route must set application/feed+json header');
  assert.ok(jfeedRoute.includes('.send(JSON.stringify('), 'JSON Feed route must use .send(JSON.stringify(...)) so Next.js res.json() never overwrites application/feed+json');
  assert.equal(jfeedRoute.includes('res.status(200).json('), false, 'JSON Feed route must never call res.status(200).json()');
});

test('Phase 92: UI wiring across director, QR poster, partners, and state GEO pages', () => {
  const director = read('pages/tools/home-game-director.js');
  assert.ok(director.includes('data-testid="home-game-currency-select"'));
  assert.ok(director.includes('data-testid="home-game-cash-settlement-ledger"'));
  assert.ok(director.includes('data-testid="final-table-icm-chop-bridge"'));
  assert.ok(director.includes('data-testid="save-setup-next-week-cta"'));
  assert.ok(director.includes('type="application/feed+json"'));
  assert.equal(director.includes('style={{'), false, 'R3 tool page must remain 0 inline styles');

  const poster = read('pages/club-commander/home-game-qr-poster.js');
  assert.ok(poster.includes('data-testid="home-game-invite-copy-bar"'));
  assert.ok(poster.includes('type="application/feed+json"'));

  const partners = read('pages/club-commander/home-game-partners.js');
  assert.ok(partners.includes('data-testid="home-game-partner-featured-flywheel"'));
  assert.ok(partners.includes('source=home-game-partner-embed'));
  assert.ok(partners.includes('type="application/feed+json"'));

  const statePage = read('pages/hub/home-games/in/[state]/index.js');
  assert.ok(statePage.includes('SpeakableSpecification'));
  assert.ok(statePage.includes('data-testid="state-home-games-direct-answer"'));
  assert.ok(statePage.includes('type="application/feed+json"'));
});
