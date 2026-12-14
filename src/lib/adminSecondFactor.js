/**
 * withAdminSecondFactor - the ONE wrapper every admin, debug, emergency,
 * operator-console and clawbot API route is exported through.
 *
 *   export default withAdminSecondFactor(handler);                    // platform admin on every method, proof on writes
 *   export default withAdminSecondFactor(handler, { machine: ['admin-route-secret', 'cron-secret'] });
 *   export default withAdminSecondFactor(handler, { adminSession: 'handler' });  // staff routes only, see below
 *
 * Why (2026-12-08, review findings F6.1 / F1.3 / F2.4): the edge accepted a
 * made-up second-factor cookie and about forty handlers never verified it, so
 * a copied admin token reached every admin write, including the SQL console.
 * A handler cannot forget this check any more: the law test
 * __tests__/admin-routes-verify-the-second-factor.law.test.mjs enumerates the
 * route directories and fails on a file that is not exported through here.
 *
 * What the wrapper decides, in order, for every request:
 *
 *   1. MACHINE CALLER. A header credential listed in `machine` that matches
 *      its environment secret in constant time passes with no second factor
 *      (a cron has no phone). Header only: never a query string. An unset
 *      secret matches nothing.
 *   2. SECOND FACTOR (methods other than GET/HEAD/OPTIONS, or every method
 *      with `secondFactor: 'all'`). The bearer session is verified, and the
 *      request must carry an `mfa_session` or `mfa_trusted_device` cookie
 *      whose HMAC is valid, which was signed for THIS user, which is inside
 *      its lifetime, whose factor row is still enabled (turning the
 *      factor off revokes every outstanding cookie for these routes), and
 *      whose signed proof epoch is not below the factor row's current
 *      proof_epoch (a password change, re-enrolment or factor change raises
 *      it and voids every proof minted before; finding F2.12, 2026-12-10).
 *      This layer is where the epoch is checked: the edge cannot read it.
 *   3. ADMIN SESSION (the default, `adminSession: 'always'`). Every method
 *      additionally needs a verified session whose profile is a platform
 *      admin (is_admin, or role admin / superadmin / god).
 *
 *      THE DEFAULT REQUIRES THE ROLE (2026-12-10). Until then the default was
 *      'handler': a GET went straight to the handler and a write needed only
 *      a signed-in account with a second-factor proof, and any player can
 *      enrol a factor. Every route happened to carry its own role check, but
 *      nothing made the next one carry it. Now a route that says nothing is
 *      admin-only, and a route whose legitimate callers are NOT platform
 *      admins (trivia operators, venue-review staff, console operators
 *      holding a named permission, machine callers with their own secret)
 *      says so with `adminSession: 'handler'` and is listed, with the check
 *      it relies on, in
 *      __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs. A route
 *      that opts out without being on that list fails the build.
 *
 * Everything fails closed: no signing secret, an unreadable factor row, an
 * unreadable profile or an unverifiable session is a refusal, never a pass.
 * The handler keeps its own permission checks; this wrapper adds to them and
 * replaces none.
 *
 * TRIVIA CONTENT POLICY (owner-approved 2026-12-14). Only the two existing
 * question routes opt into `secondFactor: 'trivia-content'`, bound to their
 * exact `triviaContentRoute`. Preview/save and approval still verify the user
 * here and curation authority in the handler/RPC. They do not require or claim
 * a second factor. All other routes/actions retain the rules above.
 *
 * AUTHENTICATOR APP (2026-12-11, wave 2). An aal2 sign-in made with the
 * authenticator app (Supabase Auth MFA TOTP, the factor Club Arena and Club
 * Commander staff use) is accepted as the second factor alongside the text
 * code proof cookies, and it is PREFERRED: it is checked first, and the
 * cookies are the fallback. It must be the verified bearer of this request
 * (signature checked here, never only at the edge), name this user, carry a
 * 'totp' amr entry verified inside the last 12 hours, AND that verification
 * must be no older than the factor row's last change (user_mfa_factors.
 * updated_at, which raising the proof epoch moves: password change, factor
 * change, Sign Out Everywhere). The factor row must still be enabled. A text
 * code cannot be replayed through this path and an SMS-only account is not
 * affected by it.
 *
 * `req.adminSecondFactor` tells the handler what was verified:
 *   { kind: 'machine', credential }                      machine caller
 *   { kind: 'mfa', userId, trustedDevice, issuedAt, method }  verified proof
 *                                                        (method 'authenticator' or 'cookie')
 *   { kind: 'none' }                                     read, nothing required
 *   { kind: 'none', userId, policy: 'trivia-content', operation } verified content session, no MFA claim
 */
import {
  MFA_SESSION_COOKIE,
  MFA_TRUSTED_DEVICE_COOKIE,
  constantTimeSecretEquals,
  mfaRefusalMessage,
  proofEpochOf,
  readCookie,
  resolveMfaSigningSecret,
  totpProofFromClaims,
  verifyMfaProofCookies,
} from './adminMfaProof.js';
import { triviaContentOperation } from './trivia/contentOperationPolicy.mjs';

export const PLATFORM_ADMIN_ROLES = Object.freeze(['admin', 'superadmin', 'god']);
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Header credentials a machine caller may present. Header only, by design. */
const MACHINE_CREDENTIALS = Object.freeze({
  'admin-route-secret': {
    env: 'ADMIN_ROUTE_SECRET',
    read: (req) => headerValue(req, 'x-admin-secret'),
  },
  'cron-secret': {
    env: 'CRON_SECRET',
    read: (req) => bearerValue(req) || headerValue(req, 'x-cron-secret'),
  },
});

function headerValue(req, name) {
  const raw = req?.headers?.[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' && value ? value : null;
}

function bearerValue(req) {
  const header = headerValue(req, 'authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

let _db = null;
async function serviceDb() {
  if (_db) return _db;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for the admin guard');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
  const { createClient } = await import('./supabaseServerClient.js');
  _db = createClient(url, key);
  return _db;
}

let _testDeps = null;

async function defaultDeps() {
  if (_testDeps) return _testDeps;
  return {
    env: process.env,
    now: () => Date.now(),
    /** Verified session user, or null. Never trusts a claim it did not verify. */
    async getUser(req) {
      const { getServerUserWithFallback } = await import('./serverAuth.js');
      const result = await getServerUserWithFallback(req, await serviceDb());
      if (result?.user?.id) return { user: result.user };
      return { user: null, unavailable: result?.status === 503 || result?.unavailable === true };
    },
    /**
     * The bearer's claims, signature VERIFIED (ES256 against the project's
     * keys), or null. Only the authenticator path reads claims.
     */
    async verifiedBearerClaims(req) {
      const token = bearerValue(req);
      if (!token) return null;
      const { verifySupabaseJwt } = await import('./serverAuth.js');
      return (await verifySupabaseJwt(token)) || null;
    },
    /** The user's factor row: { enabled, proof_epoch, updated_at } or null. Throws when it cannot tell. */
    async loadFactor(userId) {
      const { data, error } = await (await serviceDb())
        .from('user_mfa_factors')
        .select('enabled, proof_epoch, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new Error(error.message || 'factor lookup failed');
      return data || null;
    },
    /**
     * One row of public.staff_second_factor_policy ({ enforce }) or null.
     * Throws when it cannot tell (including before the table is installed);
     * callers treat that as "enforce".
     */
    async loadPolicy(scope) {
      const { data, error } = await (await serviceDb())
        .from('staff_second_factor_policy')
        .select('enforce')
        .eq('scope', scope)
        .maybeSingle();
      if (error) throw new Error(error.message || 'policy lookup failed');
      return data || null;
    },
    /** The user's profile: { role, is_admin } or null. Throws when it cannot tell. */
    async loadProfile(userId) {
      const { data, error } = await (await serviceDb())
        .from('profiles')
        .select('role, is_admin')
        .eq('id', userId)
        .maybeSingle();
      if (error) throw new Error(error.message || 'profile lookup failed');
      return data || null;
    },
  };
}

function refuse(res, status, body) {
  if (res.headersSent || res.writableEnded) return undefined;
  res.setHeader?.('Cache-Control', 'no-store');
  return res.status(status).json({ success: false, ...body });
}

/** Which machine credential, if any, this request proves. */
export async function verifiedMachineCredential(req, allowed, env = process.env) {
  for (const name of allowed || []) {
    const spec = MACHINE_CREDENTIALS[name];
    if (!spec) continue;
    const expected = env?.[spec.env];
    if (typeof expected !== 'string' || expected.length < 8) continue;
    const presented = spec.read(req);
    if (presented && (await constantTimeSecretEquals(presented, expected))) return name;
  }
  return null;
}

/**
 * Verify the second-factor proof on `req` for an ALREADY VERIFIED user id.
 * Handlers that resolve the user themselves (the SQL console) call this
 * directly; the wrapper calls it for everyone else.
 *
 *   { ok: true, userId, trustedDevice, issuedAt }
 *   { ok: false, status, body }
 */
export async function verifyAdminSecondFactor(req, userId, deps) {
  const d = { ...(await defaultDeps()), ...(deps || {}) };
  if (typeof userId !== 'string' || !userId) {
    return { ok: false, status: 401, body: { error: 'Not Authenticated', code: 'unauthorized' } };
  }

  // Preferred: the authenticator app (aal2 TOTP sign-in). Any failure here
  // falls through to the proof cookies; it never refuses on its own.
  const authenticator = await verifyAuthenticatorSecondFactor(req, userId, d);
  if (authenticator.ok) return authenticator;
  if (authenticator.unavailable) {
    return {
      ok: false,
      status: 503,
      body: { error: 'Second Factor Could Not Be Checked. Try Again', code: 'mfa_unavailable' },
    };
  }

  const signing = resolveMfaSigningSecret(d.env);
  if (!signing) {
    console.warn('[adminSecondFactor] no signing secret is configured - refusing');
    return {
      ok: false,
      status: 503,
      body: { error: mfaRefusalMessage('not_configured'), code: 'mfa_not_configured' },
    };
  }
  const cookieHeader = headerValue(req, 'cookie');
  const proof = await verifyMfaProofCookies(
    {
      sessionToken: readCookie(cookieHeader, MFA_SESSION_COOKIE),
      trustedToken: readCookie(cookieHeader, MFA_TRUSTED_DEVICE_COOKIE),
    },
    { secret: signing.secret, expectedUserId: userId, now: d.now() }
  );
  if (!proof.ok) {
    return {
      ok: false,
      status: 403,
      body: { error: mfaRefusalMessage(proof.code), code: 'mfa_required', requiresMfa: true },
    };
  }

  // Revocation: a factor that was turned off (or never existed) makes every
  // outstanding cookie worthless here, on every device, at once.
  let factor;
  try {
    factor = await d.loadFactor(userId);
  } catch (err) {
    console.warn('[adminSecondFactor] factor lookup failed - refusing:', err?.message || err);
    return {
      ok: false,
      status: 503,
      body: { error: 'Second Factor Could Not Be Checked. Try Again', code: 'mfa_unavailable' },
    };
  }
  if (!factor || factor.enabled !== true) {
    return {
      ok: false,
      status: 403,
      body: {
        error: 'Second Factor Is Turned Off For This Account. Turn It On In Settings',
        code: 'mfa_required',
        requiresMfa: true,
        requiresEnrollment: true,
      },
    };
  }

  // Proof epoch (F2.12): a proof signed before the factor's epoch was last
  // raised is void. The same cookies are checked again against the epoch
  // just read (HMAC only, no second lookup); a token minted before the epoch
  // existed counts as 0.
  const current = await verifyMfaProofCookies(
    {
      sessionToken: readCookie(cookieHeader, MFA_SESSION_COOKIE),
      trustedToken: readCookie(cookieHeader, MFA_TRUSTED_DEVICE_COOKIE),
    },
    { secret: signing.secret, expectedUserId: userId, now: d.now(), minEpoch: proofEpochOf(factor) }
  );
  if (!current.ok) {
    return {
      ok: false,
      status: 403,
      body: { error: mfaRefusalMessage(current.code), code: 'mfa_required', requiresMfa: true },
    };
  }
  return { ok: true, userId, trustedDevice: current.trustedDevice, issuedAt: current.issuedAt, method: 'cookie' };
}

/** A factor row's last change in ms, or NaN when it has none that parses. */
export function factorChangedAt(row) {
  const raw = row?.updated_at;
  if (typeof raw !== 'string' || !raw) return NaN;
  return Date.parse(raw);
}

/**
 * The authenticator-app proof for an ALREADY VERIFIED user id.
 *   { ok: true, userId, trustedDevice: false, issuedAt, method: 'authenticator' }
 *   { ok: false }                       not an authenticator proof (try the cookies)
 *   { ok: false, unavailable: true }    an aal2 TOTP bearer, but the factor row could not be read
 */
export async function verifyAuthenticatorSecondFactor(req, userId, deps) {
  const d = deps || (await defaultDeps());
  if (typeof d.verifiedBearerClaims !== 'function') return { ok: false };
  let claims = null;
  try {
    claims = await d.verifiedBearerClaims(req);
  } catch (err) {
    console.warn('[adminSecondFactor] bearer claims could not be verified:', err?.message || err);
    claims = null;
  }
  const now = d.now();
  const shape = totpProofFromClaims(claims, { expectedUserId: userId, now });
  if (!shape.ok) return { ok: false };
  let factor;
  try {
    factor = await d.loadFactor(userId);
  } catch (err) {
    console.warn('[adminSecondFactor] factor lookup failed (authenticator) - refusing:', err?.message || err);
    return { ok: false, unavailable: true };
  }
  if (!factor || factor.enabled !== true) return { ok: false };
  const proof = totpProofFromClaims(claims, { expectedUserId: userId, now, notBefore: factorChangedAt(factor) });
  if (!proof.ok) return { ok: false };
  return { ok: true, userId, trustedDevice: false, issuedAt: proof.verifiedAt, method: 'authenticator' };
}

/** The one switch that makes the /horses console strict. Exactly 'true'. */
export const HORSES_STRICT_SWITCH = 'HORSES_OPERATOR_REQUIRE_SECOND_FACTOR';

/** The policy row that governs platform god/admin accounts on World Hub routes. */
export const PLATFORM_ADMIN_POLICY_SCOPE = 'wh_platform_admin';

/**
 * Must a platform god/admin present the second factor? The row in
 * public.staff_second_factor_policy decides (Club Arena migration
 * 20261211030036 installs it ON). Only an explicit `enforce: false` turns it
 * off: a missing row, a missing table or an unreadable read is ON, because a
 * platform admin's write is exactly what a copied token would be used for.
 */
export async function platformAdminFactorRequired(deps) {
  try {
    const row = await deps.loadPolicy(PLATFORM_ADMIN_POLICY_SCOPE);
    return !(row && row.enforce === false);
  } catch {
    return true;
  }
}

function enrollmentRefusal(message) {
  return {
    ok: false,
    status: 403,
    body: {
      error: message,
      code: 'mfa_required',
      requiresMfa: true,
      requiresEnrollment: true,
    },
  };
}

/**
 * The second-factor rule for the OPERATOR CONSOLE (/api/horses) only.
 *
 * Owner-side fact, 2026-12-08: no production operator has an enabled second
 * factor yet, and the console is used during live operations. Requiring the
 * proof outright would have refused every operator write the moment it
 * merged. So, for an ALREADY VERIFIED operator id:
 *
 *   - factor enabled      -> the proof is required exactly as on admin routes;
 *   - no enabled factor   -> the write is allowed and reported as
 *                            { ok: true, notEnrolled: true } so the caller can
 *                            mark the response and log it, UNLESS
 *                            HORSES_OPERATOR_REQUIRE_SECOND_FACTOR is exactly
 *                            'true', when it is refused with requiresMfa;
 *   - factor unreadable   -> 503. "Could not tell" is never "not enrolled".
 *
 * /api/admin, debug, emergency and clawbot do NOT use this: they stay strict.
 */
export async function verifyOperatorSecondFactor(req, userId, deps) {
  const d = { ...(await defaultDeps()), ...(deps || {}) };
  if (typeof userId !== 'string' || !userId) {
    return { ok: false, status: 401, body: { error: 'Not Authenticated', code: 'unauthorized' } };
  }
  let factor;
  try {
    factor = await d.loadFactor(userId);
  } catch (err) {
    console.warn('[adminSecondFactor] operator factor lookup failed - refusing:', err?.message || err);
    return {
      ok: false,
      status: 503,
      body: { error: 'Second Factor Could Not Be Checked. Try Again', code: 'mfa_unavailable' },
    };
  }
  if (factor && factor.enabled === true) {
    // Reuse the row just read: one lookup, and the same row decides both steps.
    return verifyAdminSecondFactor(req, userId, { ...d, loadFactor: async () => factor });
  }
  if (d.env?.[HORSES_STRICT_SWITCH] === 'true') {
    return enrollmentRefusal('A Second Factor Is Required For Operator Actions. Turn It On In Settings');
  }
  // A platform god/admin is never let through unenrolled while the policy row
  // says so (2026-12-10, lane W3-B). Operators who hold only a named console
  // permission keep the enrolment-aware rule above.
  let profile;
  try {
    profile = await d.loadProfile(userId);
  } catch (err) {
    console.warn('[adminSecondFactor] operator profile lookup failed - refusing:', err?.message || err);
    return {
      ok: false,
      status: 503,
      body: { error: 'Admin Access Could Not Be Checked. Try Again', code: 'auth_unavailable' },
    };
  }
  if (isPlatformAdminProfile(profile) && (await platformAdminFactorRequired(d))) {
    return enrollmentRefusal('A Second Factor Is Required For Platform Admin Actions. Turn It On In Settings');
  }
  return { ok: true, userId, notEnrolled: true };
}

/**
 * For routes OUTSIDE the wrapper that let a platform god/admin act on a club,
 * union or player they do not otherwise hold authority over (bbj, union
 * wallet, union invoice, union application, spin activation, anti-cheat):
 * call this on the write path when the caller's authority comes from the
 * platform role, and only then. A club owner acting on their own club is not
 * asked here; that is the Club Arena policy row's job.
 *
 * Returns true when the request may continue. Otherwise it has already
 * answered 403 { requiresMfa, requiresEnrollment? } or 503 and returns false.
 * When the wh_platform_admin row is explicitly OFF it returns true.
 */
export async function requirePlatformAuthoritySecondFactor(req, res, userId, deps) {
  const d = { ...(await defaultDeps()), ...(deps || {}) };
  if (!(await platformAdminFactorRequired(d))) return true;
  let factor;
  try {
    factor = await d.loadFactor(userId);
  } catch (err) {
    console.warn('[adminSecondFactor] factor lookup failed - refusing:', err?.message || err);
    refuse(res, 503, { error: 'Second Factor Could Not Be Checked. Try Again', code: 'mfa_unavailable' });
    return false;
  }
  if (!factor || factor.enabled !== true) {
    const r = enrollmentRefusal('A Second Factor Is Required For Platform Admin Actions. Turn It On In Settings');
    refuse(res, r.status, r.body);
    return false;
  }
  const proof = await verifyAdminSecondFactor(req, userId, { ...d, loadFactor: async () => factor });
  if (proof.ok) {
    req.adminSecondFactor = { kind: 'mfa', userId, trustedDevice: proof.trustedDevice, issuedAt: proof.issuedAt, method: proof.method };
    return true;
  }
  refuse(res, proof.status, proof.body);
  return false;
}

export function isPlatformAdminProfile(profile) {
  if (!profile) return false;
  if (profile.is_admin === true) return true;
  return typeof profile.role === 'string' && PLATFORM_ADMIN_ROLES.includes(profile.role.toLowerCase());
}

/**
 * @param {Function} handler  the Next.js API handler
 * @param {object} [options]
 * @param {'writes'|'all'|'trivia-content'} [options.secondFactor='writes'] which methods need the proof
 * @param {string} [options.triviaContentRoute] exact owning route for the named
 *        Trivia content policy; missing/mismatched bindings stay strict
 * @param {'always'|'handler'} [options.adminSession='always'] 'always' = the wrapper
 *        itself requires a verified platform-admin session on every method.
 *        'handler' = the route authorises non-admin staff or a machine secret
 *        itself; only for routes on the law test's list.
 * @param {string[]} [options.machine=['admin-route-secret']] header credentials that
 *        stand in for a human session
 * @param {object} [deps] test seam only
 */
export function withAdminSecondFactor(handler, options = {}, deps) {
  if (typeof handler !== 'function') throw new Error('withAdminSecondFactor(handler)');
  const secondFactor = options.secondFactor === 'all' || options.secondFactor === 'trivia-content'
    ? options.secondFactor : 'writes';
  const triviaContentRoute = typeof options.triviaContentRoute === 'string' ? options.triviaContentRoute : null;
  // Anything other than the exact opt-out is the strict rule. A typo cannot open a route.
  const adminSession = options.adminSession === 'handler' ? 'handler' : 'always';
  const machine = Array.isArray(options.machine) ? options.machine : ['admin-route-secret'];

  async function adminSecondFactorRoute(req, res) {
    const d = { ...(await defaultDeps()), ...(deps || {}) };
    const method = String(req?.method || 'GET').toUpperCase();
    const pathname = typeof req?.url === 'string' ? req.url.split('?')[0] : '';
    const contentOperation = secondFactor === 'trivia-content' && pathname === triviaContentRoute
      ? triviaContentOperation(pathname, method, req?.body) : null;
    const needsProof = secondFactor === 'all' || (!READ_METHODS.has(method) && !contentOperation);
    const needsAdmin = adminSession === 'always';

    if (!needsProof && !needsAdmin && !contentOperation) {
      req.adminSecondFactor = { kind: 'none' };
      return handler(req, res);
    }

    const credential = await verifiedMachineCredential(req, machine, d.env);
    if (credential) {
      req.adminSecondFactor = { kind: 'machine', credential };
      return handler(req, res);
    }

    let session;
    try {
      session = await d.getUser(req);
    } catch (err) {
      console.warn('[adminSecondFactor] session check failed - refusing:', err?.message || err);
      session = { user: null, unavailable: true };
    }
    if (!session?.user?.id) {
      return session?.unavailable
        ? refuse(res, 503, { error: 'Sign In Could Not Be Checked. Try Again', code: 'auth_unavailable' })
        : refuse(res, 401, { error: 'Not Authenticated', code: 'unauthorized' });
    }
    const userId = session.user.id;

    if (needsAdmin) {
      let profile;
      try {
        profile = await d.loadProfile(userId);
      } catch (err) {
        console.warn('[adminSecondFactor] profile lookup failed - refusing:', err?.message || err);
        return refuse(res, 503, { error: 'Admin Access Could Not Be Checked. Try Again', code: 'auth_unavailable' });
      }
      if (!isPlatformAdminProfile(profile)) {
        return refuse(res, 403, { error: 'Admin Access Required', code: 'forbidden' });
      }
    }

    if (!needsProof) {
      req.adminSecondFactor = {
        kind: 'none', userId,
        ...(contentOperation ? { policy: 'trivia-content', operation: contentOperation } : {}),
      };
      return handler(req, res);
    }

    const proof = await verifyAdminSecondFactor(req, userId, d);
    if (!proof.ok) return refuse(res, proof.status, proof.body);
    req.adminSecondFactor = {
      kind: 'mfa',
      userId,
      trustedDevice: proof.trustedDevice,
      issuedAt: proof.issuedAt,
      method: proof.method,
    };
    return handler(req, res);
  }
  adminSecondFactorRoute.adminSecondFactor = Object.freeze({
    secondFactor, adminSession, machine: [...machine],
    ...(secondFactor === 'trivia-content' ? { triviaContentRoute } : {}),
  });
  return adminSecondFactorRoute;
}

/**
 * Test seam only: replace the session, factor and profile lookups for route
 * files that are loaded whole in a test. Pass null to restore. Production code
 * never calls this, and the law test refuses a call to it outside __tests__.
 */
export function _setAdminSecondFactorDepsForTests(deps = null) {
  _testDeps = deps;
  _db = null;
}

export default withAdminSecondFactor;
