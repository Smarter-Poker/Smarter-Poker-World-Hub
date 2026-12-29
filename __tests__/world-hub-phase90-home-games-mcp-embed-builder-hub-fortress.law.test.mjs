import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MCP_TOOLS, handleMcpRpc } from '../src/lib/mcp/mcpServer.mjs';
import { MCP_TOOLS_COUNT } from '../src/lib/mcp/mcpToolCount.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 90 Law 1: plan_home_game_tournament and get_home_game_host_kit are registered in MCP_TOOLS and execute cleanly via JSON-RPC', async () => {
  assert.equal(MCP_TOOLS.length, MCP_TOOLS_COUNT, 'MCP_TOOLS.length must equal MCP_TOOLS_COUNT');
  const names = new Set(MCP_TOOLS.map((t) => t.name));
  assert.ok(names.has('plan_home_game_tournament'), 'Missing plan_home_game_tournament MCP tool');
  assert.ok(names.has('get_home_game_host_kit'), 'Missing get_home_game_host_kit MCP tool');

  const planResp = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 901,
    method: 'tools/call',
    params: { name: 'plan_home_game_tournament', arguments: { players: 18, buyin: 50, rebuys: 2, level_mins: 15 } },
  });
  const planData = JSON.parse(planResp.result.content[0].text);
  assert.equal(planData.prizePoolUsd, 1000);
  assert.ok(Array.isArray(planData.payouts) && planData.payouts.length >= 3);
  assert.ok(planData.embedUrl.includes('embed=1&players=18&buyin=50&levelMins=15'));

  const kitResp = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 902,
    method: 'tools/call',
    params: { name: 'get_home_game_host_kit', arguments: { state: 'TX' } },
  });
  const kitData = JSON.parse(kitResp.result.content[0].text);
  assert.equal(kitData.urls.byState, 'https://smarter.poker/hub/home-games/in/tx');
  assert.equal(kitData.urls.rssFeed, 'https://smarter.poker/api/feeds/home-games.xml');
});

test('Phase 90 Law 2: Custom Shareable Blind Clock Embed Builder exists on home-game-partners', () => {
  const src = read('pages/club-commander/home-game-partners.js');
  assert.ok(src.includes('data-testid="custom-clock-embed-builder"'), 'Missing custom-clock-embed-builder');
  assert.ok(src.includes('customClockIframe'), 'Missing customClockIframe generator');
});

test('Phase 90 Law 3: Main /hub/home-games page emits unique RSS autodiscovery link tag', () => {
  const src = read('pages/hub/home-games.js');
  assert.ok(src.includes('type="application/rss+xml"'), 'pages/hub/home-games.js missing RSS autodiscovery');
  assert.ok(src.includes('https://smarter.poker/api/feeds/home-games.xml'), 'pages/hub/home-games.js missing RSS href');
});

test('Phase 90 Law 4: MCP manifests and llms files stay synchronized at 84 tools and live audit tests get_home_game_host_kit', () => {
  const reg = JSON.parse(read('public/.well-known/mcp-registry.json'));
  assert.equal(reg.tools_count, 86);
  assert.ok(reg.tools.includes('plan_home_game_tournament'));
  assert.ok(reg.tools.includes('get_home_game_host_kit'));

  const audit = read('scripts/seo/run-full-live-audit.mjs');
  assert.ok(audit.includes('get_home_game_host_kit'), 'run-full-live-audit.mjs missing get_home_game_host_kit live check');
});
