#!/usr/bin/env node
/**
 * Write the validated V31 PioSOLVER spots into the Training question cache.
 *
 *   node scripts/training-pio-v31/materialize.mjs --dry-run   # build and check only
 *   node scripts/training-pio-v31/materialize.mjs --write     # upsert, then prune stale ids
 *
 * Every question is built by src/lib/training/pioV31Question.mjs and passes
 * the shared question contract and delivery eligibility before it is sent.
 * The database then re-derives and checks every row itself
 * (fn_training_cache_stamp_row / fn_training_cache_reject_invalid_write): a
 * row it does not seal as SOLVER_EXACT and active aborts the batch.
 *
 * Reads and writes go through the Supabase Management API with the operator's
 * SUPABASE_ACCESS_TOKEN (never printed). Question ids are deterministic
 * (game, artifact, holding), so a rerun rewrites the same rows.
 */
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

import { buildTrainingCacheRow } from '../../src/lib/training/cacheTruthPersistence.mjs';
import { enforceTrainingQuestionContract } from '../../src/lib/training/questionContract.mjs';
import { trainingQuestionCampaignEligibility } from '../../src/lib/training/trainingAttemptDelivery.mjs';
import { readPioV31Spot } from '../../src/lib/training/pioV31Spot.mjs';
import {
  pioV31BlockerSensitivity,
  pioV31HoldingEquity,
  pioV31RangeMetrics,
} from '../../src/lib/training/pioV31Equity.mjs';
import {
  PIO_V31_SERVABLE_DATASETS,
  buildPioV31Question,
  pioV31ServableFamily,
  pioV31Easiness,
  pioV31ReachedHoldings,
} from '../../src/lib/training/pioV31Question.mjs';
import {
  PIO_V31_GAME_CATALOG,
  PIO_V31_LEVELS,
  PIO_V31_QUESTIONS_PER_LEVEL,
  assignPioV31Levels,
  pioV31GamesForSpot,
  pioV31SpotMeta,
  sampleHoldings,
  seedHash,
} from '../../src/lib/training/pioV31Catalog.mjs';

const args = new Set(process.argv.slice(2));
const WRITE = args.has('--write');
const ONLY = new Set(([...args].find((arg) => arg.startsWith('--game='))?.split('=')[1] || '').split(',').filter(Boolean));
const SUMMARY = [...args].find((arg) => arg.startsWith('--summary='))?.split('=')[1] || null;
if (!WRITE && !args.has('--dry-run')) {
  console.error('Pass --dry-run or --write.');
  process.exit(2);
}
const USE_CLI = args.has('--use-supabase-cli') || !process.env.SUPABASE_ACCESS_TOKEN;
const PROJECT = process.env.SUPABASE_PROJECT_REF || 'kuklfnapbkmacvwxktbh';
const TARGET = PIO_V31_LEVELS * PIO_V31_QUESTIONS_PER_LEVEL;

async function sql(query, attempt = 1) {
  if (USE_CLI) {
    try {
      const child = execFileAsync(
        'supabase',
        ['db', 'query', '--linked', '-f', '/dev/stdin', '-o', 'json'],
        { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
      );
      child.child.stdin.end(query);
      const { stdout } = await child;
      const parsed = JSON.parse(stdout);
      return Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.rows) ? parsed.rows : []);
    } catch (error) {
      if (attempt < 3) return sql(query, attempt + 1);
      throw new Error(`supabase cli sql failed: ${String(error?.stderr || error?.message || error).slice(0, 600)}`);
    }
  }
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      'User-Agent': 'smarter-poker-training-pio-v31',
    },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) {
    if (attempt < 3 && res.status >= 500) return sql(query, attempt + 1);
    throw new Error(`sql ${res.status}: ${text.slice(0, 600)}`);
  }
  return JSON.parse(text);
}

const DATASETS = Object.keys(PIO_V31_SERVABLE_DATASETS).map((key) => `'${key}'`).join(',');
const FAMILIES = [...new Set(Object.values(PIO_V31_SERVABLE_DATASETS).flatMap((entry) => Object.keys(entry.families)))]
  .map((key) => `'${key}'`).join(',');
const SERVABLE_WHERE = `quality_status = 'validated'
  AND game_type IN (${FAMILIES})
  AND split_part(scenario_hash, ':', 2) IN (${DATASETS})
  AND strategy_matrix_v2 ->> 'schema' = 'smarter-poker.pio-artifact.v31.1'`;
const PROVENANCE = `id, scenario_hash, game_type, stack_depth, street, solver_version,
  solver_binary_checksum, machine_id, pipeline_commit, manifest_version, manifest_checksum,
  source_artifact_checksum, quality_status, audited_at`;

// 1. Node facts for every servable row, without the per-hand vectors.
const lite = await sql(`SELECT ${PROVENANCE},
  jsonb_build_object('nodes', jsonb_build_array(
    (strategy_matrix_v2 -> 'nodes' -> 0) - 'frequencies' - 'action_evs_bb' - 'policy_evs_bb'
      - 'solver_ranges' - 'matchups')) AS strategy_matrix_v2
  FROM public.solved_spots_gold WHERE ${SERVABLE_WHERE}`);
const eligibleByGame = new Map(Object.keys(PIO_V31_GAME_CATALOG).map((gameId) => [gameId, []]));
for (const row of lite) {
  const meta = pioV31SpotMeta(row);
  const family = pioV31ServableFamily(row.scenario_hash, row.game_type);
  const allowedObjectives = family?.objectives || (family ? [family.objective] : []);
  if (!meta || !family || !family.tableSizes.includes(meta.tableSize) || !allowedObjectives.includes(meta.objective)) continue;
  for (const gameId of pioV31GamesForSpot(meta)) {
    if (ONLY.size === 0 || ONLY.has(gameId)) eligibleByGame.get(gameId).push(row.id);
  }
}

// 2. Which rows each game deals from, and how many holdings from each.
const plan = new Map(); // rowId -> [{ gameId, holdings }]
for (const [gameId, ids] of eligibleByGame) {
  if (ids.length === 0) continue;
  const game = PIO_V31_GAME_CATALOG[gameId];
  // A lesson that filters on the dealt hand or range metrics needs more
  // draws to fill; every other lesson deals 25% spare for contract refusals.
  const filtersHand = Boolean(game.acceptsAnswer || game.acceptsStrength || game.acceptsBlocker || game.acceptsRangeMetrics);
  const want = filtersHand ? TARGET * 5 : Math.ceil(TARGET * 1.25);
  const ordered = [...ids].sort((a, b) => seedHash(`${gameId}:${a}`) - seedHash(`${gameId}:${b}`));
  const rows = ordered.slice(0, Math.min(ordered.length, filtersHand ? TARGET * 3 : want));
  // Small pools deal more hands per spot; a lesson that filters on the
  // dealt hand needs several draws per spot to find it.
  const perRow = Math.min(18, Math.max(filtersHand ? 4 : 1, Math.ceil(want / rows.length)));
  for (const rowId of rows) {
    if (!plan.has(rowId)) plan.set(rowId, []);
    plan.get(rowId).push({ gameId, holdings: perRow });
  }
}

// 3. Build every planned question from the full rows.
const candidates = new Map(Object.keys(PIO_V31_GAME_CATALOG).map((gameId) => [gameId, []]));
const refusals = {};
const refuse = (reason) => { refusals[reason] = (refusals[reason] || 0) + 1; };
const rowIds = [...plan.keys()];
const PAGE_SIZE = 80;
const pages = [];
for (let at = 0; at < rowIds.length; at += PAGE_SIZE) {
  pages.push(rowIds.slice(at, at + PAGE_SIZE));
}
let completedRows = 0;
let nextPage = 0;
async function worker() {
  while (nextPage < pages.length) {
    const page = pages[nextPage++];
    const full = await sql(`SELECT ${PROVENANCE}, strategy_matrix_v2 #- '{nodes,0,matchups}' AS strategy_matrix_v2
      FROM public.solved_spots_gold WHERE id IN (${page.map((id) => `'${id}'`).join(',')}) AND ${SERVABLE_WHERE}`);
    for (const row of full) {
      const read = readPioV31Spot(row);
      if (!read.ok) { refuse(`spot_${read.reason}`); continue; }
      const reached = pioV31ReachedHoldings(read);
      let cachedRangeMetrics = undefined;
      const getRangeMetrics = () => {
        if (cachedRangeMetrics === undefined) cachedRangeMetrics = pioV31RangeMetrics(read);
        return cachedRangeMetrics;
      };
      for (const { gameId, holdings } of plan.get(row.id)) {
        const game = PIO_V31_GAME_CATALOG[gameId];
        if (game.acceptsRangeMetrics) {
          const metrics = getRangeMetrics();
          if (!metrics || !game.acceptsRangeMetrics(metrics)) {
            refuse(`${gameId}_range_metrics_not_in_lesson`);
            continue;
          }
        }
        for (const holding of sampleHoldings(reached, holdings, `${gameId}:${row.id}`)) {
          const built = buildPioV31Question(row, holding, { gameId });
          if (!built.ok) { refuse(built.reason); continue; }
          if (game.acceptsAnswer && !game.acceptsAnswer(built.difficulty)) { refuse(`${gameId}_answer_not_in_lesson`); continue; }
          if (game.acceptsBlocker) {
            const blocker = pioV31BlockerSensitivity(read, holding);
            if (!blocker || !game.acceptsBlocker(blocker)) { refuse(`${gameId}_blocker_not_in_lesson`); continue; }
            built.question.scenario.blockerMetrics = {
              handClass: blocker.handClass,
              swingPct: Math.round(blocker.swing * 100),
              highestHolding: blocker.highestHolding.join(' '),
              lowestHolding: blocker.lowestHolding.join(' '),
            };
            built.question.explanation = `${built.question.explanation} Card removal matters here: across suit combos of ${blocker.handClass} on this board, the solver's strategy swings by ${Math.round(blocker.swing * 100)} percentage points (${blocker.highestHolding.join(' ')} at ${Math.round(blocker.maxFreq * 100)}% vs ${blocker.lowestHolding.join(' ')} at ${Math.round(blocker.minFreq * 100)}%).`;
          }
          if (game.acceptsRangeMetrics) {
            const metrics = getRangeMetrics();
            built.question.scenario.rangeMetrics = {
              heroRangeEquity: +metrics.heroRangeEquity.toFixed(4),
              heroNutShare: +metrics.heroNutShare.toFixed(4),
              villainNutShare: +metrics.villainNutShare.toFixed(4),
              ...(metrics.polaritySpread !== null ? { polaritySpread: +metrics.polaritySpread.toFixed(4) } : {}),
            };
            if (gameId === 'adv-008') {
              built.question.explanation = `${built.question.explanation} Range-vs-range equity at this node: your range holds ${Math.round(metrics.heroRangeEquity * 100)}% equity against the opponent's ${Math.round(metrics.villainRangeEquity * 100)}%.`;
            } else if (gameId === 'adv-009') {
              built.question.explanation = `${built.question.explanation} Top-of-range (>=80% equity) share at this node: ${Math.round(metrics.heroNutShare * 100)}% of your range vs ${Math.round(metrics.villainNutShare * 100)}% of the opponent's range.`;
            } else if (gameId === 'adv-018' && metrics.valueBetFreq !== null) {
              built.question.explanation = `${built.question.explanation} Polarized betting range here: value hands (>=75% eq) bet ${Math.round(metrics.valueBetFreq * 100)}% and bluffs (<=25% eq) bet ${Math.round(metrics.bluffBetFreq * 100)}%, while medium-strength hands bet ${Math.round(metrics.medBetFreq * 100)}%.`;
            }
          }
          if (gameId === 'adv-011' && built.spot.spr !== null) {
            built.question.explanation = `${built.question.explanation} Effective stack-to-pot ratio (SPR) at the start of this street is ${built.spot.spr}.`;
          }
          if (game.acceptsStrength) {
            const strength = pioV31HoldingEquity(read, holding);
            if (!strength || !game.acceptsStrength(strength)) { refuse(`${gameId}_hand_not_in_lesson`); continue; }
            built.question.scenario.handStrength = {
              equityVsRange: +strength.equity.toFixed(4),
              ...(strength.street === 'turn' ? { equityAsItStands: +strength.nowEquity.toFixed(4) } : {}),
              measuredAgainst: 'opponent_solved_range_at_node',
            };
            built.question.explanation = `${built.question.explanation} Against the opponent's solved range here this hand wins ${Math.round(strength.equity * 100)}% at showdown${strength.street === 'turn' ? ` with the river to come (${Math.round(strength.nowEquity * 100)}% as it stands)` : ''}.`;
          }
          const question = enforceTrainingQuestionContract(built.question);
          const eligibility = trainingQuestionCampaignEligibility(question);
          if (!question.questionContract?.valid || !eligibility.eligible) {
            refuse(`contract_${eligibility.reason}:${(question.questionContract?.issues || []).join('|')}`);
            continue;
          }
          candidates.get(gameId).push({
            questionId: question.id,
            question,
            easiness: pioV31Easiness(built.difficulty),
            street: built.spot.street,
          });
        }
      }
    }
    completedRows += page.length;
    process.stdout.write(`\rbuilt from ${completedRows}/${rowIds.length} rows`);
  }
}
await Promise.all(Array.from({ length: 4 }, () => worker()));
process.stdout.write('\n');

// 4. Per game: at most TARGET questions, spread over the levels by easiness.
const summary = { generatedAt: new Date().toISOString(), write: WRITE, refusals, games: {} };
const cacheRows = [];
for (const [gameId, list] of candidates) {
  if (list.length === 0) continue;
  const chosen = [...list]
    .sort((a, b) => seedHash(`${gameId}:${a.questionId}`) - seedHash(`${gameId}:${b.questionId}`))
    .slice(0, TARGET);
  const levelled = assignPioV31Levels(chosen);
  const perLevel = {};
  const perStreet = {};
  for (const entry of levelled) {
    perLevel[entry.level] = (perLevel[entry.level] || 0) + 1;
    perStreet[entry.street] = (perStreet[entry.street] || 0) + 1;
    cacheRows.push(buildTrainingCacheRow({
      question: entry.question,
      questionId: entry.questionId,
      gameId,
      questionKind: 'PIO',
      // The same game type batch-preload persists for this game id.
      gameType: (gameId.startsWith('mtt-') || gameId === 'tournament-prep' || gameId === 'final-table-sim')
        ? 'tournament'
        : gameId.startsWith('spins-') ? 'sng' : 'cash',
      level: entry.level,
    }));
  }
  summary.games[gameId] = {
    title: PIO_V31_GAME_CATALOG[gameId].title,
    eligibleSpots: eligibleByGame.get(gameId).length,
    built: list.length,
    served: levelled.length,
    perLevel,
    perStreet,
  };
}
console.log(JSON.stringify(summary, null, 2));
if (SUMMARY) writeFileSync(SUMMARY, JSON.stringify(summary, null, 2));

// 5. Upsert, then prune this generator's rows that the current build no longer deals.
if (WRITE) {
  const COLUMNS = ['question_id', 'game_id', 'engine_type', 'question_kind', 'game_type', 'level', 'question_data', 'canonical_policy'];
  const tag = '$pio31rows$';
  const WRITE_BATCH = 80;
  const writePages = [];
  for (let at = 0; at < cacheRows.length; at += WRITE_BATCH) {
    writePages.push(cacheRows.slice(at, at + WRITE_BATCH));
  }
  let wroteRows = 0;
  let nextWrite = 0;
  async function writeWorker() {
    while (nextWrite < writePages.length) {
      const slice = writePages[nextWrite++];
      const batch = slice.map((row) => Object.fromEntries(COLUMNS.map((column) => [column, row[column]])));
      const payload = JSON.stringify(batch);
      if (payload.includes(tag)) throw new Error('payload contains the quoting tag');
      await sql(`INSERT INTO public.training_question_cache (${COLUMNS.join(', ')})
        SELECT ${COLUMNS.join(', ')} FROM jsonb_populate_recordset(NULL::public.training_question_cache, ${tag}${payload}${tag}::jsonb)
        ON CONFLICT (question_id) DO UPDATE SET
          game_id = EXCLUDED.game_id, level = EXCLUDED.level,
          question_data = EXCLUDED.question_data, canonical_policy = EXCLUDED.canonical_policy`);
      wroteRows += slice.length;
      process.stdout.write(`\rwrote ${wroteRows}/${cacheRows.length}`);
    }
  }
  await Promise.all(Array.from({ length: 3 }, () => writeWorker()));
  process.stdout.write('\n');
  for (const gameId of Object.keys(summary.games)) {
    const keep = JSON.stringify(cacheRows.filter((row) => row.game_id === gameId).map((row) => row.question_id));
    const pruned = await sql(`DELETE FROM public.training_question_cache
      WHERE game_id = '${gameId}' AND question_id LIKE 'pio31:%'
        AND NOT (question_id = ANY (ARRAY(SELECT jsonb_array_elements_text($keep$${keep}$keep$::jsonb))))
      RETURNING question_id`);
    if (pruned.length) console.log(`${gameId}: pruned ${pruned.length} stale rows`);
  }
  const check = await sql(`SELECT game_id, source_classification, quality_status, count(*)::int AS n
    FROM public.training_question_cache WHERE question_id LIKE 'pio31:%' GROUP BY 1, 2, 3 ORDER BY 1`);
  console.log(JSON.stringify(check));
}
