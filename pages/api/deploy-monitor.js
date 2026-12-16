/** Authenticated, report-only Vercel deployment intake. */
import crypto from 'crypto';
import { alertEventKey, openFiringAlertIds, recordOperationalAlerts } from '../../src/lib/operationalAlerts.mjs';

export const config = { api: { bodyParser: false }, maxDuration: 15 };
const PROJECT_ID = 'prj_op66GkZyZcygXQKm76iyycfVFAQx';
const MAX_RAW_BODY_BYTES = 2 * 1024 * 1024;
export const DEFAULT_HEALTH_URL = 'https://smarter.poker/api/health';
export const DEFAULT_HEALTH_PROBE_TIMEOUT_MS = 5000;
const MAX_HEALTH_PROBE_TIMEOUT_MS = 10000;
const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let complete = false;
    req.on('data', (chunk) => {
      if (complete) return;
      total += chunk.length;
      if (total > MAX_RAW_BODY_BYTES) {
        complete = true;
        const error = new Error('Request body too large');
        error.statusCode = 413;
        reject(error);
        try { req.destroy(); } catch { /* no-op */ }
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => { if (!complete) resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}

function constantTimeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(left, 'utf8'), Buffer.from(right, 'utf8')); }
  catch { return false; }
}

function verifyVercelSignature(rawBody, signature, secret) {
  if (typeof signature !== 'string') return false;
  const expected = crypto.createHmac('sha1', secret).update(rawBody).digest('hex');
  return constantTimeEqual(signature, expected);
}

export function normalizeDeploymentUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function normalizeSha(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  return HEX_SHA_RE.test(trimmed) ? trimmed : null;
}

export function commitShaMatches(expectedSha, observedSha) {
  const expected = normalizeSha(expectedSha);
  const observed = normalizeSha(observedSha);
  if (!expected || !observed) return false;
  return expected === observed;
}

function isExplicitNonProductionTarget(target) {
  if (typeof target !== 'string') return false;
  const normalized = target.trim().toLowerCase();
  return normalized.length > 0 && normalized !== 'production';
}

export async function probeDeploymentHealth(evidence, options = {}) {
  const nowDate = typeof options.now === 'function' ? options.now() : (options.now instanceof Date ? options.now : new Date());
  const verifiedAt = nowDate.toISOString();
  const healthUrl = typeof options.healthUrl === 'string' && options.healthUrl.trim()
    ? options.healthUrl.trim()
    : (process.env.DEPLOY_MONITOR_HEALTH_URL || DEFAULT_HEALTH_URL);
  const commitSha = typeof evidence?.commitSha === 'string' && evidence.commitSha.trim()
    ? evidence.commitSha.trim()
    : null;
  const base = {
    health_verified: false,
    commit_sha: commitSha,
    deployment_id: evidence?.deploymentId || null,
    deployment_url: normalizeDeploymentUrl(evidence?.deploymentUrl) || null,
    health_url: healthUrl,
    health_http_status: null,
    health_status: 'unreachable',
    health_commit_sha: null,
    health_commit_match: false,
    verified_at: verifiedAt,
  };

  if (isExplicitNonProductionTarget(evidence?.target)) {
    return { ...base, health_status: 'skipped_non_production' };
  }

  const doFetch = options.fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') {
    return { ...base, health_status: 'unreachable', probe_error: 'fetch unavailable' };
  }

  const requestedTimeout = Number(options.timeoutMs);
  const timeoutMs = Number.isFinite(requestedTimeout) && requestedTimeout > 0
    ? Math.min(requestedTimeout, MAX_HEALTH_PROBE_TIMEOUT_MS)
    : DEFAULT_HEALTH_PROBE_TIMEOUT_MS;

  let response;
  try {
    response = await doFetch(healthUrl, {
      method: 'GET',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return {
      ...base,
      health_status: isTimeout ? 'timeout' : 'unreachable',
      probe_error: String(err?.message || err || 'probe_failed').slice(0, 240),
    };
  }

  const httpStatus = typeof response?.status === 'number'
    ? response.status
    : (response?.ok ? 200 : 0);

  let body;
  try {
    body = await response.json();
  } catch (err) {
    return {
      ...base,
      health_http_status: httpStatus || null,
      health_status: httpStatus === 200 ? 'invalid_json' : `http_${httpStatus || 'error'}`,
      probe_error: String(err?.message || 'invalid_json').slice(0, 240),
    };
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ...base,
      health_http_status: httpStatus || null,
      health_status: httpStatus === 200 ? 'invalid_json' : `http_${httpStatus || 'error'}`,
    };
  }

  const observedStatus = typeof body.status === 'string' && body.status.trim()
    ? body.status.trim()
    : (httpStatus === 200 ? 'unknown' : `http_${httpStatus}`);
  const observedSha = typeof body.commitSha === 'string' && body.commitSha.trim()
    ? body.commitSha.trim()
    : (typeof body.version === 'string' && body.version.trim() ? body.version.trim() : null);
  const commitMatch = commitShaMatches(commitSha, observedSha);
  const healthVerified = httpStatus === 200 && observedStatus === 'ok' && commitMatch;

  return {
    ...base,
    health_verified: healthVerified,
    health_http_status: httpStatus || null,
    health_status: observedStatus,
    health_commit_sha: observedSha,
    health_commit_match: commitMatch,
  };
}

async function recordDeploymentEvidence(evidence, status, {
  verifiedRecovery = null,
  openFailureIds = [],
  recordAlerts = recordOperationalAlerts,
} = {}) {
  const firingEventKey = alertEventKey({
    deploymentId: evidence.deploymentId,
    alertname: 'VercelDeploymentFailed',
    status: 'firing',
    stage: 'deployment-state',
  });
  const isResolved = status === 'resolved';
  const healthVerified = Boolean(isResolved && verifiedRecovery?.health_verified === true);
  const summary = !isResolved
    ? 'Vercel reports this deployment failed'
    : healthVerified
      ? `Vercel deployment ready and verified live on /api/health (${verifiedRecovery.commit_sha})`
      : 'Vercel reports this deployment is ready (live /api/health verification did not confirm commit)';

  return recordAlerts([{
    source: 'worldhub.deploy-monitor',
    event_key: isResolved ? `${firingEventKey}:resolved` : firingEventKey,
    alertname: 'VercelDeploymentFailed',
    status,
    severity: isResolved ? 'info' : 'critical',
    payload: {
      ...evidence,
      summary,
      resolutionScope: 'deployment_only',
      ...(isResolved ? {
        resolves: firingEventKey,
        ...(openFailureIds.length ? { resolves_event_ids: openFailureIds } : {}),
        resolved_at: verifiedRecovery?.verified_at || new Date().toISOString(),
        verified_recovery: verifiedRecovery,
      } : {}),
    },
  }]);
}

export function createDeployMonitorHandler(deps = {}) {
  const probeHealth = deps.probeHealth || ((evidence) => probeDeploymentHealth(evidence, {
    fetchImpl: deps.fetchImpl,
    healthUrl: deps.healthUrl,
    timeoutMs: deps.probeTimeoutMs,
    now: deps.now,
  }));
  const findOpenFailures = deps.openFiringAlertIds || openFiringAlertIds;
  const recordAlerts = deps.recordOperationalAlerts || recordOperationalAlerts;

  return async function deployMonitorHandler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Allow', 'POST');
    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false, code: 'method_not_allowed', error: 'Method Not Allowed' });
    }

    let rawBody;
    try { rawBody = await readRawBody(req); }
    catch (error) {
      const status = error?.statusCode === 413 ? 413 : 400;
      return res.status(status).json({ ok: false, error: status === 413 ? 'Request Body Too Large' : 'Invalid Request Body' });
    }

    const secret = process.env.DEPLOY_WEBHOOK_SECRET;
    if (typeof secret !== 'string' || secret.length === 0) {
      return res.status(500).json({ ok: false, error: 'Service Unavailable' });
    }
    const signature = req.headers?.['x-vercel-signature'];
    const hmacValid = verifyVercelSignature(rawBody, signature, secret);
    // A query-string secret is intentionally unsupported: URLs are routinely
    // copied into access logs, analytics and proxy histories. Keep the legacy
    // header fallback during provider migration without putting credentials in
    // the request target.
    const sharedSecretValid = constantTimeEqual(req.headers?.['x-webhook-secret'], secret);
    if (!hmacValid && !sharedSecretValid) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
    const authMethod = hmacValid ? 'hmac' : 'shared_secret';

    let payload;
    try { payload = rawBody.length ? JSON.parse(rawBody.toString('utf8')) : null; }
    catch { return res.status(400).json({ ok: false, error: 'Invalid Webhook Payload' }); }
    if (!payload || typeof payload.type !== 'string') {
      return res.status(400).json({ ok: false, error: 'Invalid Webhook Payload' });
    }

    const deployment = payload.payload?.deployment || payload.payload || {};
    const deploymentId = deployment.id || deployment.uid;
    const projectIds = [deployment.projectId, payload.payload?.projectId, payload.payload?.project?.id].filter(Boolean);
    if (!projectIds.length || projectIds.some((id) => id !== PROJECT_ID)) {
      return res.status(200).json({ ok: true, action: 'ignored', reason: 'Unrelated Project' });
    }
    if (typeof deploymentId !== 'string' || !deploymentId.trim()) {
      return res.status(400).json({ ok: false, error: 'Missing Deployment Identity' });
    }

    const eventType = payload.type;
    const deployState = String(deployment.state || deployment.readyState || '').toUpperCase();
    const isFailure = ['deployment.error', 'deployment.failed'].includes(eventType) || ['ERROR', 'FAILED'].includes(deployState);
    const isRecovery = !isFailure && (['deployment.ready', 'deployment.succeeded'].includes(eventType) || deployState === 'READY');
    if (!isFailure && !isRecovery) {
      return res.status(200).json({ ok: true, action: 'ignored', reason: 'No Failure Or Recovery Evidence' });
    }

    const deploymentUrl = normalizeDeploymentUrl(
      deployment.url || payload.payload?.url || payload.payload?.links?.deployment || null
    );
    const evidence = {
      deploymentId,
      projectId: PROJECT_ID,
      commitSha: deployment.meta?.githubCommitSha || null,
      deploymentUrl,
      eventType,
      state: deployState || eventType,
      target: payload.payload?.target || deployment.target || null,
      webhook: payload,
    };
    try {
      let openFailureIds = [];
      let verifiedRecovery = null;
      if (isRecovery) {
        openFailureIds = await findOpenFailures({
          source: 'worldhub.deploy-monitor',
          alertname: 'VercelDeploymentFailed',
          field: 'deploymentId',
          value: deploymentId,
        });
        if (!openFailureIds.length) {
          return res.status(200).json({ ok: true, action: 'no_open_failure', receipts: [], sent: false });
        }
        verifiedRecovery = await probeHealth(evidence);
      }
      const receipts = await recordDeploymentEvidence(evidence, isRecovery ? 'resolved' : 'firing', {
        verifiedRecovery,
        openFailureIds,
        recordAlerts,
      });
      return res.status(200).json({
        ok: true,
        action: 'recorded',
        status: isRecovery ? 'resolved' : 'firing',
        receipts,
        sent: false,
        authMethod,
        ...(isRecovery ? { verified_recovery: verifiedRecovery } : {}),
      });
    } catch {
      return res.status(503).json({ ok: false, action: 'alert_delivery_failed', retryable: true, sent: false });
    }
  };
}

const defaultHandler = createDeployMonitorHandler();

export default async function handler(req, res) {
  return defaultHandler(req, res);
}
