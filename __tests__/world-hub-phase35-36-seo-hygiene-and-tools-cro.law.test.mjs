import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 35 Hygiene Law 1: pages/hub/memory-games.js does not pass as="h1" to HubPageSummary (prevents duplicate H1 on /hub/preflop-charts)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/hub/memory-games.js'), 'utf8');
  assert.doesNotMatch(src, /<HubPageSummary\s+page="preflop-charts"\s+as="h1"/);
  assert.match(src, /<HubPageSummary\s+page="preflop-charts"\s*\/>/);
});

test('Phase 35 Hygiene Law 2: flagship meta descriptions stay strictly within 120-160 chars (zero Bing short-meta or Google truncation)', () => {
  const checks = [
    ['pages/hub/poker-tours.js', /<meta\s+name="description"\s+content="([^"]+)"/],
    ['pages/hub/daily-tournaments.js', /<SEOHead[\s\S]*?description="([^"]+)"/],
    ['pages/poker-rooms/index.js', /<SEOHead[\s\S]*?description="([^"]+)"/],
    ['pages/daily-tournaments/index.js', /<SEOHead[\s\S]*?description="([^"]+)"/],
    ['pages/search.js', /<SEOHead[\s\S]*?description="([^"]+)"/],
    ['pages/tools/bankroll-calculator.js', /const pageDesc =\s*\n\s*'([^']+)'/],
    ['pages/tools/pot-odds-calculator.js', /const pageDesc =\s*\n\s*'([^']+)'/],
  ];
  for (const [rel, re] of checks) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const m = src.match(re);
    assert.ok(m, `Expected meta description match in ${rel}`);
    const desc = m[1];
    assert.ok(
      desc.length >= 120 && desc.length <= 160,
      `${rel} description length ${desc.length}c is outside 120-160c: "${desc}"`,
    );
  }
});

test('Phase 35 Hygiene Law 3: next.config.js permanently redirects high-intent calculator vanity slugs', () => {
  const src = fs.readFileSync(path.join(ROOT, 'next.config.js'), 'utf8');
  for (const slug of [
    '/tools/equity-calculator',
    '/tools/odds-calculator',
    '/tools/range-calculator',
    '/tools/push-fold',
  ]) {
    assert.ok(
      src.includes(`source: '${slug}'`),
      `Expected permanent redirect for ${slug} in next.config.js`,
    );
  }
});

test('Phase 36 Calculator CRO Law 4: CalculatorShareAndPresets mounts SmarterScheduleAlertBar and SmarterScheduleEmbedBox universally across 48 calculators', () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'src/components/tools/CalculatorShareAndPresets.js'),
    'utf8',
  );
  assert.match(src, /import SmarterScheduleAlertBar from '\.\.\/seo\/SmarterScheduleAlertBar';/);
  assert.match(src, /import SmarterScheduleEmbedBox from '\.\.\/seo\/SmarterScheduleEmbedBox';/);
  assert.match(src, /<SmarterScheduleAlertBar[\s\S]*variant="tool"/);
  assert.match(src, /<SmarterScheduleEmbedBox[\s\S]*embedUrl=/);
});
