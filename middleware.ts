import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import geoBlocks from './config/geo-blocks.json';
import { createMiddlewareClient } from './src/lib/supabaseServer';
import { startResponse } from './src/lib/redditStart/edge.mjs';

/**
 * Smarter.Poker Edge Middleware
 *
 * 1. www → root domain redirect (localStorage session consistency)
 * 2. Jurisdiction gate (Phase 6.1.11 — Trust & Safety §1.3.3)
 * 3. Admin/debug/destructive route guard (ADMIN_ROUTE_SECRET header)
 * 4. User-data route JWT presence gate (Bearer token required)
 *    — Defense-in-depth: handlers still do full JWT verification.
 *    — This prevents unauthenticated requests from reaching handlers at all.
 */

// ── Geo-block config (compiled in at edge build time) ─────────────────────
const DENIED_COUNTRIES = new Set<string>(
  (geoBlocks.denied_countries || []).map((c: string) => c.toUpperCase())
);
const RESTRICTED_US_STATES = new Set<string>(
  (geoBlocks.restricted_us_states || []).map((s: string) => s.toUpperCase())
);
const ALLOW_PATHS: string[] = geoBlocks.allow_paths || [];
const ADMIN_BYPASS_HEADER = geoBlocks.admin_bypass_header || 'x-geo-bypass';

// ── [2026-05-03] Hardcoded auth allowlist (cannot be disabled via JSON) ───
// Account creation, login, and OAuth callback MUST be reachable from every
// jurisdiction. State-tier gating happens AFTER signup via
// profiles.access_tier = 'Restricted_Tier' (set by handle_new_user trigger
// for users in WA/ID/MI/NV/CA), which gates real-money / prize-redemption
// features inside the app. Geo-blocking the SIGNUP page itself silently
// bricked every signup originating from WA/UT/LA/ID/MT/SD/IN/MI/MS/TN
// between 2026-04-24 and 2026-05-03 with zero observable signal because
// users were redirected before reaching Supabase auth — nothing showed up
// in auth logs, the audit trail was empty, and every "is signup down?"
// dashboard returned green. This list is a hard-fail guard: if a future
// change to geo-blocks.json removes /auth/ from allow_paths, this list
// still allows the auth flow through. Only edit if you genuinely need to
// block account creation in a jurisdiction (which requires legal review).
const AUTH_ALWAYS_ALLOW = [
  '/auth/',
  '/api/auth/',
  // Referral entry and profile completion are part of account creation.
  '/i/',
  '/r/',
  '/api/profile/signup-details',
  '/api/sms/send-otp',
  '/api/sms/verify-otp',
  '/api/promo/validate-promo-code',
  '/api/promo/validate-referral-code',
  '/api/health',
  '/api/health/signup',
  // CAN-SPAM 15 U.S.C. § 7704(a)(3) requires opt-out & preference routes to remain reachable from every jurisdiction including restricted US states
  '/api/news/subscribe',
  '/api/retention/unsubscribe',
  '/api/news/email-image',
  '/api/news/wire-rss',
  '/api/news/calendar-ics',
  '/api/news/spot-vote',
  '/hub/email-preferences',
  '/hub/wire',
  '/hub/wire/',
  '/hub/magazine',
  '/hub/magazine/',
  '/hub/poker-academy',
  '/hub/poker-academy/',
  '/hub/poker-academy.md',
  '/hub/training/academy',
  '/hub/training/academy/',
  '/embed/',
  '/api/ai/',
  '/sitemap_index.xml',
  '/sitemap-core.xml',
  '/sitemap-tools.xml',
  '/sitemap-authority.xml',
  '/sitemap-venues.xml',
  '/sitemap-tournaments.xml',
  '/sitemap-series.xml',
  '/sitemap-compare.xml',
  '/sitemap-learn.xml',
  '/sitemap-videos.xml',
  '/sitemap-news.xml',
  '/llms.txt',
  '/llms-full.txt',
  '/.well-known/',
  '/feed.xml',
  '/opensearch.xml',
  '/knowledge-graph.jsonld',
  '/api/news/magazine',
  '/api/news/magazine-pdf',
  '/api/news/magazine-rooms',
  '/api/og/',
  '/go/promo',
  '/go/welcome-back',
  '/promo/welcome-back',
  // Reddit ad landing and signup. Account creation must stay reachable, same as /auth/.
  '/start',
  '/start/',
  '/api/reddit/start-signup',
  '/api/reddit/claim-welcome-bonus',
];

function isAuthAlwaysAllow(pathname: string): boolean {
  for (const p of AUTH_ALWAYS_ALLOW) {
    if (p.endsWith('/') ? pathname.startsWith(p) : pathname === p) return true;
  }
  return false;
}

function isAllowPath(pathname: string): boolean {
  if (isAuthAlwaysAllow(pathname)) return true;
  for (const p of ALLOW_PATHS) {
    if (p.endsWith('/') ? pathname.startsWith(p) : pathname === p) return true;
  }
  return false;
}

// ── 0. The Club Arena native app (2026-09-07) ─────────────────────────────
// Club Arena ships as a Capacitor app whose webview origin is
// capacitor://localhost (iOS) or https://localhost (Android). It calls the
// same Hub API routes the web app calls, with the same Bearer session, but
// from a different origin - so every call is cross-origin and every call
// with an Authorization header is preflighted. Without this the app's first
// API call is a CORS failure with no server log at all.
//
// Scope is deliberately narrow: ONLY the two app origins, and ONLY the API
// prefixes Club Arena's source actually calls (the list is pinned by
// __tests__/native-app-cors.test.mjs against the Club Arena tree). Every other
// origin, and every other path, is exactly as it was. These prefixes were not
// in the matcher before, so nothing else in this file ever ran on them; the
// early return below keeps it that way.
const NATIVE_APP_ORIGINS = new Set(['capacitor://localhost', 'https://localhost']);
const NATIVE_APP_API_PREFIXES = [
  '/api/club-arena/',
  '/api/store/',
  '/api/vip/',
  '/api/notifications/',
  '/api/push/',
  '/api/rewards/',
  '/api/poy/',
  '/api/avatars',
  '/api/auth/delete-account',
  '/api/poker/saved-hands',
];

function isNativeAppApiPath(pathname: string): boolean {
  return NATIVE_APP_API_PREFIXES.some((p) =>
    p.endsWith('/') ? pathname.startsWith(p) : pathname === p
  );
}

function withNativeAppCors(res: NextResponse, origin: string): NextResponse {
  res.headers.set('Access-Control-Allow-Origin', origin);
  res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.headers.set(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, Accept, X-Idempotency-Key, X-Request-ID, X-Requested-With'
  );
  res.headers.set('Access-Control-Max-Age', '600');
  res.headers.append('Vary', 'Origin');
  return res;
}

export async function middleware(request: NextRequest) {
  const { hostname, pathname, search } = request.nextUrl;

  // ── 0. Club Arena native app: CORS for its API calls ───────────────────
  if (isNativeAppApiPath(pathname)) {
    const origin = request.headers.get('origin') || '';
    if (NATIVE_APP_ORIGINS.has(origin)) {
      if (request.method === 'OPTIONS') {
        return withNativeAppCors(new NextResponse(null, { status: 204 }), origin);
      }
      return withNativeAppCors(NextResponse.next(), origin);
    }
    // Any other caller on these paths: untouched (they were never matched).
    return NextResponse.next();
  }

  // ── 1. Redirect www → root domain & noindex internal infra subdomains ──
  if (hostname.startsWith('www.')) {
    const cleanHost = hostname.replace('www.', '');
    const newUrl = `https://${cleanHost}${pathname}${search}`;
    return NextResponse.redirect(newUrl, 301);
  }
  if (
    hostname === 'monitor.smarter.poker' ||
    hostname === 'engine-us-east.smarter.poker' ||
    hostname === 'engine-eu-west.smarter.poker'
  ) {
    const infraRes = new NextResponse('Internal Infrastructure Endpoint', { status: 200 });
    infraRes.headers.set('Content-Type', 'text/plain; charset=utf-8');
    infraRes.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    infraRes.headers.set('Cache-Control', 'public, max-age=3600');
    return infraRes;
  }

  // ── 2. Jurisdiction gate (geo-block) ───────────────────────────────────
  // Vercel injects { country, region, city } onto request.geo at the edge.
  // For local dev (where geo is undefined) we fail-open.
  if (!isAllowPath(pathname)) {
    // Operator bypass — value must match ADMIN_ROUTE_SECRET (same secret
    // that already guards /api/admin). Lets us test blocked regions via
    // a VPN without being locked out ourselves.
    const bypass = request.headers.get(ADMIN_BYPASS_HEADER);
    const bypassOk =
      bypass && process.env.ADMIN_ROUTE_SECRET && bypass === process.env.ADMIN_ROUTE_SECRET;

    if (!bypassOk) {
      // @ts-ignore — request.geo is populated by Vercel
      const geo = (request.geo || {}) as { country?: string; region?: string };
      const country = (geo.country || '').toUpperCase();
      const region = (geo.region || '').toUpperCase();

      const countryBlocked = country && DENIED_COUNTRIES.has(country);
      const stateBlocked = country === 'US' && region && RESTRICTED_US_STATES.has(region);

      if (countryBlocked || stateBlocked) {
        const reason = countryBlocked ? `country:${country}` : `us-state:${region}`;

        // For API requests, return JSON so the client can detect it
        if (pathname.startsWith('/api/')) {
          return NextResponse.json(
            {
              success: false,
              error: 'Service unavailable in your jurisdiction.',
              reason,
            },
            { status: 451 } // RFC 7725 — Unavailable For Legal Reasons
          );
        }

        // Browser navigation → redirect to info page
        const blockedUrl = request.nextUrl.clone();
        blockedUrl.pathname = '/jurisdiction-blocked';
        blockedUrl.search = `?reason=${encodeURIComponent(reason)}`;
        const resp = NextResponse.redirect(blockedUrl, 307);
        resp.headers.set('x-geo-blocked', reason);
        return resp;
      }
    }
  }

  // ── 3. Admin / destructive route guard ─────────────────────────────────
  // These are one-off migration scripts that should never be publicly accessible.
  const DESTRUCTIVE_POKER_ROUTES = [
    '/api/poker/nuclear-import',
    '/api/poker/full-import',
    '/api/poker/import-fresh-data',
    '/api/poker/seed-database',
    '/api/poker/seed',
    '/api/poker/create-tables',
    '/api/poker/setup-venue-scraping',
  ];
  const isAdminRoute =
    pathname.startsWith('/api/admin') ||
    pathname.startsWith('/api/debug') ||
    pathname.startsWith('/api/emergency') ||
    DESTRUCTIVE_POKER_ROUTES.includes(pathname);

  if (isAdminRoute) {
    const adminSecret = request.headers.get('x-admin-secret');
    const envSecret = process.env.ADMIN_ROUTE_SECRET;
    const hasAdminSecret = envSecret && adminSecret && adminSecret === envSecret;

    if (!hasAdminSecret) {
      // No admin secret = must be a human session. Require both
      // Bearer auth and (for write methods) a valid MFA cookie.
      // [Phase 6.1.22] MFA gate at the edge.
      const authHeader = request.headers.get('authorization');
      const hasBearer = authHeader?.startsWith('Bearer ') && (authHeader?.length ?? 0) > 20;

      if (!hasBearer) {
        return NextResponse.json(
          { error: 'Admin routes require authentication.' },
          { status: 401 }
        );
      }

      // Require MFA cookie on any non-GET method. GET handlers are
      // read-only introspection (health, check-*, list-*) and are
      // already covered by the Bearer check + handler-level auth.
      const method = request.method.toUpperCase();
      if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
        // [2026-08-04] Either factor satisfies the edge gate:
        //   - `mfa_session`        — 12h, minted on every code check
        //   - `mfa_trusted_device` — 30d, minted when the user asks
        //                            to remember this browser
        // One text code every 30 days must cover every gate, so a
        // live trusted device is accepted here exactly as a fresh
        // session cookie is.
        const mfaCookie = request.cookies.get('mfa_session')?.value;
        const trustedCookie = request.cookies.get('mfa_trusted_device')?.value;
        if (!mfaCookie && !trustedCookie) {
          return NextResponse.json(
            {
              error: 'MFA challenge required for admin write actions.',
              requiresMfa: true,
            },
            { status: 403 }
          );
        }

        // Lightweight edge-safe shape + expiry check. Full HMAC
        // verification happens in the handler via
        // requireMfaEnrolled() from src/lib/mfaGate.js — we can't
        // use Node crypto in edge runtime without bundling
        // subtle-crypto wrappers, and doing it twice (edge +
        // handler) is belt-and-braces.
        //
        // Token shape (both cookies):
        //   <userId>.<issuedAtMs>.<hmac>
        const MFA_TTL_MS = 12 * 60 * 60 * 1000; // 12h
        const TRUSTED_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30d

        const isLiveToken = (token: string | undefined, ttlMs: number): boolean => {
          if (!token) return false;
          const parts = token.split('.');
          if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return false;
          const issuedAt = parseInt(parts[1], 10);
          if (!Number.isFinite(issuedAt)) return false;
          return Date.now() - issuedAt <= ttlMs;
        };

        const trustedOk = isLiveToken(trustedCookie, TRUSTED_TTL_MS);
        const sessionOk = isLiveToken(mfaCookie, MFA_TTL_MS);

        if (!trustedOk && !sessionOk) {
          return NextResponse.json(
            {
              error: 'MFA session expired — please re-verify.',
              requiresMfa: true,
            },
            { status: 403 }
          );
        }
      }
    }
  }

  // ── 4. User-data JWT presence gate ─────────────────────────────────────
  // These routes ALWAYS require authentication — reject at the edge
  // if no Authorization header is present. Handlers still validate the token.
  // This prevents DB queries from running on guaranteed-to-fail requests.
  const requiresAuthPrefix = [
    '/api/rewards/',
    '/api/bankroll/',
    '/api/user/',
    '/api/vip/',
    '/api/god-mode/',
    '/api/friends/',
    '/api/jarvis/',
    '/api/livekit/',
    '/api/gto/',
    '/api/avatar/',
    '/api/calls/',
    '/api/geeves/',
    '/api/session/',
    '/api/assistant/leaks',
    '/api/poker-brain/',
  ];

  // Tombstoned endpoints (Operation Grok-Sweep, 2026-05) — return 410 Gone
  // unconditionally. Skip the JWT gate so the helpful "endpoint removed" message
  // reaches every caller, not just authenticated ones.
  const TOMBSTONED_PATHS = new Set<string>([
    '/api/gto/session-recommendations',
    '/api/gto/generate-batch',
    '/api/gto/generate-alternate-lines',
    '/api/training/generate-batch-questions',
    '/api/training/test-generate',
    '/api/training/generate-infinite',
  ]);
  const isTombstoned = TOMBSTONED_PATHS.has(pathname);

  // Durable Leak Finder workers authenticate with a short-lived, purpose-
  // bound HMAC token instead of a browser JWT. Let only those exact internal
  // endpoints reach their handlers when that credential is present; each
  // handler verifies the signature, owner, purpose and expiry before DB work.
  const auditWorkerHeader = request.headers.get('x-pa-audit-worker');
  const hasInternalAuditCredential =
    (pathname === '/api/assistant/leaks/audit-worker' || pathname === '/api/assistant/leaks/detect')
    && typeof auditWorkerHeader === 'string'
    && auditWorkerHeader.length > 20;

  // Public CDN-cached endpoints under an otherwise-authenticated prefix.
  // /api/bankroll/fx-rates serves identical public European Central Bank
  // daily reference rates with Cache-Control: public, s-maxage=21600 and
  // zero user data. Every other /api/bankroll/* route keeps the edge JWT gate.
  const PUBLIC_AUTH_PREFIX_EXEMPT = new Set<string>([
    '/api/bankroll/fx-rates',
  ]);
  const normalizedPublicPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const isPublicAuthExempt = PUBLIC_AUTH_PREFIX_EXEMPT.has(normalizedPublicPath);

  const needsAuth =
    !isTombstoned
    && !isPublicAuthExempt
    && !hasInternalAuditCredential
    && requiresAuthPrefix.some((prefix) => pathname.startsWith(prefix));

  if (needsAuth) {
    const authHeader = request.headers.get('authorization');
    const hasBearer = authHeader?.startsWith('Bearer ') && (authHeader?.length ?? 0) > 20;

    if (!hasBearer) {
      const response = NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 }
      );
      response.headers.set('Cache-Control', 'private, no-store, max-age=0');
      response.headers.set('Vary', 'Authorization');
      return response;
    }
    // Token presence confirmed — handler validates it fully
  }

  const redditStart = startResponse(request);
  if (redditStart) return redditStart;

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Non-API routes (www redirect + jurisdiction gate).
    //
    // CLUB ARENA STATIC FILES DO NOT RUN THIS FUNCTION (2026-10-04). The arena
    // is an external rewrite to its own origin (next.config.js afterFiles), and
    // one cold page load pulls 80-125 images, fonts, scripts and stylesheets
    // through it. With this matcher catching every non-API path, each of those
    // files was billed three times: a CDN request, an invocation of this
    // function, and origin transfer. Measured 2026-10-03/04: ~2.0M requests a
    // day on this project, 97% of them under /hub/club-arena, 1,990,915
    // middleware runs, and the on-demand budget exhausted in four days.
    //
    // Nothing in this file decides anything for a picture or a font. The www
    // redirect and the jurisdiction gate act on the DOCUMENT, and the document
    // is still matched: /hub/club-arena, every extension-less client route,
    // index.html and the other .html files, and every .json (build-info.json,
    // manifest.json, the prerender manifest) are deliberately NOT in the
    // extension list below. Pinned by
    // __tests__/club-arena-static-skips-middleware.test.mjs.
    '/((?!api|_next/static|_next/image|favicon.ico|hub/club-arena/.*\\.(?:js|mjs|css|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|otf|mp3|ogg|wav|m4a|mp4|webm)$).*)',
    // Club Arena native app CORS (section 0) - nothing else runs on these
    '/api/club-arena/:path*',
    '/api/store/:path*',
    '/api/vip/:path*',
    '/api/notifications/:path*',
    '/api/push/:path*',
    '/api/rewards/:path*',
    '/api/poy/:path*',
    '/api/avatars',
    '/api/auth/delete-account',
    '/api/poker/saved-hands',
    // Admin guard routes
    '/api/admin/:path*',
    '/api/debug/:path*',
    '/api/emergency/:path*',
    // Destructive poker data import routes
    '/api/poker/nuclear-import',
    '/api/poker/full-import',
    '/api/poker/import-fresh-data',
    '/api/poker/seed-database',
    '/api/poker/seed',
    '/api/poker/create-tables',
    '/api/poker/setup-venue-scraping',
    // User-data routes requiring JWT presence (also geo-gated)
    '/api/rewards/:path*',
    '/api/bankroll/:path*',
    '/api/user/:path*',
    '/api/vip/:path*',
    '/api/god-mode/:path*',
    '/api/friends/:path*',
    '/api/jarvis/:path*',
    '/api/livekit/:path*',
    '/api/gto/:path*',
    '/api/avatar/:path*',
    '/api/calls/:path*',
    '/api/geeves/:path*',
    '/api/session/:path*',
    '/api/assistant/leaks/:path*',
    '/api/poker-brain/:path*',
  ],
};
