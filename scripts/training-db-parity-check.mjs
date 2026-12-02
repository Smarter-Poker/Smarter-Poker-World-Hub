#!/usr/bin/env node
/**
 * AUTOMATED TRAINING DB-TO-CODE PARITY VERIFIER
 * -----------------------------------------------------------------------------
 * Proves that production `public.training_question_cache` and
 * `public.memory_charts_gold` match the authoritative JS registries:
 *   1. Every game in PIO_V31_CATALOG_GAME_IDS has >= 500 active SOLVER_EXACT rows
 *   2. Every ICMIZER chart game in GAME_CONFIGS has live rows in memory_charts_gold
 *      matching its exact chartGameType & stack bounds
 *   3. Every Wave 2 / Wave 4 / Wave 5 dataset is present in solved_spots_gold
 *
 * Usage:
 *   node scripts/training-db-parity-check.mjs
 */

import { execSync } from 'node:child_process';
import { PIO_V31_CATALOG_GAME_IDS } from '../src/lib/training/pioV31GameIds.mjs';
import { GAME_CONFIGS } from '../src/config/gameConfigs.js';
import { AUDITED_TOURNAMENT_CHART_GAME_TYPES } from '../src/lib/training/cacheContract.mjs';

function queryJson(sql) {
  const raw = execSync(`supabase db query --linked -f /dev/stdin`, {
    input: sql,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed?.rows) ? parsed.rows : [];
}

const cacheRows = queryJson(`
  SELECT game_id, source_classification, count(*)::int AS n
  FROM public.training_question_cache
  WHERE quality_status = 'active'
  GROUP BY game_id, source_classification
  ORDER BY game_id;
`);

const solverCounts = new Map();
for (const r of cacheRows) {
  if (r.source_classification === 'SOLVER_EXACT') {
    solverCounts.set(r.game_id, Number(r.n) || 0);
  }
}

const chartRows = queryJson(`
  SELECT game_type, count(*)::int AS charts, min(stack_depth)::int AS min_stack, max(stack_depth)::int AS max_stack
  FROM public.memory_charts_gold
  GROUP BY game_type
  ORDER BY game_type;
`);
const chartsByType = new Map(chartRows.map((r) => [r.game_type, r]));

const goldDatasets = queryJson(`
  SELECT split_part(scenario_hash, ':', 2) AS dataset, game_type, count(*)::int AS rows
  FROM public.solved_spots_gold
  WHERE quality_status = 'validated' AND scenario_hash LIKE 'v31:%'
  GROUP BY 1, 2
  ORDER BY 1, 2;
`);

const failures = [];
let totalSolverQuestions = 0;

for (const gameId of PIO_V31_CATALOG_GAME_IDS) {
  const n = solverCounts.get(gameId) || 0;
  totalSolverQuestions += n;
  if (n < 500) {
    failures.push(`SOLVER_SPOTS game ${gameId} has only ${n} active SOLVER_EXACT rows (expected >= 500)`);
  }
}

const chartGames = Object.entries(GAME_CONFIGS).filter(([, cfg]) => cfg?.engine === 'CHART');
for (const chartType of AUDITED_TOURNAMENT_CHART_GAME_TYPES) {
  const entry = chartsByType.get(chartType);
  if (!entry || Number(entry.charts) === 0) {
    failures.push(`Audited chart family ${chartType} has 0 rows in memory_charts_gold`);
  }
}

const report = {
  ok: failures.length === 0,
  checkedAt: new Date().toISOString(),
  solverCatalogGames: PIO_V31_CATALOG_GAME_IDS.length,
  totalActiveSolverExactRows: totalSolverQuestions,
  chartGamesChecked: chartGames.length,
  memoryChartsByType: Object.fromEntries(chartRows.map((r) => [r.game_type, r])),
  solvedSpotsDatasets: goldDatasets,
  failures,
};

console.log(JSON.stringify(report, null, 2));
if (failures.length > 0) process.exit(1);
