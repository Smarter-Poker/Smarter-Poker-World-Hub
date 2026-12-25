#!/usr/bin/env node
/**
 * Weekly Striking-Distance & Organic Conversion-Readiness Auditor (Phase 69A / 70)
 *
 * Audits high-impression organic landing templates across Smarter.Poker World Hub
 * for required conversion surfaces, AI Quick Answer blocks, structured SEO metadata,
 * and attributed signup links so zero organic clicks leak into unattributed or
 * dead-end pages.
 *
 * Usage:
 *   node scripts/seo/audit-striking-distance.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const ORGANIC_LANDERS = [
  {
    route: '/daily-tournaments',
    file: 'pages/daily-tournaments/index.js',
    required: ['SEOHead', 'AiQuickAnswerBox', 'SmarterGeoNearYouStrip', 'SmarterScheduleAlertBar'],
  },
  {
    route: '/daily-tournaments/[state]',
    file: 'pages/daily-tournaments/[state].js',
    required: ['SEOHead', 'SmarterScheduleAlertBar', 'SmarterAccountUnlockGate'],
  },
  {
    route: '/poker-rooms',
    file: 'pages/poker-rooms/index.js',
    required: ['SEOHead', 'SmarterGeoNearYouStrip', 'SmarterConversionCta', 'SmarterAccountUnlockGate'],
  },
  {
    route: '/poker-series/2027',
    file: 'pages/poker-series/2027/index.js',
    required: ['SEOHead', 'AiQuickAnswerBox', 'SmarterScheduleAlertBar'],
  },
  {
    route: '/poker-series/2027/[slug]',
    file: 'pages/poker-series/2027/[slug].js',
    required: ['SEOHead', 'SmarterScheduleAlertBar', 'SmarterAccountUnlockGate'],
  },
  {
    route: '/freerolls',
    file: 'pages/freerolls.js',
    required: ['SEOHead', 'AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer'],
  },
  {
    route: '/club-commander/[slug]',
    file: 'pages/club-commander/[slug].js',
    required: ['SEOHead', 'AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer'],
  },
  {
    route: '/compare',
    file: 'pages/compare/index.js',
    required: ['SEOHead', 'AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer'],
  },
  {
    route: '/tools/embeds',
    file: 'pages/tools/embeds.js',
    required: ['SEOHead', 'AiQuickAnswerBox', 'SmarterConversionCta', 'SmarterExitIntentOffer'],
  },
  {
    route: '/tools/poker-odds-calculator',
    file: 'pages/tools/poker-odds-calculator.js',
    required: ['SmarterAccountUnlockGate', 'SmarterShareableResultCard', 'SmarterExitIntentOffer'],
  },
  {
    route: '/tools/icm-calculator',
    file: 'pages/tools/icm-calculator.js',
    required: ['SmarterAccountUnlockGate', 'SmarterShareableResultCard', 'SmarterExitIntentOffer'],
  },
  {
    route: '/es/herramientas-poker',
    file: 'pages/es/herramientas-poker.js',
    required: ['SEOHead', 'AiQuickAnswerBox', 'SmarterShareableResultCard', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer'],
  },
  {
    route: '/pt/ferramentas-poker',
    file: 'pages/pt/ferramentas-poker.js',
    required: ['SEOHead', 'AiQuickAnswerBox', 'SmarterShareableResultCard', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer'],
  },
  {
    route: '/es/club-commander',
    file: 'pages/es/club-commander.js',
    required: ['SEOHead', 'SmarterConversionCta', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer'],
  },
  {
    route: '/pt/club-commander',
    file: 'pages/pt/club-commander.js',
    required: ['SEOHead', 'SmarterConversionCta', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer'],
  },
  {
    route: '/guides/how-to-run-a-poker-home-game-league',
    file: 'pages/guides/how-to-run-a-poker-home-game-league.js',
    required: ['AiFanOutGuidePage'],
  },
  {
    route: '/compare (AI Fan-Out Template)',
    file: 'src/components/seo/AiFanOutGuidePage.jsx',
    required: ['SEOHead', 'SmarterAccountUnlockGate'],
  },
];

let failures = 0;
const results = [];

for (const lander of ORGANIC_LANDERS) {
  const abs = path.join(ROOT, lander.file);
  if (!fs.existsSync(abs)) {
    failures += 1;
    results.push({ route: lander.route, ok: false, missing: [`FILE_MISSING:${lander.file}`] });
    continue;
  }
  const src = fs.readFileSync(abs, 'utf8');
  const missing = lander.required.filter((token) => !src.includes(token));
  if (missing.length > 0) {
    failures += 1;
    results.push({ route: lander.route, ok: false, missing });
  } else {
    results.push({ route: lander.route, ok: true, missing: [] });
  }
}

console.log('=== Smarter.Poker Weekly Striking-Distance & Organic CRO Audit ===');
for (const r of results) {
  if (r.ok) {
    console.log(`  PASS  ${r.route}`);
  } else {
    console.log(`  FAIL  ${r.route} -> missing: ${r.missing.join(', ')}`);
  }
}

console.log(`\nSummary: ${results.length - failures}/${results.length} organic landers conversion-ready.`);
if (failures > 0) {
  process.exit(1);
}
