import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveLearnClusterConversionBridge } from '../src/lib/seo/internalLinkMesh.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ALL_CLUSTERS = [
  'leaks',
  'board-textures',
  'positions',
  'stakes',
  'hud-stats',
  'formulas',
  'famous-hands',
  'matchups',
  'player-types',
  'roadmaps',
  'tournament-stages',
  'games',
];

const TEMPLATE_FILES = [
  'pages/learn/leaks/[slug].js',
  'pages/learn/board-textures/[slug].js',
  'pages/learn/positions/[pos].js',
  'pages/learn/stakes/[stake].js',
  'pages/learn/hud-stats/[stat].js',
  'pages/learn/formulas/[slug].js',
  'pages/learn/famous-hands/[slug].js',
  'pages/learn/matchups/[slug].js',
  'pages/learn/player-types/[type].js',
  'pages/learn/roadmaps/[track].js',
  'pages/learn/tournament-stages/[stage].js',
  'pages/games/[variant].js',
];

function routeExistsOnDisk(href) {
  const clean = String(href || '').split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
  const directCandidates = [
    `pages${clean}.js`,
    `pages${clean}.jsx`,
    `pages${clean}/index.js`,
    `pages${clean}/index.jsx`,
  ];
  if (directCandidates.some((rel) => fs.existsSync(path.join(ROOT, rel)))) {
    return true;
  }
  if (/^\/tools\/preflop-ranges\/(utg|mp|hj|co|btn|sb)$/.test(clean)) {
    return fs.existsSync(path.join(ROOT, 'pages/tools/preflop-ranges/[position].js'));
  }
  if (/^\/tools\/odds\/[a-z0-9-]+$/.test(clean)) {
    return fs.existsSync(path.join(ROOT, 'pages/tools/odds/[matchup].js'));
  }
  if (/^\/compare\/[a-z0-9-]+$/.test(clean)) {
    return fs.existsSync(path.join(ROOT, 'pages/compare/[slug].js'));
  }
  return false;
}

test('OTC TIER 10B LAW 1: resolveLearnClusterConversionBridge returns verified on-disk tool and 4-card link mesh for all 12 clusters', () => {
  for (const cluster of ALL_CLUSTERS) {
    const slug = cluster === 'positions' ? 'co' : 'sample-slug';
    const bridge = resolveLearnClusterConversionBridge(cluster, slug, 'Sample Guide');
    assert.equal(bridge.clusterType, cluster);
    assert.ok(bridge.primaryTool?.href?.startsWith('/'), `${cluster} primaryTool href must be relative path`);
    assert.ok(
      routeExistsOnDisk(bridge.primaryTool.href),
      `${cluster} primaryTool href ${bridge.primaryTool.href} must exist on disk`,
    );
    assert.equal(bridge.mesh.length, 4, `${cluster} must return exactly 4 deterministic mesh links`);
    for (const item of bridge.mesh) {
      assert.ok(routeExistsOnDisk(item.href), `${cluster} mesh href ${item.href} must exist on disk`);
      assert.doesNotMatch(item.label, /[\u2013\u2014]/, `${cluster} mesh label must have zero em/en dashes`);
      assert.doesNotMatch(item.description, /[\u2013\u2014]/, `${cluster} mesh description must have zero em/en dashes`);
    }
  }
  const btnBridge = resolveLearnClusterConversionBridge('positions', 'btn', 'Button');
  assert.equal(btnBridge.primaryTool.href, '/tools/preflop-ranges/btn', 'positions cluster must dynamically match seat slug');
});

test('OTC TIER 10B LAW 2: All 11 programmatic /learn/* templates and /games/[variant] mount SmarterLearnBridgeCard', () => {
  for (const rel of TEMPLATE_FILES) {
    const src = read(rel);
    assert.match(src, /import SmarterLearnBridgeCard from/, `${rel} must import SmarterLearnBridgeCard`);
    assert.match(src, /<SmarterLearnBridgeCard/, `${rel} must mount SmarterLearnBridgeCard`);
  }
});

test('OTC TIER 10B LAW 3: SmarterLearnBridgeCard enforces signed-in auth check, sp_saved_spots_v1 persistence, and #SMARTERDESIGN hygiene', () => {
  const src = read('src/components/seo/SmarterLearnBridgeCard.jsx');
  assert.match(src, /export function persistLearnGuideSpot\(/, 'must export persistLearnGuideSpot');
  assert.match(src, /kind:\s*'study-guide'/, 'must tag study-guide spot kind');
  assert.match(src, /sp:saved-spots-updated/, 'must dispatch sp:saved-spots-updated');
  assert.match(src, /\^sb-\.\*-auth-token\$/, 'must check Supabase sb-*-auth-token sessions');
  assert.match(src, /data-testid="learn-bridge-card"/, 'must expose learn-bridge-card testid');
  assert.match(src, /data-testid="learn-bridge-tool-cta"/, 'must expose learn-bridge-tool-cta testid');
  assert.match(src, /data-testid="learn-bridge-save-btn"/, 'must expose learn-bridge-save-btn testid');
  assert.match(src, /data-testid="learn-bridge-mesh"/, 'must expose learn-bridge-mesh testid');
  assert.match(src, /seo_concept_bridge_click/, 'must emit canonical seo_concept_bridge_click telemetry');
  assert.doesNotMatch(src, /lib\/analytics/, 'must never statically import lib/analytics');
  assert.doesNotMatch(src, /[\u2013\u2014]/, 'zero em/en dashes allowed');
  assert.doesNotMatch(src, /&apos;/, 'zero &apos; entities allowed');
  assert.doesNotMatch(src, /#(?:d4af37|f59e0b|eab308|fbbf24|ffd700)/i, 'zero banned gold hexes allowed');
});

// 2026-12-28. The big blind lesson linked /tools/preflop-ranges/bb, a page that does not exist. The
// link is put together from the lesson's own address, so the reader of written links never saw it.
test('every position lesson links a chart that exists', async () => {
  const { RFI } = await import('../src/config/solverRanges.js');
  const { POKER_POSITIONS } = await import('../src/content/learn/positions.js');
  const served = new Set(Object.keys(RFI).map((seat) => `/tools/preflop-ranges/${seat.toLowerCase()}`));
  assert.ok(served.size >= 6 && POKER_POSITIONS.length >= 9, 'the seats and the lessons were read');
  const linked = new Set();
  for (const { slug } of POKER_POSITIONS) {
    const { href } = resolveLearnClusterConversionBridge('positions', slug).primaryTool;
    assert.ok(href === '/tools/preflop-ranges' || served.has(href), `${slug} -> ${href}`);
    if (served.has(`/tools/preflop-ranges/${slug}`)) assert.equal(href, `/tools/preflop-ranges/${slug}`, 'a seat with a chart links its own');
    linked.add(href);
  }
  for (const href of served) assert.ok(linked.has(href), `no lesson links ${href}`);
  const route = fs.readFileSync(path.join(process.cwd(), 'pages/tools/preflop-ranges/[position].js'), 'utf8');
  for (const href of served) assert.ok(route.includes(`'${href.split('/').pop().toUpperCase()}'`), href);
});
