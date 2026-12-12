import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 22: all 9 commercial /compare/best-*.md mirrors are wired in compare-markdown.js', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/api/compare-markdown.js'), 'utf8');
  const slugs = [
    'best-free-poker-courses',
    'best-free-poker-odds-calculators',
    'best-free-poker-icm-calculators',
    'best-live-poker-room-finders',
    'best-free-gto-wizard-alternatives',
    'best-free-online-poker-clubs-with-friends',
    'best-free-pko-bounty-calculators',
    'best-free-plo-trainers-and-calculators',
    'best-free-poker-preflop-charts-and-range-trainers',
  ];
  for (const s of slugs) {
    assert.ok(src.includes(`'${s}'`), `compare-markdown.js must handle ${s}`);
  }
});

test('Phase 22: daily-tournaments, state, city, and 2027 series .md mirrors and vanity 308s are wired in next.config.js', () => {
  const cfg = fs.readFileSync(path.join(ROOT, 'next.config.js'), 'utf8');
  for (const route of [
    '/daily-tournaments.md',
    '/daily-tournaments/:state.md',
    '/daily-tournaments/:state/:city.md',
    '/poker-series/2027.md',
    '/poker-series/2027/:seriesSlug.md',
    '/2027-poker-series',
    '/wsop-2027',
    '/wpt-2027',
    '/rungood-2027',
    '/mspt-2027',
    '/tournaments',
  ]) {
    assert.ok(cfg.includes(`'${route}'`), `next.config.js must wire ${route}`);
  }
});

test('Phase 22: MCP server exposes search_us_daily_tournaments, get_us_poker_series_calendar, and list_us_poker_tours synced with manifests and llms.txt', async () => {
  const { MCP_TOOLS } = await import('../src/lib/mcp/mcpServer.mjs');
  const names = new Set(MCP_TOOLS.map((t) => t.name));
  for (const name of ['search_us_daily_tournaments', 'get_us_poker_series_calendar', 'list_us_poker_tours']) {
    assert.ok(names.has(name), `MCP_TOOLS must include ${name}`);
  }
  const mcpJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/.well-known/mcp.json'), 'utf8'));
  assert.equal(mcpJson.tools_count, MCP_TOOLS.length);
  const llms = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
  assert.ok(llms.includes('/api/ai/series/us-calendar'), 'llms.txt must cite /api/ai/series/us-calendar');
});

test('Phase 22: live .ics feeds, embeddable daily-tournaments widget, city SSR hubs, and sitemap-tournaments city coverage exist', () => {
  for (const rel of [
    'pages/api/calendar/daily-tournaments.ics.js',
    'pages/api/calendar/series-2027.ics.js',
    'pages/embed/daily-tournaments.js',
    'pages/daily-tournaments/[state]/[city].js',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `${rel} must exist`);
  }
  const sm = fs.readFileSync(path.join(ROOT, 'pages/sitemap-tournaments.xml.js'), 'utf8');
  assert.ok(sm.includes('/daily-tournaments/nevada/las-vegas'), 'sitemap-tournaments must publish Las Vegas city hub');
  assert.ok(sm.includes('lastmod'), 'sitemap-tournaments must emit live lastmod');
});
