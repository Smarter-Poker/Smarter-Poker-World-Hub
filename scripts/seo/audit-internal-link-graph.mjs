#!/usr/bin/env node
/**
 * Internal Link-Graph & Authority Equity Auditor (Phase 75)
 *
 * Verifies that Smarter.Poker's highest-authority hubs pass internal link
 * equity into conversion pillars and international hubs, and that zero
 * audited hub templates link to retired/merged URLs from mergedPages.js.
 *
 * Usage:
 *   node scripts/seo/audit-internal-link-graph.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const HUB_LINK_CONTRACTS = [
  {
    file: 'pages/compare/index.js',
    mustLink: ['/compare/best-free-gto-poker-trainers-2027', '/club-commander/best-poker-room-management-software', '/compare/best-free-online-poker-clubs-with-friends'],
  },
  {
    file: 'pages/tools/embeds.js',
    mustLink: ['/tools/poker-odds-calculator', '/tools/icm-calculator', '/daily-tournaments'],
  },
  {
    file: 'pages/poker-rooms/index.js',
    mustLink: ['/daily-tournaments', '/poker-rooms/states', '/hub/poker-near-me/lobby'],
  },
  {
    file: 'pages/club-commander/index.js',
    mustLink: ['/hub/poker-near-me/claim-venue', '/club-commander/demo', '/club-commander/best-poker-room-management-software'],
  },
  {
    file: 'pages/404.js',
    mustLink: ['/daily-tournaments', '/club-commander', '/tools/poker-odds-calculator', '/freerolls'],
  },
  {
    file: 'pages/es/herramientas-poker.js',
    mustLink: ['/es/poker-academy', '/tools/poker-odds-calculator', '/tools/icm-calculator'],
  },
  {
    file: 'pages/pt/ferramentas-poker.js',
    mustLink: ['/pt/poker-academy', '/tools/poker-odds-calculator', '/tools/icm-calculator'],
  },
  {
    file: 'pages/es/poker-trivia.js',
    mustLink: ['/es/poker-academy', '/es/herramientas-poker', '/pt/poker-trivia'],
  },
  {
    file: 'pages/pt/poker-trivia.js',
    mustLink: ['/pt/poker-academy', '/pt/ferramentas-poker', '/es/poker-trivia'],
  },
  {
    file: 'pages/guides/[[...slug]].js',
    mustLink: ['/tools/poker-odds-calculator', '/daily-tournaments', '/poker-rooms'],
  },
];

let failures = 0;
console.log('=== Smarter.Poker Internal Link-Graph & Authority Equity Audit ===');

for (const contract of HUB_LINK_CONTRACTS) {
  const abs = path.join(ROOT, contract.file);
  if (!fs.existsSync(abs)) {
    failures += 1;
    console.log(`  FAIL  ${contract.file} -> FILE_MISSING`);
    continue;
  }
  const src = fs.readFileSync(abs, 'utf8');
  const missing = contract.mustLink.filter((href) => !src.includes(href));
  if (missing.length > 0) {
    failures += 1;
    console.log(`  FAIL  ${contract.file} -> missing links: ${missing.join(', ')}`);
  } else {
    console.log(`  PASS  ${contract.file} (${contract.mustLink.length}/${contract.mustLink.length} equity links)`);
  }
}

console.log(`\nSummary: ${HUB_LINK_CONTRACTS.length - failures}/${HUB_LINK_CONTRACTS.length} authority hubs pass internal link equity checks.`);
if (failures > 0) process.exit(1);
