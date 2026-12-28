import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MCP_TOOLS, handleMcpRpc } from '../src/lib/mcp/mcpServer.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 91 Law 1: host-guide.js emits explicit dynamic ogImage', () => {
  const src = read('pages/hub/home-games/host-guide.js');
  assert.ok(src.includes('ogImage='), 'host-guide.js must set an explicit ogImage');
  assert.ok(src.includes('/api/og/tool-card'), 'host-guide.js must use dynamic OG card');
});

test('Phase 91 Law 2: Dynamic state and city Home Games pages emit RSS autodiscovery links (18/18 complete)', () => {
  for (const rel of [
    'pages/hub/home-games/in/[state]/index.js',
    'pages/hub/home-games/in/[state]/[city].js',
  ]) {
    const src = read(rel);
    assert.ok(src.includes('type="application/rss+xml"'), `${rel} missing application/rss+xml`);
    assert.ok(src.includes('https://smarter.poker/api/feeds/home-games.xml'), `${rel} missing home-games.xml href`);
  }
});

test('Phase 91 Law 3: MCP get_home_game_host_kit returns all 7 competitor comparisons and all 3 event-niche guides', async () => {
  const resp = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 911,
    method: 'tools/call',
    params: { name: 'get_home_game_host_kit', arguments: { state: 'NV' } },
  });
  const data = JSON.parse(resp.result.content[0].text);
  assert.equal(Object.keys(data.comparisons).length, 7);
  assert.equal(data.eventGuides.corporateEvents, 'https://smarter.poker/club-commander/corporate-and-office-poker-nights');
  assert.equal(data.eventGuides.collegePoker, 'https://smarter.poker/club-commander/college-and-fraternity-poker-nights');
  assert.equal(data.eventGuides.privateEvents, 'https://smarter.poker/club-commander/bachelor-party-and-private-event-poker');
});

test('Phase 91 Law 4: public/llms.txt lists every single registered MCP tool name (zero drift)', () => {
  const llms = read('public/llms.txt');
  const missing = MCP_TOOLS.map((t) => t.name).filter((name) => !llms.includes(`\`${name}\``));
  assert.deepEqual(missing, [], `public/llms.txt missing MCP tools: ${missing.join(', ')}`);
});

test('Phase 91 Law 5: scripts/seo/run-full-live-audit.mjs verifies live plan_home_game_tournament RPC math', () => {
  const audit = read('scripts/seo/run-full-live-audit.mjs');
  assert.ok(audit.includes('plan_home_game_tournament'), 'run-full-live-audit.mjs missing plan_home_game_tournament check');
  assert.ok(audit.includes('prizePoolUsd !== 1000'), 'run-full-live-audit.mjs must assert exact prizePoolUsd math');
});
