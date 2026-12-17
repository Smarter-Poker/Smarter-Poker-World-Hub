#!/usr/bin/env node
/**
 * Regenerates src/lib/poker/tools/bbjQualifierOdds.data.mjs by exact
 * enumeration of every board (about 20 seconds). Run after changing a tier
 * definition in src/lib/poker/tools/bbjQualifierEnumeration.mjs:
 *
 *   node scripts/generate-bbj-qualifier-odds.mjs
 *
 * The output is deterministic: the same definitions always write the same file.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  BBJ_TIER_DEFINITIONS,
  BBJ_TOTAL_TWO_PLAYER_DEALS,
  enumerateBbjQualifierCounts,
} from '../src/lib/poker/tools/bbjQualifierEnumeration.mjs';

const { boards, totals } = enumerateBbjQualifierCounts();
if (boards !== 2598960) throw new Error(`expected 2,598,960 boards, walked ${boards}`);

const tiers = BBJ_TIER_DEFINITIONS.map((tier, i) => ({
  id: tier.id,
  label: tier.label,
  qualifyingTwoPlayerDeals: totals[i],
}));

const body = `/**
 * GENERATED FILE. Do not edit by hand.
 * Written by scripts/generate-bbj-qualifier-odds.mjs from an exact walk of all
 * 2,598,960 boards (src/lib/poker/tools/bbjQualifierEnumeration.mjs).
 *
 * qualifyingTwoPlayerDeals: unordered two-player deals (two hole-card pairs
 * plus five board cards) where the weaker hand meets the tier minimum, the
 * stronger hand strictly beats it, and both players play both hole cards
 * (pocket pair required for quads). Divide by totalTwoPlayerDeals for the
 * probability that two given players form a qualifying bad beat when both
 * reach showdown.
 */
export const BBJ_QUALIFIER_ODDS_DATA = Object.freeze({
  boardsEnumerated: ${boards},
  totalTwoPlayerDeals: ${BBJ_TOTAL_TWO_PLAYER_DEALS},
  tiers: Object.freeze([
${tiers.map((t) => `    Object.freeze(${JSON.stringify(t)}),`).join('\n')}
  ]),
});
`;

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/lib/poker/tools/bbjQualifierOdds.data.mjs');
writeFileSync(out, body);
console.log(`wrote ${out}`);
for (const t of tiers) console.log(t.id, t.qualifyingTwoPlayerDeals);
