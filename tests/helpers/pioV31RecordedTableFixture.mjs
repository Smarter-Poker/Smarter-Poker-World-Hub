import { createHash } from 'node:crypto';
import { readPioV31Spot } from '../../src/lib/training/pioV31Spot.mjs';
import { PIO_V31_TABLE_START_SCHEMA, reconstructPioV31Preflop } from '../../src/lib/training/pioV31Question.mjs';

// Synthetic fixture custody only. This does not admit a production artifact or
// approve a question. The source digest independently uses ordered JSON, with
// the small fixture exponents expanded to the database's decimal spelling.
function fixtureJson(value) {
  if (typeof value === 'number' && /e-/.test(String(value))) {
    return value.toFixed(20).replace(/0+$/, '').replace(/\.$/, '');
  }
  if (Array.isArray(value)) return `[${value.map(fixtureJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${fixtureJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function sealPioV31Fixture(row) {
  row.source_artifact_checksum = createHash('sha256').update(fixtureJson({
    scenario_hash: row.scenario_hash,
    strategy_matrix_v2: row.strategy_matrix_v2,
  })).digest('hex');
  return row;
}

/**
 * Old serving tests author symmetric table states explicitly here, rather than
 * asking production code to invent absent seats. New accounting regressions
 * pass their complete independent starting-chip vectors through starts.
 */
export function attachRecordedPioTableFixture(row, { starts = null } = {}) {
  const read = readPioV31Spot(row);
  const line = reconstructPioV31Preflop(read);
  if (!read.ok || !line.ok) return sealPioV31Fixture(row);
  const state = read.node.complete_public_state;
  state.stack_semantics = 'solver-effective-behind-at-root';
  const paid = { ...line.postedChipsBySeat };
  for (const action of line.actions) {
    if (action.amountChips !== null) paid[action.actor] = action.amountChips;
  }
  paid.BB += line.anteChips || 0;
  const snapshot = read.spot.icmSnapshot;
  const reserved = new Set(snapshot ? [snapshot.oopIndex, snapshot.ipIndex] : []);
  const unusedIndexes = snapshot
    ? snapshot.fieldStacksChips.map((_, index) => index).filter((index) => !reserved.has(index))
    : [];
  read.node.line_proof.table_start = {
    schema: PIO_V31_TABLE_START_SCHEMA,
    chips_per_bb: state.chips_per_bb,
    big_blind_ante_chips: line.anteChips || 0,
    seats: line.order.map((position) => {
      const player = state.positions.indexOf(position);
      const fieldIndex = !snapshot ? null : player === 0 ? snapshot.oopIndex
        : player === 1 ? snapshot.ipIndex : unusedIndexes.shift();
      const fixtureStart = snapshot ? snapshot.fieldStacksChips[fieldIndex] + paid[position]
        : player >= 0 ? state.root_behind_chips[player] + paid[position]
          : state.root_behind_chips[0] + line.raiseChips;
      return {
        position,
        starting_chips: starts?.[position] ?? fixtureStart,
        ...(snapshot ? { icm_field_index: fieldIndex } : {}),
      };
    }),
  };
  return sealPioV31Fixture(row);
}
