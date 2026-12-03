/**
 * VERIFIED ICM SNAPSHOT REGISTRY FOR VALIDATED HORSE V31 PIO SOLVES
 * -----------------------------------------------------------------------------
 * Each entry mirrors the exact `sources/models/authored.*.json` snapshot file
 * used when PioSOLVER 3.8.0 solved the R7 dataset on M1/M2. The raw snapshot
 * bytes are stored verbatim (base64) and hashed with SHA-256 at verification
 * time so a database row can only unlock ICM serving if its recorded
 * `icm_model.source_snapshot_checksum`, `root_pot_chips` and effective stacks
 * match the cryptographic snapshot byte-for-byte.
 *
 * Pure and fail-closed: any unknown model id, checksum mismatch, or stack/pot
 * disagreement returns null and refuses the row.
 */

import { createHash } from 'node:crypto';

const RAW_ICM_MODELS = Object.freeze({
  'authored.mtt.bubble.srp.20': Object.freeze({
    stage: 'bubble',
    label: 'Bubble ICM',
    format: 'mtt',
    sourceSnapshotChecksum: '6affb2fe111a9d3855e30e57c5d6e6f22f316e568b2849c196859a6dfecb0410',
    rawSnapshotBase64: 'eyJjb250cmFjdCI6InNtYXJ0ZXItcG9rZXIuaG9yc2Utc29sdmVyLXYzMS1pY20tc25hcHNob3QudjEiLCJmaWVsZF9zdGFja3NfY2hpcHMiOlsyMDAwLDIwMDAsMjUwMCwzMDAwLDM1MDBdLCJpcF9pbmRleCI6MSwib29wX2luZGV4IjowLCJwYXlvdXRzIjpbNDMuMTIsMjQuNzYsMTcuOSwxNC4yMl0sInJvb3RfcG90X2NoaXBzIjo1MDAsInV0aWxpdHlfdW5pdCI6InBheW91dCJ9Cg==',
  }),
  'authored.mtt.finaltable.srp.40': Object.freeze({
    stage: 'final_table',
    label: 'Final Table ICM',
    format: 'mtt',
    sourceSnapshotChecksum: '540bbd6ff884dc168442b9d9741879215f9ffebef910e098a5d6b12713f3ea8d',
    rawSnapshotBase64: 'eyJjb250cmFjdCI6InNtYXJ0ZXItcG9rZXIuaG9yc2Utc29sdmVyLXYzMS1pY20tc25hcHNob3QudjEiLCJmaWVsZF9zdGFja3NfY2hpcHMiOls0MDAwLDQwMDAsNDUwMCw1MDAwLDU1MDAsNjAwMCw2NTAwXSwiaXBfaW5kZXgiOjEsIm9vcF9pbmRleCI6MCwicGF5b3V0cyI6WzQzLjEyLDI0Ljc2LDE3LjksMTQuMjJdLCJyb290X3BvdF9jaGlwcyI6NTAwLCJ1dGlsaXR5X3VuaXQiOiJwYXlvdXQifQo=',
  }),
  'authored.mtt.inmoney.srp.80': Object.freeze({
    stage: 'in_money',
    label: 'In The Money ICM',
    format: 'mtt',
    sourceSnapshotChecksum: '5802741d5f9d16d2f86da604528b708bdd4c997d9b6aa5e25481dacfe8df8124',
    rawSnapshotBase64: 'eyJjb250cmFjdCI6InNtYXJ0ZXItcG9rZXIuaG9yc2Utc29sdmVyLXYzMS1pY20tc25hcHNob3QudjEiLCJmaWVsZF9zdGFja3NfY2hpcHMiOls4MDAwLDgwMDAsODUwMCw5MDAwXSwiaXBfaW5kZXgiOjEsIm9vcF9pbmRleCI6MCwicGF5b3V0cyI6WzQzLjEyLDI0Ljc2LDE3LjksMTQuMjJdLCJyb290X3BvdF9jaGlwcyI6NTAwLCJ1dGlsaXR5X3VuaXQiOiJwYXlvdXQifQo=',
  }),
  'authored.mtt.ladder.srp.150': Object.freeze({
    stage: 'ladder',
    label: 'Pay Ladder ICM',
    format: 'mtt',
    sourceSnapshotChecksum: '05a789e9bd313d4fb3a4a2818d8dadc6f73b56974e203ace9097180ccc49e791',
    rawSnapshotBase64: 'eyJjb250cmFjdCI6InNtYXJ0ZXItcG9rZXIuaG9yc2Utc29sdmVyLXYzMS1pY20tc25hcHNob3QudjEiLCJmaWVsZF9zdGFja3NfY2hpcHMiOlsxNTAwMCwxODAwMCwxNTUwMCwxNjAwMF0sImlwX2luZGV4IjoxLCJvb3BfaW5kZXgiOjAsInBheW91dHMiOls0My4xMiwyNC43NiwxNy45LDE0LjIyXSwicm9vdF9wb3RfY2hpcHMiOjUwMCwidXRpbGl0eV91bml0IjoicGF5b3V0In0K',
  }),
  'authored.r3.bubble.srp': Object.freeze({
    stage: 'bubble',
    label: 'Bubble ICM',
    format: 'mtt',
    sourceSnapshotChecksum: '1155a8043743185874bfb51817d51ac95131287b7fa506635ae5d07b3d168d7a',
    rawSnapshotBase64: 'ewogICJjb250cmFjdCI6ICJzbWFydGVyLXBva2VyLmhvcnNlLXNvbHZlci12MzEtaWNtLXNuYXBzaG90LnYxIiwKICAiZmllbGRfc3RhY2tzX2NoaXBzIjogWwogICAgNDAwLAogICAgNDAwLAogICAgNTEwLAogICAgMjkwLAogICAgNzMwLAogICAgMzIwLAogICAgNjUwLAogICAgNDcwCiAgXSwKICAiaXBfaW5kZXgiOiAxLAogICJvb3BfaW5kZXgiOiAwLAogICJwYXlvdXRzIjogWwogICAgMjgsCiAgICAyMiwKICAgIDE3LAogICAgMTMsCiAgICA5LAogICAgNywKICAgIDQKICBdLAogICJyb290X3BvdF9jaGlwcyI6IDU1LAogICJ1dGlsaXR5X3VuaXQiOiAicGF5b3V0Igp9Cg==',
  }),
  'authored.r3.final_table.srp': Object.freeze({
    stage: 'final_table',
    label: 'Final Table ICM',
    format: 'mtt',
    sourceSnapshotChecksum: '9cfb4bb5d1c4acb976ad6a94b95d1f24273109fd571ed7e9d8d17a0c0e7bb321',
    rawSnapshotBase64: 'ewogICJjb250cmFjdCI6ICJzbWFydGVyLXBva2VyLmhvcnNlLXNvbHZlci12MzEtaWNtLXNuYXBzaG90LnYxIiwKICAiZmllbGRfc3RhY2tzX2NoaXBzIjogWwogICAgNDAwLAogICAgNDAwLAogICAgNTUwLAogICAgMzMwLAogICAgNjkwLAogICAgMjYwCiAgXSwKICAiaXBfaW5kZXgiOiAxLAogICJvb3BfaW5kZXgiOiAwLAogICJwYXlvdXRzIjogWwogICAgNDgsCiAgICAyOSwKICAgIDE1LAogICAgOAogIF0sCiAgInJvb3RfcG90X2NoaXBzIjogNTUsCiAgInV0aWxpdHlfdW5pdCI6ICJwYXlvdXQiCn0K',
  }),
  'authored.r3.in_money.srp': Object.freeze({
    stage: 'in_money',
    label: 'In The Money ICM',
    format: 'mtt',
    sourceSnapshotChecksum: '2b87ebf398de46634a915fb6f244c3b71a8176c5e7c55831c30a9cb679374837',
    rawSnapshotBase64: 'ewogICJjb250cmFjdCI6ICJzbWFydGVyLXBva2VyLmhvcnNlLXNvbHZlci12MzEtaWNtLXNuYXBzaG90LnYxIiwKICAiZmllbGRfc3RhY2tzX2NoaXBzIjogWwogICAgNDAwLAogICAgNDAwLAogICAgNTkwLAogICAgMzUwLAogICAgNzEwLAogICAgMjcwLAogICAgNjMwLAogICAgNDkwCiAgXSwKICAiaXBfaW5kZXgiOiAxLAogICJvb3BfaW5kZXgiOiAwLAogICJwYXlvdXRzIjogWwogICAgMjksCiAgICAyMSwKICAgIDE2LAogICAgMTIsCiAgICA5LAogICAgNiwKICAgIDQsCiAgICAzCiAgXSwKICAicm9vdF9wb3RfY2hpcHMiOiA1NSwKICAidXRpbGl0eV91bml0IjogInBheW91dCIKfQo=',
  }),
  'authored.r3.ladder.srp': Object.freeze({
    stage: 'ladder',
    label: 'Pay Ladder ICM',
    format: 'mtt',
    sourceSnapshotChecksum: '055431bd1e7bf700b6f0d145a6b83f4ac824af44811c3c9ed12b7a90075d8000',
    rawSnapshotBase64: 'ewogICJjb250cmFjdCI6ICJzbWFydGVyLXBva2VyLmhvcnNlLXNvbHZlci12MzEtaWNtLXNuYXBzaG90LnYxIiwKICAiZmllbGRfc3RhY2tzX2NoaXBzIjogWwogICAgNDAwLAogICAgNDAwLAogICAgNTcwLAogICAgMzcwLAogICAgNzUwLAogICAgMzAwLAogICAgNjcwLAogICAgNDMwCiAgXSwKICAiaXBfaW5kZXgiOiAxLAogICJvb3BfaW5kZXgiOiAwLAogICJwYXlvdXRzIjogWwogICAgNTAsCiAgICAzMSwKICAgIDE5CiAgXSwKICAicm9vdF9wb3RfY2hpcHMiOiA1NSwKICAidXRpbGl0eV91bml0IjogInBheW91dCIKfQo=',
  }),
  'authored.r3.satellite.srp': Object.freeze({
    stage: 'satellite',
    label: 'Satellite ICM',
    format: 'mtt',
    sourceSnapshotChecksum: '3a00d2e1395d27f155c7655f052e386083359fbea41920cabd3c9e99e8f851b1',
    rawSnapshotBase64: 'ewogICJjb250cmFjdCI6ICJzbWFydGVyLXBva2VyLmhvcnNlLXNvbHZlci12MzEtaWNtLXNuYXBzaG90LnYxIiwKICAiZmllbGRfc3RhY2tzX2NoaXBzIjogWwogICAgNDAwLAogICAgNDAwLAogICAgNTMwLAogICAgMzEwLAogICAgNzYwLAogICAgMjgwLAogICAgNjEwLAogICAgNDUwCiAgXSwKICAiaXBfaW5kZXgiOiAxLAogICJvb3BfaW5kZXgiOiAwLAogICJwYXlvdXRzIjogWwogICAgNTAsCiAgICA1MCwKICAgIDUwLAogICAgNTAsCiAgICA1MAogIF0sCiAgInJvb3RfcG90X2NoaXBzIjogNTUsCiAgInV0aWxpdHlfdW5pdCI6ICJwYXlvdXQiCn0K',
  }),
  'authored.r3.spin_ladder.srp': Object.freeze({
    stage: 'spin_ladder',
    label: 'Spin Top-2 Payout ICM',
    format: 'spins',
    sourceSnapshotChecksum: '01290b24222bcbe5343b9ec0e4931f4489c78c0b55d1b2973a6aba3e27828744',
    rawSnapshotBase64: 'ewogICJjb250cmFjdCI6ICJzbWFydGVyLXBva2VyLmhvcnNlLXNvbHZlci12MzEtaWNtLXNuYXBzaG90LnYxIiwKICAiZmllbGRfc3RhY2tzX2NoaXBzIjogWwogICAgMjAwLAogICAgMjAwLAogICAgMzEwCiAgXSwKICAiaXBfaW5kZXgiOiAxLAogICJvb3BfaW5kZXgiOiAwLAogICJwYXlvdXRzIjogWwogICAgNjgsCiAgICAzMgogIF0sCiAgInJvb3RfcG90X2NoaXBzIjogNTUsCiAgInV0aWxpdHlfdW5pdCI6ICJwYXlvdXQiCn0K',
  }),
  'authored.spin.icm.srp.40': Object.freeze({
    stage: 'spin_icm',
    label: 'Spin Jackpot ICM',
    format: 'spins',
    sourceSnapshotChecksum: 'cb856ddaeb91025d6e1e803e49fbac494cdbc806f25cc0bfac92beb20f3e8679',
    rawSnapshotBase64: 'eyJjb250cmFjdCI6InNtYXJ0ZXItcG9rZXIuaG9yc2Utc29sdmVyLXYzMS1pY20tc25hcHNob3QudjEiLCJmaWVsZF9zdGFja3NfY2hpcHMiOls0MDAwLDQwMDAsNDUwMF0sImlwX2luZGV4IjoxLCJvb3BfaW5kZXgiOjAsInBheW91dHMiOls4MCwxMiw4XSwicm9vdF9wb3RfY2hpcHMiOjUwMCwidXRpbGl0eV91bml0IjoicGF5b3V0In0K',
  }),
  'authored.wave9.mtt.bubble.30bb': Object.freeze({
    stage: 'bubble',
    label: 'Wave 9 Bubble ICM (30 BB)',
    format: 'mtt',
    sourceSnapshotChecksum: '021522c4c1ec9305b425c3b6e7c137ce5af5d7937edcdd004389b7634454d8d9',
    rawSnapshotBase64: 'eyJjb250cmFjdCI6InNtYXJ0ZXItcG9rZXIuaG9yc2Utc29sdmVyLXYzMS1pY20tc25hcHNob3QudjEiLCJmaWVsZF9zdGFja3NfY2hpcHMiOlszMDAwLDMwMDAsNDIwMCwxNDAwXSwiaXBfaW5kZXgiOjEsIm9vcF9pbmRleCI6MCwicGF5b3V0cyI6WzUwLDMwLDIwXSwicm9vdF9wb3RfY2hpcHMiOjU1MCwidXRpbGl0eV91bml0IjoicGF5b3V0In0K',
  }),
  'authored.wave9.mtt.finaltable.40bb': Object.freeze({
    stage: 'final_table',
    label: 'Wave 9 Final Table ICM (40 BB)',
    format: 'mtt',
    sourceSnapshotChecksum: 'ea3cfebb26adf66255daaa6c766689b8784f993869cd6370ee2f9e78a937c8a2',
    rawSnapshotBase64: 'eyJjb250cmFjdCI6InNtYXJ0ZXItcG9rZXIuaG9yc2Utc29sdmVyLXYzMS1pY20tc25hcHNob3QudjEiLCJmaWVsZF9zdGFja3NfY2hpcHMiOls0MDAwLDQwMDAsNjIwMCwyODAwLDE5MDAsMTEwMF0sImlwX2luZGV4IjoxLCJvb3BfaW5kZXgiOjAsInBheW91dHMiOlszNSwyMywxNiwxMSw4LjUsNi41XSwicm9vdF9wb3RfY2hpcHMiOjU1MCwidXRpbGl0eV91bml0IjoicGF5b3V0In0K',
  }),
});

function parseVerifiedModel(modelId, entry) {
  const bytes = Buffer.from(entry.rawSnapshotBase64, 'base64');
  const computedChecksum = createHash('sha256').update(bytes).digest('hex');
  if (computedChecksum !== entry.sourceSnapshotChecksum) {
    throw new Error(`ICM snapshot checksum mismatch for ${modelId}`);
  }
  const parsed = JSON.parse(bytes.toString('utf8'));
  return Object.freeze({
    modelId,
    stage: entry.stage,
    label: entry.label,
    format: entry.format,
    sourceSnapshotChecksum: computedChecksum,
    fieldStacksChips: Object.freeze([...parsed.field_stacks_chips]),
    payouts: Object.freeze([...parsed.payouts]),
    ipIndex: parsed.ip_index,
    oopIndex: parsed.oop_index,
    rootPotChips: parsed.root_pot_chips,
    utilityUnit: parsed.utility_unit,
    playersRemaining: parsed.field_stacks_chips.length,
    handForHand: entry.stage === 'bubble' || entry.stage === 'satellite',
  });
}

export const PIO_V31_VERIFIED_ICM_MODELS = Object.freeze(
  Object.fromEntries(
    Object.entries(RAW_ICM_MODELS).map(([modelId, entry]) => [modelId, parseVerifiedModel(modelId, entry)]),
  ),
);

/**
 * Resolve and cryptographically verify the ICM snapshot referenced by a V31
 * `solved_spots_gold` row. Returns null (fail-closed) if the model is unknown,
 * its SHA-256 snapshot checksum does not match the row, or its root pot /
 * effective stacks disagree with the node's public state.
 */
export function resolveVerifiedPioV31IcmModel(icmModel, rootPotChips, rootBehindChips) {
  if (!icmModel || typeof icmModel !== 'object') return null;
  const modelId = String(icmModel.model_id || '').trim();
  const rowChecksum = String(icmModel.source_snapshot_checksum || '').trim().toLowerCase();
  const verified = PIO_V31_VERIFIED_ICM_MODELS[modelId];
  if (!verified) return null;
  if (!rowChecksum || rowChecksum !== verified.sourceSnapshotChecksum) return null;
  if (Number(rootPotChips) !== verified.rootPotChips) return null;
  if (!Array.isArray(rootBehindChips) || rootBehindChips.length !== 2) return null;
  const oopSnap = verified.fieldStacksChips[verified.oopIndex];
  const ipSnap = verified.fieldStacksChips[verified.ipIndex];
  const rowEffective = Math.min(Number(rootBehindChips[0]), Number(rootBehindChips[1]));
  const snapEffective = Math.min(oopSnap, ipSnap);
  if (!Number.isSafeInteger(rowEffective) || rowEffective !== snapEffective) return null;
  if (Number(icmModel.oop_stack_chips) !== oopSnap || Number(icmModel.ip_stack_chips) !== ipSnap) return null;
  return verified;
}
