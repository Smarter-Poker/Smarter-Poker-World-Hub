import { TextDecoder } from 'node:util';

import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import {
  decodeV31IngressSecret,
  parseV31IngressJson,
  V31_INGRESS_MAX_BODY_BYTES,
  v31IngressDatabaseFailureStatus,
  v31IngressEnvelopeIsValid,
  verifyV31IngressRequest,
  v31FeatureContractVersion,
  v31IsPublic215FeatureContract,
  v31PolicyExportSchema,
  v31Public215BuildEnvelopeIsValid,
  v31ServingContextIsValid,
  v31SplitServingArtifact,
  v31Public215FreezeEnvelopeIsValid,
  v31Public215PhysicsPayloadIsValid,
  v31Public215ApprovedPhysicsPreparation,
  v31Public215HeldoutPhysicsPayloadIsValid,
  v31Public215FrozenHeldoutPreparation,
  v31Public215HeldoutPhysicsReceiptIsValid,
  v31FeatureContractVersionV3,
  v31RegistrationCellContract,
} from '../../../src/lib/horses/solverV31IngressAuth.mjs';
import { createClient } from '../../../src/lib/supabaseServerClient';

export const config = { api: { bodyParser: false }, maxDuration: 300 };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const PRINCIPALS = new Set(['M1', 'M2', 'COMPACTOR']);
const DB_TIMEOUT_MS = 20_000;
const LONG_DB_TIMEOUT_MS = 270_000;
let _supabase = null;

function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('V31 gateway database authority is unavailable');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

function firstHeader(req, name) {
  const value = req.headers?.[name];
  return Array.isArray(value) ? value[0] : String(value || '');
}

// One artifact, one certified v4 ingest. A serving context (preflop line, root
// ranges, achieved exploitability, ICM payouts and stacks) travels beside the
// node, is checked against that node, and is split off BEFORE the existing
// ingest call, so the v4 artifact the database validates is byte-for-byte what
// it always was. The context is recorded FIRST, keyed by the artifact's
// deterministic row id: a database that cannot record it (the migration is not
// installed) therefore refuses before any source row is written, and a row is
// never left in the warehouse without the context its manifest promised.
// Both calls are idempotent, so a worker retry is safe. A context whose
// artifact the ingest then refuses stays an unreferenced row that no reader
// joins to. An artifact without the key takes exactly the old path.
async function ingestSourceArtifact(supabase, principal, payload, provenance) {
  const { artifact, servingContext } = v31SplitServingArtifact(payload.artifact);
  if (servingContext !== null) {
    if (!v31ServingContextIsValid(servingContext, artifact, provenance)) {
      throw new GatewayError('Artifact serving context is invalid', 409);
    }
    const recorded = await rpc(supabase, 'fn_gto_v31_record_serving_context', {
      p_dataset_id: payload.dataset_id,
      p_machine_id: principal,
      p_source_row_id: artifact.id,
      p_serving_context: servingContext,
    });
    if (recorded?.source_row_id !== artifact.id) {
      throw new GatewayError('Serving context was not recorded for this artifact', 502);
    }
  }
  return rpc(supabase, 'fn_gto_v31_ingest_source_artifact', {
    p_dataset_id: payload.dataset_id,
    p_machine_id: principal,
    p_artifact: artifact,
  });
}

class GatewayError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

async function readRawBody(req) {
  const declared = Number(firstHeader(req, 'content-length') || 0);
  if (Number.isFinite(declared) && declared > V31_INGRESS_MAX_BODY_BYTES) {
    throw new GatewayError('Request body is too large', 413);
  }
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > V31_INGRESS_MAX_BODY_BYTES) {
      throw new GatewayError('Request body is too large', 413);
    }
    return req.body;
  }
  if (req.body !== undefined && req.body !== null) {
    throw new GatewayError('Raw JSON request body required');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += part.length;
    if (bytes > V31_INGRESS_MAX_BODY_BYTES) {
      throw new GatewayError('Request body is too large', 413);
    }
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}

function exactKeys(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const actual = Object.keys(value);
  return actual.length === keys.length
    && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function validDatasetId(value) {
  return typeof value === 'string' && UUID.test(value);
}

async function bounded(query, timeoutMs = DB_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    if (typeof query?.abortSignal !== 'function') {
      throw new Error('Database request does not support cancellation');
    }
    return await query.abortSignal(controller.signal);
  } finally {
    clearTimeout(timeout);
  }
}

async function rpc(supabase, name, args, timeoutMs = DB_TIMEOUT_MS) {
  let response;
  try {
    response = await bounded(supabase.rpc(name, args), timeoutMs);
  } catch (error) {
    const timedOut = error?.name === 'AbortError' || error?.code === 'ABORT_ERR';
    throw new GatewayError(
      timedOut ? 'V31 database request timed out' : 'V31 database request failed',
      timedOut ? 504 : 503,
    );
  }
  const { data, error, status } = response;
  if (error) {
    throw new GatewayError(
      String(error.message || 'V31 database operation failed'),
      v31IngressDatabaseFailureStatus(error, status),
    );
  }
  return data;
}

function contractMatches(contract, provenance) {
  if (!contract || contract.contract !== 'smarter-poker.gto-v31-worker-contract.v1') return false;
  if (!v31FeatureContractVersion(contract)
      || v31FeatureContractVersion(contract) !== v31FeatureContractVersion(provenance)
      || !v31PolicyExportSchema(contract)
      || v31PolicyExportSchema(contract) !== v31PolicyExportSchema(provenance)) return false;
  const fields = [
    'dataset_key',
    'solver_version',
    'solver_binary_checksum',
    'pipeline_commit',
    'pipeline_bundle_checksum',
    'manifest_version',
    'manifest_checksum',
    'range_bundle_checksum',
    'source_combo_order_checksum',
    'icm_model_checksum',
    'input_bundle_checksum',
  ];
  return fields.every((field) => (
    typeof contract[field] === 'string'
      && typeof provenance[field] === 'string'
      && contract[field] === provenance[field]
  ))
    && contract.input_approval_status === 'approved';
}

// Cell contract v3 (dormant): both sides must declare hist215-v3; every other
// identity field is compared by the unchanged contractMatches.
function contractMatchesV3(contract, provenance) {
  const asKnown = (value) => ({ ...value, feature_contract_version: 'holdem-public-hist215-v2' });
  return Boolean(contract) && Boolean(provenance)
    && v31FeatureContractVersionV3(contract) === 'holdem-public-hist215-v3'
    && v31FeatureContractVersionV3(provenance) === 'holdem-public-hist215-v3'
    && contractMatches(asKnown(contract), asKnown(provenance));
}

async function readContract(supabase, provenance) {
  const contract = await rpc(supabase, 'fn_gto_v31_worker_contract', {
    p_dataset_key: provenance.dataset_key,
  });
  if (!contractMatches(contract, provenance)) {
    throw new GatewayError('Dataset contract is absent, revoked, or does not match this build', 409);
  }
  return contract;
}

function workerHeartbeat(envelope) {
  const { payload, provenance, principal } = envelope;
  const keys = [
    'run_id', 'sequence', 'phase_id', 'state', 'rows_planned', 'rows_done',
    'rows_written', 'invalid_rows', 'last_artifact_id', 'last_artifact_checksum',
    'error_detail',
  ];
  if (!exactKeys(payload, keys) || !validDatasetId(payload.run_id)) {
    throw new GatewayError('Worker heartbeat payload is invalid');
  }
  return {
    contract: 'smarter-poker.solver-worker-heartbeat.v1',
    machine_id: principal,
    ...payload,
    solver_version: provenance.solver_version,
    solver_binary_checksum: provenance.solver_binary_checksum,
    pipeline_commit: provenance.pipeline_commit,
    pipeline_bundle_checksum: provenance.pipeline_bundle_checksum,
    manifest_version: provenance.manifest_version,
    manifest_checksum: provenance.manifest_checksum,
    range_bundle_checksum: provenance.range_bundle_checksum,
    source_combo_order_checksum: provenance.source_combo_order_checksum,
  };
}

function compactHeartbeat(envelope) {
  const { payload, provenance } = envelope;
  const keys = [
    'run_id', 'sequence', 'state', 'source_rows', 'receipt_rows', 'cells',
    'invalid_rows', 'source_max_at', 'compacted_through', 'dataset_checksum',
    'error_detail',
  ];
  if (!exactKeys(payload, keys) || !validDatasetId(payload.run_id)) {
    throw new GatewayError('Compact heartbeat payload is invalid');
  }
  return {
    contract: 'smarter-poker.solver-compact-heartbeat.v1',
    ...payload,
    dataset_key: provenance.dataset_key,
    pipeline_commit: provenance.pipeline_commit,
    pipeline_bundle_checksum: provenance.pipeline_bundle_checksum,
    manifest_version: provenance.manifest_version,
    manifest_checksum: provenance.manifest_checksum,
    range_bundle_checksum: provenance.range_bundle_checksum,
  };
}

/**
 * The registration's cell contract for a dataset key, read before any write.
 * Any failure (database authority unavailable, function not installed, timeout,
 * malformed reply) is "not v3", so the caller answers with today's refusal.
 */
async function registrationCellContract(datasetKey) {
  try {
    const reply = await rpc(getSupabase(), 'fn_gto_v31_registration_cell_contract', { p_dataset_key: datasetKey });
    return v31RegistrationCellContract(reply, datasetKey);
  } catch {
    return null;
  }
}

/**
 * CELL CONTRACT v3 DISPATCH (FLOP-5 D6, dormant). Reached only when the envelope
 * is valid solely under v3 (a hist215-v3 provenance) and the database answered,
 * before the nonce was claimed, that this dataset key's round registration
 * declares cell contract v3. Each V31 operation is then admitted with the rules
 * of the same operation in the v2 dispatch below and the v3 validators, and
 * only while the registration is linked to this dataset (register_dataset: not
 * yet linked to any other). PostgreSQL still owns every registration, source,
 * cell, model, physics and seal check. The v2 dispatch is unchanged.
 */
async function dispatchV3(supabase, envelope) {
  const { operation, payload, provenance, principal } = envelope;
  const has = (key) => Object.prototype.hasOwnProperty.call(payload, key);
  const linkedRegistration = async (datasetId) => {
    const registration = await rpc(supabase, 'fn_gto_v31_registration_cell_contract', { p_dataset_key: provenance.dataset_key });
    if (v31RegistrationCellContract(registration, provenance.dataset_key) !== 'v3' || registration.dataset_id !== datasetId) {
      throw new GatewayError('No cell contract v3 registration is linked to this dataset', 409);
    }
  };
  if (operation === 'register_dataset') {
    if (!exactKeys(payload, ['input_bundle_id', 'declared_coverage', 'quality_gates'])
        || !validDatasetId(payload.input_bundle_id)
        || !Array.isArray(payload.declared_coverage)
        || !payload.quality_gates
        || typeof payload.quality_gates !== 'object'
        || Array.isArray(payload.quality_gates)) {
      throw new GatewayError('Dataset registration payload is invalid');
    }
    const existing = await rpc(supabase, 'fn_gto_v31_worker_contract', { p_dataset_key: provenance.dataset_key });
    await linkedRegistration(existing ? existing.dataset_id : null);
    if (existing) {
      if (!contractMatchesV3(existing, provenance)) {
        throw new GatewayError('Dataset key already belongs to another build', 409);
      }
      return { dataset_id: existing.dataset_id, state: existing.state, idempotent: true };
    }
    const datasetId = await rpc(supabase, 'fn_gto_v31_register_dataset', {
      p_dataset: {
        policy_export_schema: provenance.policy_export_schema,
        feature_contract_version: provenance.feature_contract_version,
        dataset_key: provenance.dataset_key,
        solver_version: provenance.solver_version,
        solver_binary_checksum: provenance.solver_binary_checksum,
        pipeline_commit: provenance.pipeline_commit,
        pipeline_bundle_checksum: provenance.pipeline_bundle_checksum,
        manifest_version: provenance.manifest_version,
        manifest_checksum: provenance.manifest_checksum,
        source_combo_order_checksum: provenance.source_combo_order_checksum,
        range_bundle_checksum: provenance.range_bundle_checksum,
        icm_model_checksum: provenance.icm_model_checksum,
        input_bundle_id: payload.input_bundle_id,
        input_bundle_checksum: provenance.input_bundle_checksum,
        machine_ids: ['M1', 'M2'],
        declared_coverage: payload.declared_coverage,
        quality_gates: payload.quality_gates,
      },
    });
    return { dataset_id: datasetId, state: 'building', idempotent: false };
  }
  const contract = await rpc(supabase, 'fn_gto_v31_worker_contract', { p_dataset_key: provenance.dataset_key });
  if (!contractMatchesV3(contract, provenance)) {
    throw new GatewayError('Dataset contract is absent, revoked, or does not match this build', 409);
  }
  await linkedRegistration(contract.dataset_id);
  if (operation === 'dataset_contract') {
    if (!exactKeys(payload, [])) throw new GatewayError('Dataset contract payload is invalid');
    return contract;
  }
  if (operation === 'model_freeze_authority') {
    if (!['M2', 'COMPACTOR'].includes(principal) || !exactKeys(payload, ['dataset_id'])
        || payload.dataset_id !== contract.dataset_id || contract.state !== 'building') {
      throw new GatewayError('Model freeze authority is unavailable for this contract', 409);
    }
    return rpc(supabase, 'fn_gto_v31_model_freeze_authority', { p_dataset_id: payload.dataset_id });
  }
  if (operation === 'worker_heartbeat') {
    if (!['M1', 'M2'].includes(principal) || !contract.machine_ids?.includes(principal)) {
      throw new GatewayError('Worker is not declared for this dataset', 403);
    }
    return rpc(supabase, 'fn_solver_worker_heartbeat', { p_heartbeat: workerHeartbeat(envelope) });
  }
  if (operation === 'ingest_artifact') {
    if (!['M1', 'M2'].includes(principal)
        || !exactKeys(payload, ['dataset_id', 'artifact'])
        || payload.dataset_id !== contract.dataset_id
        || contract.state !== 'building') {
      throw new GatewayError('Artifact ingestion is not authorized for this dataset', 409);
    }
    // A hist215-v3 dataset is a public215 dataset: M2 carries the blind selection opening, M1 never.
    if (principal === 'M2' ? (typeof payload.artifact?.selection_seed !== 'string' || !/^[0-9a-f]{64}$/.test(payload.artifact.selection_seed))
      : Object.prototype.hasOwnProperty.call(payload.artifact || {}, 'selection_seed')) {
      throw new GatewayError('Artifact selection authority is invalid', 409);
    }
    return ingestSourceArtifact(supabase, principal, payload, provenance);
  }
  if (principal !== 'COMPACTOR') throw new GatewayError('Compactor authority required', 403);
  if (operation === 'freeze_model' && has('physics_board')) {
    if (!v31Public215PhysicsPayloadIsValid(payload, contract, 'v3')) {
      throw new GatewayError('Approved private physics payload is invalid', 409);
    }
    const rows = await rpc(supabase, 'fn_gto_v31_model_preparations', {
      p_dataset_id: contract.dataset_id, p_offset: payload.preparation_offset, p_limit: 1,
    });
    const selected = v31Public215ApprovedPhysicsPreparation(payload, contract, rows, 'v3');
    if (!selected) throw new GatewayError('Approved private physics binding is invalid', 409);
    const auditKey = await rpc(supabase, 'fn_gto_v31_prepare_public_physics', {
      p_dataset_id: contract.dataset_id, p_cell_key_checksum: selected.cell_key_checksum,
      p_board: payload.physics_board.match(/../g),
    }, LONG_DB_TIMEOUT_MS);
    if (typeof auditKey !== 'string' || !/^[0-9a-f]{64}$/.test(auditKey) || auditKey === '0'.repeat(64)) {
      throw new GatewayError('Private physics audit receipt is invalid', 503);
    }
    return { format: 'public215_prepared_physics_v1', dataset_id: contract.dataset_id,
      context: payload.context.context, cell_key_checksum: selected.cell_key_checksum,
      model_checksum: selected.model_checksum, template_checksum: selected.template_checksum,
      board: payload.physics_board, audit_key: auditKey };
  }
  if (operation === 'freeze_model' && has('heldout_board_offset')) {
    if (!v31Public215HeldoutPhysicsPayloadIsValid(payload, contract, 'v3')) {
      throw new GatewayError('Heldout physics payload is invalid', 409);
    }
    const rows = await rpc(supabase, 'fn_gto_v31_model_preparations', {
      p_dataset_id: contract.dataset_id, p_offset: payload.preparation_offset, p_limit: 1,
    });
    const selected = v31Public215FrozenHeldoutPreparation(payload, contract, rows, 'v3');
    if (!selected) throw new GatewayError('Frozen heldout physics binding is invalid', 409);
    const receipt = await rpc(supabase, 'fn_gto_v31_prepare_heldout_public_physics', {
      p_dataset_id: contract.dataset_id, p_cell_key_checksum: selected.cell_key_checksum,
      p_model_checksum: selected.model_checksum,
      p_model_build_receipt_checksum: selected.model_build_receipt_checksum,
      p_board_offset: payload.heldout_board_offset,
    }, LONG_DB_TIMEOUT_MS);
    if (!v31Public215HeldoutPhysicsReceiptIsValid(receipt, payload, selected)) {
      throw new GatewayError('Heldout physics audit receipt is invalid', 503);
    }
    return receipt;
  }
  if (['build_cell', 'prepare_model', 'freeze_model'].includes(operation)) {
    if (!exactKeys(payload, ['dataset_id', 'context']) || payload.dataset_id !== contract.dataset_id
        || contract.state !== 'building'
        || !(operation === 'build_cell'
          ? v31Public215BuildEnvelopeIsValid(payload.context, contract.dataset_id, true, 'v3')
          : operation === 'prepare_model'
            ? v31Public215BuildEnvelopeIsValid(payload.context, contract.dataset_id, false, 'v3')
            : v31Public215FreezeEnvelopeIsValid(payload.context, contract.dataset_id, 'v3'))) {
      throw new GatewayError('Cell contract v3 envelope is invalid', 409);
    }
    if (operation === 'build_cell') {
      const cellChecksum = await rpc(supabase, 'fn_gto_v31_build_cell',
        { p_dataset_id: payload.dataset_id, p_context: payload.context }, LONG_DB_TIMEOUT_MS);
      return { cell_key_checksum: cellChecksum };
    }
    return rpc(supabase, operation === 'prepare_model' ? 'fn_gto_v31_prepare_model' : 'fn_gto_v31_freeze_model',
      { p_dataset_id: payload.dataset_id, ...(operation === 'prepare_model' ? { p_program: payload.context } : { p_freeze: payload.context }) },
      LONG_DB_TIMEOUT_MS);
  }
  if (operation === 'seal_dataset' && has('phase')) {
    // The v2 rules, with the offset bounded by this dataset's declared cells
    // (the v2 dispatch's 107 is the R8 coverage); SQL selects and checks the cell.
    const keys = ['dataset_id', 'phase', 'preparation_offset', 'cell_key_checksum',
      'model_checksum', 'template_checksum', 'training_provenance_checksum', 'model_build_receipt_checksum'];
    const hex = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value) && value !== '0'.repeat(64);
    if (!exactKeys(payload, keys)
        || !['prepare_cell', 'preparation_status'].includes(payload.phase)
        || payload.dataset_id !== contract.dataset_id || contract.state !== 'building'
        || !Number.isSafeInteger(contract.declared_cells) || contract.declared_cells <= 0
        || !Number.isSafeInteger(payload.preparation_offset)
        || Object.is(payload.preparation_offset, -0) || payload.preparation_offset < 0
        || payload.preparation_offset >= contract.declared_cells
        || !keys.filter(k => k.endsWith('checksum')).every(k => hex(payload[k]))) {
      throw new GatewayError('Preseal cell phase is not authorized', 409);
    }
    const value = await rpc(supabase,
      payload.phase === 'prepare_cell' ? 'fn_gto_v31_prepare_seal_cell' : 'fn_gto_v31_seal_cell_preparation_status',
      { p_dataset_id: payload.dataset_id, p_cell_key_checksum: payload.cell_key_checksum }, LONG_DB_TIMEOUT_MS);
    const replyKeys = ['format', 'dataset_id', 'preparation_offset', 'cell_key_checksum', 'model_checksum',
      'template_checksum', 'training_provenance_checksum', 'model_build_receipt_checksum',
      'receipt_checksum', 'qualification_fingerprint', 'status'];
    if (!exactKeys(value, replyKeys) || value.format !== 'public215_preseal_cell_v1'
        || value.dataset_id !== payload.dataset_id || value.preparation_offset !== payload.preparation_offset
        || !keys.filter(k => k.endsWith('checksum')).every(k => value[k] === payload[k])
        || !(payload.phase === 'prepare_cell' ? value.status === 'prepared' : ['prepared', 'missing', 'stale'].includes(value.status))
        || !hex(value.qualification_fingerprint)
        || !(value.status === 'missing' ? value.receipt_checksum === null : hex(value.receipt_checksum))) {
      throw new GatewayError('Preseal cell receipt differs', 409);
    }
    return value;
  }
  if (operation === 'seal_dataset') {
    if (!exactKeys(payload, ['dataset_id']) || payload.dataset_id !== contract.dataset_id) {
      throw new GatewayError('Dataset seal is not authorized in this state', 409);
    }
    if (contract.state !== 'building') {
      if (['evaluating', 'candidate', 'active'].includes(contract.state)
          && typeof contract.dataset_checksum === 'string') {
        return { dataset_checksum: contract.dataset_checksum, idempotent: true };
      }
      throw new GatewayError('Dataset seal is not authorized in this state', 409);
    }
    const datasetChecksum = await rpc(supabase, 'fn_gto_v31_seal_build', { p_dataset_id: payload.dataset_id }, LONG_DB_TIMEOUT_MS);
    return { dataset_checksum: datasetChecksum, idempotent: false };
  }
  if (operation === 'compact_heartbeat') {
    return rpc(supabase, 'fn_solver_compact_heartbeat', { p_heartbeat: compactHeartbeat(envelope) });
  }
  if (operation === 'certification_status') {
    if (!exactKeys(payload, ['dataset_id'])
        || (payload.dataset_id !== null && payload.dataset_id !== contract.dataset_id)) {
      throw new GatewayError('Certification status payload is invalid');
    }
    return rpc(supabase, 'ca_gto_v31_certification_status', { p_dataset_id: payload.dataset_id });
  }
  throw new GatewayError('This operation is not admitted under cell contract v3', 409);
}

async function dispatch(supabase, envelope) {
  const { operation, payload, provenance, principal } = envelope;
  if (operation === 'register_dataset') {
    if (!exactKeys(payload, ['input_bundle_id', 'declared_coverage', 'quality_gates'])
        || !validDatasetId(payload.input_bundle_id)
        || !Array.isArray(payload.declared_coverage)
        || !payload.quality_gates
        || typeof payload.quality_gates !== 'object'
        || Array.isArray(payload.quality_gates)) {
      throw new GatewayError('Dataset registration payload is invalid');
    }
    const existing = await rpc(supabase, 'fn_gto_v31_worker_contract', {
      p_dataset_key: provenance.dataset_key,
    });
    if (existing) {
      if (!contractMatches(existing, provenance)) {
        throw new GatewayError('Dataset key already belongs to another build', 409);
      }
      return { dataset_id: existing.dataset_id, state: existing.state, idempotent: true };
    }
    const datasetId = await rpc(supabase, 'fn_gto_v31_register_dataset', {
      p_dataset: {
        ...(Object.prototype.hasOwnProperty.call(provenance, 'policy_export_schema')
          ? { policy_export_schema: provenance.policy_export_schema } : {}),
        ...(Object.prototype.hasOwnProperty.call(provenance, 'feature_contract_version')
          ? { feature_contract_version: provenance.feature_contract_version } : {}),
        dataset_key: provenance.dataset_key,
        solver_version: provenance.solver_version,
        solver_binary_checksum: provenance.solver_binary_checksum,
        pipeline_commit: provenance.pipeline_commit,
        pipeline_bundle_checksum: provenance.pipeline_bundle_checksum,
        manifest_version: provenance.manifest_version,
        manifest_checksum: provenance.manifest_checksum,
        source_combo_order_checksum: provenance.source_combo_order_checksum,
        range_bundle_checksum: provenance.range_bundle_checksum,
        icm_model_checksum: provenance.icm_model_checksum,
        input_bundle_id: payload.input_bundle_id,
        input_bundle_checksum: provenance.input_bundle_checksum,
        machine_ids: ['M1', 'M2'],
        declared_coverage: payload.declared_coverage,
        quality_gates: payload.quality_gates,
      },
    });
    return { dataset_id: datasetId, state: 'building', idempotent: false };
  }

  const contract = await readContract(supabase, provenance);
  if (operation === 'dataset_contract') {
    if (!exactKeys(payload, [])) throw new GatewayError('Dataset contract payload is invalid');
    return contract;
  }
  if (operation === 'model_freeze_authority') {
    if (!['M2','COMPACTOR'].includes(principal) || !exactKeys(payload,['dataset_id'])
        || payload.dataset_id !== contract.dataset_id || contract.state !== 'building'
        || !v31IsPublic215FeatureContract(v31FeatureContractVersion(contract))) {
      throw new GatewayError('Model freeze authority is unavailable for this contract',409);
    }
    return rpc(supabase,'fn_gto_v31_model_freeze_authority',{p_dataset_id:payload.dataset_id});
  }
  if (operation === 'worker_heartbeat') {
    if (!['M1', 'M2'].includes(principal) || !contract.machine_ids?.includes(principal)) {
      throw new GatewayError('Worker is not declared for this dataset', 403);
    }
    return rpc(supabase, 'fn_solver_worker_heartbeat', {
      p_heartbeat: workerHeartbeat(envelope),
    });
  }
  if (operation === 'ingest_artifact') {
    if (!['M1', 'M2'].includes(principal)
        || !exactKeys(payload, ['dataset_id', 'artifact'])
        || payload.dataset_id !== contract.dataset_id
        || contract.state !== 'building') {
      throw new GatewayError('Artifact ingestion is not authorized for this dataset', 409);
    }
    const selectedM2 = principal === 'M2' && v31IsPublic215FeatureContract(v31FeatureContractVersion(contract));
    if (selectedM2 ? (typeof payload.artifact?.selection_seed !== 'string' || !/^[0-9a-f]{64}$/.test(payload.artifact.selection_seed))
      : Object.prototype.hasOwnProperty.call(payload.artifact || {}, 'selection_seed')) {
      throw new GatewayError('Artifact selection authority is invalid', 409);
    }
    return ingestSourceArtifact(supabase, principal, payload, provenance);
  }
  if (principal !== 'COMPACTOR') throw new GatewayError('Compactor authority required', 403);
  if (operation === 'freeze_model' && Object.prototype.hasOwnProperty.call(payload, 'physics_board')) {
    if (!v31Public215PhysicsPayloadIsValid(payload, contract)) {
      throw new GatewayError('Approved private physics payload is invalid', 409);
    }
    const rows = await rpc(supabase, 'fn_gto_v31_model_preparations', {
      p_dataset_id: contract.dataset_id, p_offset: payload.preparation_offset, p_limit: 1,
    });
    const selected = v31Public215ApprovedPhysicsPreparation(payload, contract, rows);
    if (!selected) throw new GatewayError('Approved private physics binding is invalid', 409);
    const auditKey = await rpc(supabase, 'fn_gto_v31_prepare_public_physics', {
      p_dataset_id: contract.dataset_id, p_cell_key_checksum: selected.cell_key_checksum,
      p_board: payload.physics_board.match(/../g),
    }, LONG_DB_TIMEOUT_MS);
    if (typeof auditKey !== 'string' || !/^[0-9a-f]{64}$/.test(auditKey) || auditKey === '0'.repeat(64)) {
      throw new GatewayError('Private physics audit receipt is invalid', 503);
    }
    return {format: 'public215_prepared_physics_v1', dataset_id: contract.dataset_id,
      context: payload.context.context, cell_key_checksum: selected.cell_key_checksum,
      model_checksum: selected.model_checksum, template_checksum: selected.template_checksum,
      board: payload.physics_board, audit_key: auditKey};
  }
  if (operation === 'freeze_model' && Object.prototype.hasOwnProperty.call(payload, 'heldout_board_offset')) {
    if (!v31Public215HeldoutPhysicsPayloadIsValid(payload, contract)) {
      throw new GatewayError('Heldout physics payload is invalid', 409);
    }
    const rows = await rpc(supabase, 'fn_gto_v31_model_preparations', {
      p_dataset_id: contract.dataset_id, p_offset: payload.preparation_offset, p_limit: 1,
    });
    const selected = v31Public215FrozenHeldoutPreparation(payload, contract, rows);
    if (!selected) throw new GatewayError('Frozen heldout physics binding is invalid', 409);
    const receipt = await rpc(supabase, 'fn_gto_v31_prepare_heldout_public_physics', {
      p_dataset_id: contract.dataset_id, p_cell_key_checksum: selected.cell_key_checksum,
      p_model_checksum: selected.model_checksum,
      p_model_build_receipt_checksum: selected.model_build_receipt_checksum,
      p_board_offset: payload.heldout_board_offset,
    }, LONG_DB_TIMEOUT_MS);
    if (!v31Public215HeldoutPhysicsReceiptIsValid(receipt, payload, selected)) {
      throw new GatewayError('Heldout physics audit receipt is invalid', 503);
    }
    return receipt;
  }
  if (operation === 'prepare_model' || operation === 'freeze_model') {
    if (!exactKeys(payload,['dataset_id','context']) || payload.dataset_id!==contract.dataset_id
        || contract.state!=='building' || !v31IsPublic215FeatureContract(v31FeatureContractVersion(contract))
        || !(operation==='prepare_model'
          ? v31Public215BuildEnvelopeIsValid(payload.context,contract.dataset_id,false)
          : v31Public215FreezeEnvelopeIsValid(payload.context,contract.dataset_id))) {
      throw new GatewayError('Private model preparation or freeze envelope is invalid',409);
    }
    return rpc(supabase,operation==='prepare_model'?'fn_gto_v31_prepare_model':'fn_gto_v31_freeze_model',
      {p_dataset_id:payload.dataset_id,...(operation==='prepare_model'?{p_program:payload.context}:{p_freeze:payload.context})},LONG_DB_TIMEOUT_MS);
  }
  if (operation === 'build_cell') {
    if (v31IsPublic215FeatureContract(v31FeatureContractVersion(contract))
        ? !v31Public215BuildEnvelopeIsValid(payload.context, contract.dataset_id)
        : payload.context?.policy_representation !== undefined) {
      throw new GatewayError('Compact-cell representation envelope is invalid', 409);
    }
    if (!exactKeys(payload, ['dataset_id', 'context'])
        || payload.dataset_id !== contract.dataset_id
        || contract.state !== 'building') {
      throw new GatewayError('Compact-cell build is not authorized for this dataset', 409);
    }
    const cellChecksum = await rpc(
      supabase,
      'fn_gto_v31_build_cell',
      { p_dataset_id: payload.dataset_id, p_context: payload.context },
      LONG_DB_TIMEOUT_MS
    );
    return { cell_key_checksum: cellChecksum };
  }
  if (operation === 'seal_dataset' && Object.prototype.hasOwnProperty.call(payload, 'phase')) {
    const keys = ['dataset_id','phase','preparation_offset','cell_key_checksum',
      'model_checksum','template_checksum','training_provenance_checksum','model_build_receipt_checksum'];
    if (principal !== 'COMPACTOR' || !exactKeys(payload, keys)
        || !['prepare_cell','preparation_status'].includes(payload.phase)
        || payload.dataset_id !== contract.dataset_id || contract.state !== 'building'
        || !v31IsPublic215FeatureContract(v31FeatureContractVersion(contract))
        || !Number.isSafeInteger(payload.preparation_offset)
        || Object.is(payload.preparation_offset, -0) || payload.preparation_offset < 0 || payload.preparation_offset >= 107
        || !keys.filter(k=>k.endsWith('checksum')).every(k=>
          typeof payload[k] === 'string' && /^[0-9a-f]{64}$/.test(payload[k]) && payload[k] !== '0'.repeat(64))) {
      throw new GatewayError('Preseal cell phase is not authorized',409);
    }
    // Preparation/status RPC must select and validate actual approved frozen cell,
    // exact canonical ordinal and four hashes server-side, not trust caller fields.
    const value = await rpc(supabase,
      payload.phase === 'prepare_cell' ? 'fn_gto_v31_prepare_seal_cell' : 'fn_gto_v31_seal_cell_preparation_status',
      {p_dataset_id:payload.dataset_id,p_cell_key_checksum:payload.cell_key_checksum},LONG_DB_TIMEOUT_MS);
    const replyKeys=['format','dataset_id','preparation_offset','cell_key_checksum','model_checksum',
      'template_checksum','training_provenance_checksum','model_build_receipt_checksum',
      'receipt_checksum','qualification_fingerprint','status'];
    if (!exactKeys(value,replyKeys) || value.format !== 'public215_preseal_cell_v1'
        || value.dataset_id !== payload.dataset_id || value.preparation_offset !== payload.preparation_offset
        || !keys.filter(k=>k.endsWith('checksum')).every(k=>value[k]===payload[k])
        || !(payload.phase === 'prepare_cell' ? value.status === 'prepared' : ['prepared','missing','stale'].includes(value.status))
        || !(typeof value.qualification_fingerprint === 'string' && /^[0-9a-f]{64}$/.test(value.qualification_fingerprint) && value.qualification_fingerprint !== '0'.repeat(64))
        || !(value.status === 'missing' ? value.receipt_checksum === null :
          typeof value.receipt_checksum === 'string' && /^[0-9a-f]{64}$/.test(value.receipt_checksum) && value.receipt_checksum !== '0'.repeat(64))) {
      throw new GatewayError('Preseal cell receipt differs',409);
    }
    return value;
  }
  if (operation === 'seal_dataset') {
    if (!exactKeys(payload, ['dataset_id'])
        || payload.dataset_id !== contract.dataset_id) {
      throw new GatewayError('Dataset seal is not authorized in this state', 409);
    }
    if (contract.state !== 'building') {
      if (['evaluating', 'candidate', 'active'].includes(contract.state)
          && typeof contract.dataset_checksum === 'string') {
        return { dataset_checksum: contract.dataset_checksum, idempotent: true };
      }
      throw new GatewayError('Dataset seal is not authorized in this state', 409);
    }
    const datasetChecksum = await rpc(
      supabase,
      'fn_gto_v31_seal_build',
      { p_dataset_id: payload.dataset_id },
      LONG_DB_TIMEOUT_MS
    );
    return { dataset_checksum: datasetChecksum, idempotent: false };
  }
  if (operation === 'compact_heartbeat') {
    return rpc(supabase, 'fn_solver_compact_heartbeat', {
      p_heartbeat: compactHeartbeat(envelope),
    });
  }
  if (operation === 'certification_status') {
    if (!exactKeys(payload, ['dataset_id'])
        || (payload.dataset_id !== null && payload.dataset_id !== contract.dataset_id)) {
      throw new GatewayError('Certification status payload is invalid');
    }
    return rpc(supabase, 'ca_gto_v31_certification_status', {
      p_dataset_id: payload.dataset_id,
    });
  }
  throw new GatewayError('Unsupported V31 operation');
}

export default async function handler(req, res) {
  let authenticated = false;
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    if (!applyRateLimit(req, res, { max: 240, windowMs: 60_000, scope: ':horse-solver-v31' })) {
      return;
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (firstHeader(req, 'content-encoding')
        && firstHeader(req, 'content-encoding').toLowerCase() !== 'identity') {
      return res.status(415).json({ success: false, error: 'Content encoding is not supported' });
    }
    if (!/^application\/json(?:\s*;\s*charset=(?:utf-8|"utf-8"))?$/i
      .test(firstHeader(req, 'content-type').trim())) {
      return res.status(415).json({ success: false, error: 'JSON content type required' });
    }

    const principal = firstHeader(req, 'x-sp-v31-principal').toUpperCase();
    const timestamp = firstHeader(req, 'x-sp-v31-timestamp');
    const nonce = firstHeader(req, 'x-sp-v31-nonce').toLowerCase();
    const bodySha256 = firstHeader(req, 'x-sp-v31-content-sha256').toLowerCase();
    const signature = firstHeader(req, 'x-sp-v31-signature').toLowerCase();
    if (!PRINCIPALS.has(principal)) {
      return res.status(401).json({ success: false, error: 'Invalid V31 gateway request' });
    }
    const secret = decodeV31IngressSecret(principal);
    if (!secret) {
      return res.status(503).json({ success: false, error: 'V31 gateway is unavailable' });
    }
    const rawBody = await readRawBody(req);
    if (!verifyV31IngressRequest({
      principal,
      timestamp,
      nonce,
      bodySha256,
      signature,
      rawBody,
      secret,
    })) {
      return res.status(401).json({ success: false, error: 'Invalid V31 gateway request' });
    }
    authenticated = true;

    let envelope;
    try {
      envelope = parseV31IngressJson(
        new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(rawBody),
      );
    } catch {
      throw new GatewayError('Request body must be canonical UTF-8 JSON');
    }
    let cellContract = 'v2';
    if (!v31IngressEnvelopeIsValid(envelope, principal)) {
      // Cell contract v3 (dormant): an envelope that is valid only under v3 is
      // admitted when, and only when, the database confirms a v3 registration
      // for its dataset key. Otherwise this is today's refusal, word for word,
      // before any write (the nonce is not claimed).
      if (!v31IngressEnvelopeIsValid(envelope, principal, 'v3')
          || await registrationCellContract(envelope.provenance.dataset_key) !== 'v3') {
        throw new GatewayError('V31 gateway envelope is invalid');
      }
      cellContract = 'v3';
    }

    const supabase = getSupabase();
    await rpc(supabase, 'fn_solver_ingress_claim', {
      p_principal: principal,
      p_nonce: nonce,
      p_operation: envelope.operation,
      p_signed_at: new Date(Number(timestamp) * 1000).toISOString(),
      p_body_sha256: bodySha256,
    });
    if (cellContract === 'v3') {
      const resultV3 = await dispatchV3(supabase, envelope);
      return res.status(200).json({ success: true, operation: envelope.operation, result: resultV3 });
    }
    const result = await dispatch(supabase, envelope);
    return res.status(200).json({ success: true, operation: envelope.operation, result });
  } catch (error) {
    const status = Number(error?.status) || (authenticated ? 409 : 400);
    const safeStatus = status >= 400 && status <= 599 ? status : 500;
    const message = authenticated
      ? String(error?.message || 'V31 operation failed').slice(0, 500)
      : 'Invalid V31 gateway request';
    console.error('[horse-solver-v31]', message);
    return res.status(safeStatus).json({ success: false, error: message });
  }
}
