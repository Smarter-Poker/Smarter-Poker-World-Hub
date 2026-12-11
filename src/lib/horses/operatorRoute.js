/**
 * The one wrapper every /horses API route is built on.
 *
 *   export default withOperatorRoute(
 *     {
 *       name: 'horses.stable-admin',
 *       methods: ['POST'],
 *       permission: PERMISSIONS.CONTENT_WRITE,        // or { GET: read, POST: write }
 *       limit: 'write',                                // LIMITS key, or { GET: 'read', POST: 'write' }
 *       durable: { max: 20, windowSeconds: 60 },       // optional DB-backed limiter (money, fleet)
 *     },
 *     async ({ req, res, op, db, body, query, requestId }) => {
 *       ...
 *       return { rows, total };                        // -> 200 { success: true, rows, total, requestId }
 *     }
 *   );
 *
 * Guarantees, in order:
 *   1. Method allowlist (405 with Allow header).
 *   2. In-memory dual-bucket rate limit (token + IP), per LIMITS.
 *   3. Operator auth: local JWT verify, service-role client that refuses to
 *      exist without SUPABASE_SERVICE_ROLE_KEY, role -> permission check.
 *   3b. Second factor on every method other than GET (2026-12-08, review
 *      F6.1 / F2.4). /api/horses is outside the /api/admin prefix, so the edge
 *      second-factor gate never ran here and mint, economy, floor and player
 *      writes needed only a bearer token. An operator with an enabled factor
 *      must present a proof signed for them (src/lib/adminSecondFactor.js,
 *      verifyOperatorSecondFactor). An operator with NO enabled factor is
 *      still allowed, because no production operator was enrolled when this
 *      landed: the response carries `X-Second-Factor: not-enrolled` and one
 *      log line names the operator. HORSES_OPERATOR_REQUIRE_SECOND_FACTOR=true
 *      refuses them instead. A factor that cannot be read is a 503.
 *      A `deps` object that does not supply `verifySecondFactor` REFUSES: a
 *      test double cannot switch the check off by forgetting it.
 *   4. Optional durable rate limit keyed on the operator id, for the routes
 *      where "per lambda instance" is not good enough (mint, fleet).
 *   5. Handler runs; a returned object is sent as the success envelope; an
 *      ApiError becomes its status with its safe message; anything else is a
 *      500 with the raw error logged under the request id and NEVER echoed.
 *
 * Dependency injection (`deps`) exists for unit tests only.
 */
import { requireOperator } from './operatorAuth.js';
import { verifyOperatorSecondFactor } from '../adminSecondFactor.js';
import { requestIdOf, scrubError, sendFail, sendOk } from './apiEnvelope.js';

async function defaultDeps() {
  const rl = await import('../apiRateLimit.js');
  let reportApiError = () => {};
  try {
    const reporter = await import('../apiErrorHandler.js');
    if (typeof reporter.reportApiError === 'function') reportApiError = reporter.reportApiError;
  } catch {
    /* Reporting is optional in isolated tests. */
  }
  return {
    applyRateLimit: rl.applyRateLimit,
    applyDurableRateLimit: rl.applyDurableRateLimit,
    LIMITS: rl.LIMITS,
    reportApiError,
    requireOperator,
    verifySecondFactor: (req, userId) => verifyOperatorSecondFactor(req, userId),
  };
}

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** A per-method map is an object keyed by HTTP method; anything else applies to every method. */
function pickForMethod(value, method) {
  if (value && typeof value === 'object' && !Array.isArray(value) && HTTP_METHODS.some((m) => m in value)) {
    return value[method];
  }
  return value;
}

export function withOperatorRoute(spec, handler, deps) {
  if (!spec || typeof handler !== 'function') throw new Error('withOperatorRoute(spec, handler)');
  const methods = (spec.methods || ['GET']).map((m) => m.toUpperCase());
  const name = spec.name || 'horses.route';

  return async function operatorRoute(req, res) {
    const requestId = requestIdOf(req);
    const method = String(req.method || 'GET').toUpperCase();
    const d = deps || (await defaultDeps());

    if (!methods.includes(method)) {
      res.setHeader('Allow', methods.join(', '));
      return sendFail(res, 405, 'Method Not Allowed', 'method_not_allowed', requestId);
    }

    const limitKey = pickForMethod(spec.limit, method) || (method === 'GET' ? 'read' : 'write');
    const limitCfg = d.LIMITS?.[limitKey] || d.LIMITS?.default;
    if (limitCfg && !d.applyRateLimit(req, res, limitCfg)) return undefined;

    const permission = pickForMethod(spec.permission, method);
    const op = await d.requireOperator(req, res, { permission, deps: spec.authDeps });
    if (!op) return undefined;

    // 3b. A write by an enrolled operator needs a proof signed for THIS operator.
    if (method !== 'GET') {
      let proof;
      try {
        proof = typeof d.verifySecondFactor === 'function'
          ? await d.verifySecondFactor(req, op.user?.id)
          : null;
      } catch (err) {
        console.warn(`[${name}] ${requestId}: second-factor check failed:`, err?.message || err);
        proof = null;
      }
      if (!proof || proof.ok !== true) {
        const extra = {};
        if (proof?.body?.requiresMfa) extra.requiresMfa = true;
        if (proof?.body?.requiresEnrollment) extra.requiresEnrollment = true;
        return sendFail(
          res,
          proof?.status || 503,
          proof?.body?.error || 'Second Factor Could Not Be Checked. Try Again',
          proof?.body?.code || 'mfa_unavailable',
          requestId,
          extra
        );
      }
      if (proof.notEnrolled === true) {
        res.setHeader('X-Second-Factor', 'not-enrolled');
        console.warn(
          `[${name}] ${requestId}: ${method} by operator ${op.user?.id} with no enabled second factor (allowed; set HORSES_OPERATOR_REQUIRE_SECOND_FACTOR=true to refuse)`
        );
      }
    }

    const durable = pickForMethod(spec.durable, method);
    if (durable) {
      const okDurable = await d.applyDurableRateLimit(op.db, res, {
        key: `${name}:${method}:${op.user.id}`,
        max: durable.max,
        windowSeconds: durable.windowSeconds,
      });
      if (!okDurable) return undefined;
    }

    try {
      const payload = await handler({
        req,
        res,
        op,
        db: op.db,
        requestId: op.requestId || requestId,
        method,
        query: req.query || {},
        body: req.body && typeof req.body === 'object' ? req.body : {},
      });
      if (res.headersSent || res.writableEnded) return undefined;
      if (payload === undefined) return sendOk(res, {}, requestId);
      return sendOk(res, payload, requestId);
    } catch (err) {
      const scrubbed = scrubError(err);
      if (scrubbed.status >= 500) {
        console.error(`[${name}] ${requestId}:`, err?.message || err, err?.stack ? '\n' + err.stack : '');
        try {
          d.reportApiError(err, req, { userId: op.user.id, tags: { route: name, requestId } });
        } catch {
          /* never let error reporting break the response */
        }
      }
      if (res.headersSent || res.writableEnded) return undefined;
      return sendFail(res, scrubbed.status, scrubbed.message, scrubbed.code, requestId);
    }
  };
}

/**
 * Step 3b above, for an operator write that lives OUTSIDE /api/horses and is
 * not built on withOperatorRoute (2026-12-10, route audit WH-D4).
 *
 * Two such routes existed: /api/promo/admin-promo-codes (create, re-price and
 * activate codes worth up to 10,000 diamonds each) and
 * /api/store/fulfillment-operations (refund an order). Each resolved the
 * operator itself and then wrote, so a bearer token alone was enough: neither
 * the /api/admin edge gate nor step 3b ever ran for them.
 *
 * Call this after the route has VERIFIED who the operator is and that they
 * hold the permission, and before the first write:
 *
 *   if (!(await requireOperatorWriteSecondFactor(req, res, user.id, { name }))) return;
 *
 * Same rule as step 3b, same answers: an operator with an enabled factor must
 * present a proof signed for them (403, requiresMfa); an operator with no
 * enabled factor is allowed with `X-Second-Factor: not-enrolled` and one log
 * line, unless HORSES_OPERATOR_REQUIRE_SECOND_FACTOR=true; a factor that
 * cannot be read is 503. Returns true when the write may proceed; on false the
 * response has been sent. A GET is not a write and returns true untouched.
 * A `deps` object without `verifySecondFactor` REFUSES, as above.
 */
export async function requireOperatorWriteSecondFactor(req, res, userId, options = {}) {
  const method = String(req?.method || 'GET').toUpperCase();
  if (method === 'GET') return true;
  const name = options.name || 'operator.route';
  const requestId = options.requestId || requestIdOf(req);
  const verify = options.deps
    ? options.deps.verifySecondFactor
    : (request, id) => verifyOperatorSecondFactor(request, id);
  let proof;
  try {
    proof = typeof verify === 'function' ? await verify(req, userId) : null;
  } catch (err) {
    console.warn(`[${name}] ${requestId}: second-factor check failed:`, err?.message || err);
    proof = null;
  }
  if (!proof || proof.ok !== true) {
    const extra = {};
    if (proof?.body?.requiresMfa) extra.requiresMfa = true;
    if (proof?.body?.requiresEnrollment) extra.requiresEnrollment = true;
    sendFail(
      res,
      proof?.status || 503,
      proof?.body?.error || 'Second Factor Could Not Be Checked. Try Again',
      proof?.body?.code || 'mfa_unavailable',
      requestId,
      extra
    );
    return false;
  }
  if (proof.notEnrolled === true) {
    res.setHeader('X-Second-Factor', 'not-enrolled');
    console.warn(
      `[${name}] ${requestId}: ${method} by operator ${userId} with no enabled second factor (allowed; set HORSES_OPERATOR_REQUIRE_SECOND_FACTOR=true to refuse)`
    );
  }
  return true;
}
