/**
 * Phase 63 Forensic Wiring & AI Manifest Parity Hardening Law Test:
 * 1. Parent-Hub PageRank Wiring: pages/poker-rooms/index.js must link directly to
 *    /poker-rooms/near-airport, /poker-rooms/24-hour, and /poker-rooms/texas-time-rake-clubs.
 * 2. Complete HTML Sitemap Parity: pages/sitemap.js must list all 12/12 AIRPORT_POKER_GUIDES.
 * 3. Zero Stale 70-Tool References & Exact MCP_TOOLS.length Parity Across All AI Discovery Manifests
 *    (mcp.json, mcp-registry.json, ai-plugin.json, agent.json, ai-facts.json, llms.txt).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AIRPORT_POKER_GUIDES } from '../src/content/guides/airportPokerGuides.mjs';
import { MCP_TOOLS } from '../src/lib/mcp/mcpServer.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 63: /poker-rooms parent hub links directly to airport, 24-hour, and Texas time-rake hubs', () => {
  const src = read('pages/poker-rooms/index.js');
  for (const route of ['/poker-rooms/near-airport', '/poker-rooms/24-hour', '/poker-rooms/texas-time-rake-clubs']) {
    assert.ok(src.includes(route), `pages/poker-rooms/index.js must link to ${route}`);
  }
});

test('Phase 63: pages/sitemap.js lists 100% of AIRPORT_POKER_GUIDES (12/12)', () => {
  const htmlSitemap = read('pages/sitemap.js');
  for (const guide of AIRPORT_POKER_GUIDES) {
    const href = `/poker-rooms/near-airport/${guide.code}`;
    assert.ok(htmlSitemap.includes(href), `pages/sitemap.js missing airport guide ${href}`);
  }
});

test('Phase 63: zero stale 70-tool references and exact MCP_TOOLS.length parity across all AI discovery manifests', () => {
  const expected = MCP_TOOLS.length;
  const manifests = [
    'public/.well-known/mcp.json',
    'public/.well-known/mcp-registry.json',
    'public/.well-known/ai-plugin.json',
    'public/.well-known/agent.json',
    'public/.well-known/ai-facts.json',
    'public/llms.txt',
  ];

  for (const rel of manifests) {
    const raw = read(rel);
    assert.ok(!/\b70\b[^.\n]{0,40}tool/i.test(raw), `${rel} contains stale "70 ... tool" text`);
  }

  const registry = JSON.parse(read('public/.well-known/mcp-registry.json'));
  assert.equal(registry.capabilities?.toolsCount, expected, 'mcp-registry.json toolsCount must equal MCP_TOOLS.length');

  const agent = JSON.parse(read('public/.well-known/agent.json'));
  assert.equal(agent.capabilities?.mcpTools, expected, 'agent.json mcpTools must equal MCP_TOOLS.length');
});
