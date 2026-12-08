import {
  SOLVER_POLICY_CONTRACT_VERSION,
  SOLVER_POLICY_VERSION,
  SOLVER_POLICY_SCHEMA_SHA256,
  POLICY_KIND,
  QUALITY_SEAL,
} from '../../../src/lib/training/solverPolicyContract.js';
import { SOLVER_POLICY_CONSUMERS } from '../../../src/services/SolverPolicyService.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';

function attachServerTiming(res) {
  const start = Date.now();
  const apply = () => {
    if (!res.headersSent && typeof res.setHeader === 'function') {
      res.setHeader('Server-Timing', `app;dur=${Date.now() - start}`);
    }
  };
  if (typeof res.json === 'function') {
    const origJson = res.json.bind(res);
    res.json = (...args) => {
      apply();
      return origJson(...args);
    };
  }
  if (typeof res.end === 'function') {
    const origEnd = res.end.bind(res);
    res.end = (...args) => {
      apply();
      return origEnd(...args);
    };
  }
}

/** Public metadata probe. It exposes the contract, never solver policy data. */
export default function handler(req, res) {
  if (typeof res?.end === 'function') withTiming(res);
  attachServerTiming(res);
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'GET only' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=600');
  if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
  return res.status(200).json({
    success: true,
    contractVersion: SOLVER_POLICY_CONTRACT_VERSION,
    policyVersion: SOLVER_POLICY_VERSION,
    schemaSha256: SOLVER_POLICY_SCHEMA_SHA256,
    policyKinds: Object.values(POLICY_KIND),
    qualitySeals: Object.values(QUALITY_SEAL),
    consumers: SOLVER_POLICY_CONSUMERS,
    artifactEnvelope: {
      format: 'SolverPolicyArtifactBundle',
      transport: 'versioned_offline_artifact',
      actionClockRemoteQueries: false,
    },
  });
}
