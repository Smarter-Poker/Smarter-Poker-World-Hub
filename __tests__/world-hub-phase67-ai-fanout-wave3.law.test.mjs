/**
 * Phase 67 (AI Fan-Out Wave 3) Hardening Law Test:
 * 1. Pillar 2 Host Guide (/guides/how-to-run-a-poker-home-game-league) ships <= 44c title,
 *    zero em/en dashes, Quick Answer, Ranked List, Matrix, How To Vet, FAQs, and SmarterAccountUnlockGate.
 * 2. /guides/:slug.md rewrite exists in next.config.js and total source: entries stay <= 695.
 * 3. Automated AI Fan-Out Coverage Auditor passes 100% across all 9 pillars (28/28 target queries).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AI_FANOUT_WAVE3_LIST } from '../src/content/seo/aiFanOutWave3Guides.mjs';
import { runAiFanOutCoverageAudit } from '../scripts/seo/audit-ai-fanout-coverage.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 67: Pillar 2 Home Game League Host Guide meets title, dash, structure, and Fortress laws', () => {
  assert.equal(AI_FANOUT_WAVE3_LIST.length, 1);
  const g = AI_FANOUT_WAVE3_LIST[0];
  assert.ok(g.title.length <= 44, `Title > 44c (${g.title.length}): ${g.title}`);
  assert.ok(g.quickAnswer.length >= 100);
  assert.ok(g.rankedOptions.length >= 2);
  assert.ok(g.matrixRows.length >= 3);
  assert.ok(g.howToVet.length >= 3);
  assert.ok(g.faqs.length >= 2);

  const raw = read('src/content/seo/aiFanOutWave3Guides.mjs');
  assert.ok(!raw.includes('\u2014') && !raw.includes('\u2013'), 'Zero em/en dashes allowed');

  const pageSrc = read('pages/guides/how-to-run-a-poker-home-game-league.js');
  assert.ok(pageSrc.includes('SmarterAccountUnlockGate'));
  assert.ok(pageSrc.includes('buildAiFanOutGuideSsr'));

  const nextConfig = read('next.config.js');
  assert.ok(nextConfig.includes("source: '/guides/:slug.md'"), 'next.config.js missing /guides/:slug.md rewrite');
  const totalSourceEntries = (nextConfig.match(/source:\s*['"]/g) || []).length;
  assert.ok(totalSourceEntries <= 695, `next.config.js route budget exceeded: ${totalSourceEntries} > 695`);
});

test('Phase 67: Automated AI Fan-Out Coverage Auditor passes 100% across all 9 World Hub pillars', () => {
  const report = runAiFanOutCoverageAudit();
  const failures = report.results.filter((r) => !r.ok);
  assert.equal(
    failures.length,
    0,
    `AI Fan-Out coverage gaps:\n${failures.map((f) => `${f.route} (file=${f.fileExists}, qa=${f.hasQuickAnswer}, sm=${f.inSitemap}, llms=${f.inLlms})`).join('\n')}`
  );
  assert.ok(report.total >= 27);
});
