import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MCP_TOOLS, executeMcpTool } from '../src/lib/mcp/mcpServer.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 56 MCP Fortress: get_club_commander_info tool is registered, synced with .well-known manifests, and computes first-year cost from our own plans', async () => {
  const tool = MCP_TOOLS.find((t) => t.name === 'get_club_commander_info');
  assert.ok(tool, 'get_club_commander_info must be registered in MCP_TOOLS');

  const res = await executeMcpTool('get_club_commander_info', { topic: 'pricing', tables: 20, current_first_year_cost_usd: 5000 });
  const parsed = JSON.parse(res.content[0].text);
  assert.equal(parsed.hubUrl, 'https://smarter.poker/club-commander');
  assert.equal(parsed.blindStructuresUrl, 'https://smarter.poker/club-commander/blind-structures');
  // Another system's cost is the caller's own figure; we stopped inventing one (CF1, 2026-12-23).
  assert.equal(parsed.firstYearCost.tables, 20);
  assert.equal(parsed.firstYearCost.currentSystemFirstYearUsd, 5000);
  assert.deepEqual(parsed.firstYearCost.plans.map((p) => p.firstYearUsd), [540, 2190, 3290]);

  const mcpJson = JSON.parse(read('public/.well-known/mcp.json'));
  const mcpReg = JSON.parse(read('public/.well-known/mcp-registry.json'));
  assert.ok(mcpJson.tools.includes('get_club_commander_info'));
  assert.ok(mcpReg.tools.includes('get_club_commander_info'));
  assert.equal(mcpJson.tools_count, MCP_TOOLS.length);
  assert.equal(mcpReg.tools_count, MCP_TOOLS.length);
});

test('Phase 56 Venue B2B Funnel & Printable Blind Sheets Fortress: VenueOwnerClaimCard links to Room Audit & Club Commander; /club-commander/blind-structures ships print CSS, .md mirror, sitemap & AI facts', () => {
  const claimCard = read('src/components/poker-near-me/VenueOwnerClaimCard.jsx');
  assert.ok(claimCard.includes('href="/club-commander/room-audit"'), 'VenueOwnerClaimCard must link to /club-commander/room-audit');
  assert.ok(claimCard.includes('href="/club-commander"'), 'VenueOwnerClaimCard must link to /club-commander');

  const sheetsSrc = read('pages/club-commander/blind-structures.js');
  assert.match(sheetsSrc, /@media print/);
  assert.match(sheetsSrc, /window\.print\(\)/);
  assert.match(sheetsSrc, /res\.setHeader\('Vary',\s*'Accept'\)/);
  assert.ok(!/[\u2014\u2013]/.test(sheetsSrc), 'blind-structures.js must have zero em/en dashes');

  assert.ok(
    read('next.config.js').includes("'/club-commander/blind-structures.md'") ||
      read('next.config.js').includes("'/club-commander/:slug.md'")
  );
  assert.ok(read('src/lib/seo/sitemapBuilders.mjs').includes("'/club-commander/blind-structures'"));
  assert.ok(read('pages/sitemap.js').includes("'/club-commander/blind-structures'"));
  assert.ok(read('public/llms.txt').includes('/club-commander/blind-structures'));
  assert.ok(read('public/llms-full.txt').includes('/club-commander/blind-structures'));
  assert.ok(read('pages/api/ai/facts.js').includes('https://smarter.poker/club-commander/blind-structures'));
});
