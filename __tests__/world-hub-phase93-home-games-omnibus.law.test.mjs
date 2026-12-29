/**
 * Phase 93 Omnibus Regression Fortress:
 *  - Fair Fisher-Yates Seat Draw & Multi-Table Balancer + CSV Cash Ledger Exporter
 *  - 2027 Home Game Benchmark Open Dataset API (/api/datasets/home-games-2027.json & ?format=csv)
 *  - 81st Zero-Auth MCP Tool (draw_home_game_seats) & exact manifest parity
 *  - 4 New High-Intent Club Commander Home Games Pages (34/34 1:1 parity)
 *  - FR (/fr/parties-poker-maison) & DE (/de/poker-heimspiele) hubs + 5-language hrefLang reciprocity
 *  - Director Audio/Voice Alerts, localStorage Refresh Guard, Seat Draw UI, CSV Export,
 *    Kit Printable Table Tent, Host Night Planner, City Speakable, and Benchmark Dataset JSON-LD
 *  - Zero-Drift Catalog-to-EdgeWarm / Canary / Audit / Feed Sync Law
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  drawHomeGameSeats,
  formatCashLedgerCsv,
  settleHomeGameCashLedger,
  HOME_GAMES_FEED_ITEMS,
  HOME_GAMES_BENCHMARK_2027_DATASET,
  formatBenchmark2027Csv,
} from '../src/lib/home-games/homeGameSolvers.mjs';
import { MCP_TOOLS_COUNT } from '../src/lib/mcp/mcpToolCount.mjs';
import { MCP_TOOLS, handleMcpRpc } from '../src/lib/mcp/mcpServer.mjs';
import { COMMANDER_PAGES } from '../src/content/commander/seoCatalog.mjs';
import { COMMANDER_HUB_CARDS } from '../src/content/commander/hubMeta.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 93: drawHomeGameSeats balances players across tables within +-1 and is deterministic with seed', () => {
  const players = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11'];
  const a = drawHomeGameSeats({ players, maxPerTable: 6, seed: 123 });
  const b = drawHomeGameSeats({ players, maxPerTable: 6, seed: 123 });
  assert.deepEqual(a.tables, b.tables);
  assert.equal(a.playerCount, 11);
  assert.equal(a.tableCount, 2);
  assert.equal(a.tables[0].seats.length, 6);
  assert.equal(a.tables[1].seats.length, 5);
  assert.ok(a.summaryText.includes('Table 1:'));
  assert.ok(a.summaryText.includes('Table 2:'));
});

test('Phase 93: formatCashLedgerCsv and formatBenchmark2027Csv produce valid RFC 4180 CSV', () => {
  const settled = settleHomeGameCashLedger({
    currency: 'EUR',
    players: [
      { name: 'Alice', buyIn: 100, cashOut: 160 },
      { name: 'Bob', buyIn: 100, cashOut: 40 },
    ],
  });
  const csv = formatCashLedgerCsv(settled);
  assert.ok(csv.includes('"Player","Alice"'));
  assert.ok(csv.includes('"Transfer","Bob","Alice"'));
  assert.ok(csv.includes('"EUR"'));

  const benchCsv = formatBenchmark2027Csv();
  assert.equal(HOME_GAMES_BENCHMARK_2027_DATASET.metrics.length >= 6, true);
  assert.ok(benchCsv.includes('"Category","Metric","Value","Unit","Source"'));
  assert.ok(benchCsv.includes('2027-home-game-benchmark'));
});

test('Phase 93: 81 MCP tools parity including draw_home_game_seats RPC and updated host kit', async () => {
  assert.equal(MCP_TOOLS_COUNT, 81);
  assert.equal(MCP_TOOLS.length, 81);
  assert.ok(MCP_TOOLS.some((t) => t.name === 'draw_home_game_seats'));

  const rpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 9301,
    method: 'tools/call',
    params: {
      name: 'draw_home_game_seats',
      arguments: { players: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'], maxPerTable: 6, seed: 7 },
    },
  });
  const payload = JSON.parse(rpc.result.content[0].text);
  assert.equal(payload.tableCount, 2);
  assert.equal(payload.playerCount, 10);

  const kitRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 9302,
    method: 'tools/call',
    params: { name: 'get_home_game_host_kit', arguments: {} },
  });
  const kit = JSON.parse(kitRpc.result.content[0].text);
  assert.ok(kit.urls.benchmark2027DatasetApi.endsWith('/api/datasets/home-games-2027.json'));
  assert.ok(kit.international.fr.endsWith('/fr/parties-poker-maison'));
  assert.ok(kit.international.de.endsWith('/de/poker-heimspiele'));
});

test('Phase 93: 34/34 Club Commander catalog parity + 30-item RSS/JSON feed + zero-drift audit sync', () => {
  const phase93Slugs = [
    'vs-chips-of-fury',
    'vs-poker-ledger',
    'nonprofit-and-community-poker-fundraisers',
    'home-game-bounty-and-reentry-tournaments',
  ];
  assert.equal(COMMANDER_PAGES.length, 34);
  assert.equal(COMMANDER_HUB_CARDS.length, 34);
  const pageSlugs = new Set(COMMANDER_PAGES.map((p) => p.slug));
  const hubSlugs = new Set(COMMANDER_HUB_CARDS.map((c) => c.slug));
  const edgeWarm = read('scripts/seo/warm-edge-cache.mjs');
  const canary = read('scripts/seo/audit-live-schema-and-ttfb.mjs');
  const fullAudit = read('scripts/seo/run-full-live-audit.mjs');
  const rssFile = read('pages/api/feeds/home-games.xml.js');

  for (const s of phase93Slugs) {
    assert.ok(pageSlugs.has(s), `seoCatalog missing ${s}`);
    assert.ok(hubSlugs.has(s), `hubMeta missing ${s}`);
    assert.ok(edgeWarm.includes(`/club-commander/${s}`), `warm-edge-cache missing ${s}`);
    assert.ok(canary.includes(`/club-commander/${s}`), `canary missing ${s}`);
    assert.ok(fullAudit.includes(`/club-commander/${s}`), `run-full-live-audit missing ${s}`);
    assert.ok(rssFile.includes(`/club-commander/${s}`), `home-games.xml.js missing ${s}`);
  }
  assert.equal(HOME_GAMES_FEED_ITEMS.length, 30);
});

test('Phase 93: FR/DE 5-language hrefLang reciprocity, Dataset API, and UI/GEO upgrades', () => {
  const es = read('pages/es/juegos-poker-caseros.js');
  const pt = read('pages/pt/jogos-poker-caseiros.js');
  const fr = read('pages/fr/parties-poker-maison.js');
  const de = read('pages/de/poker-heimspiele.js');
  for (const [label, src] of [['es', es], ['pt', pt], ['fr', fr], ['de', de]]) {
    for (const lang of ['es', 'pt', 'fr', 'de', 'en', 'x-default']) {
      assert.ok(src.includes(`hrefLang="${lang}"`), `${label} page missing hrefLang="${lang}"`);
    }
    assert.ok(src.includes('type="application/feed+json"'), `${label} page missing JSON Feed 1.1 link`);
  }

  const director = read('pages/tools/home-game-director.js');
  assert.ok(director.includes('data-testid="clock-sound-toggle"'));
  assert.ok(director.includes('data-testid="reset-saved-game-btn"'));
  assert.ok(director.includes('data-testid="download-cash-ledger-csv-btn"'));
  assert.ok(director.includes('data-testid="home-game-seat-draw-balancer"'));
  assert.ok(director.includes('sp_home_game_director_v1'));
  assert.equal(director.includes('style={{'), false, 'R3 director page must have 0 inline styles');

  const kit = read('pages/tools/home-game-kit.js');
  assert.ok(kit.includes('data-testid="print-chip-values-table-tent"'));
  assert.ok(kit.includes('type="application/feed+json"'));
  assert.equal(kit.includes('style={{'), false, 'R3 kit page must have 0 inline styles');

  const hostGuide = read('pages/hub/home-games/host-guide.js');
  assert.ok(hostGuide.includes('data-testid="host-night-planner"'));
  assert.ok(hostGuide.includes('type="application/feed+json"'));

  const cityPage = read('pages/hub/home-games/in/[state]/[city].js');
  assert.ok(cityPage.includes('SpeakableSpecification'));
  assert.ok(cityPage.includes('type="application/feed+json"'));

  const slugPage = read('pages/club-commander/[slug].js');
  assert.ok(slugPage.includes("page.slug === '2027-home-game-benchmark'"));
  assert.ok(slugPage.includes('/api/datasets/home-games-2027.json'));

  const datasetApi = read('pages/api/datasets/home-games-2027.json.js');
  assert.ok(datasetApi.includes('applyRateLimit'));
  assert.equal(datasetApi.includes('Access-Control-Allow-Origin'), false);
});
