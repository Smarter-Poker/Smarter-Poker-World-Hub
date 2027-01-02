import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import geoBlocks from './config/geo-blocks.json';
import { createMiddlewareClient } from './src/lib/supabaseServer';
import { startResponse } from './src/lib/redditStart/edge.mjs';
import { paidAcademyRedirect } from './src/lib/academy/paidAcademyEntry.mjs';
import { presentsDecoy, requestAddress } from './src/lib/security/decoyCredentials.mjs';
import { isTriviaContentPost } from './src/lib/trivia/contentOperationPolicy.mjs';
import {
  MFA_SESSION_COOKIE,
  MFA_TRUSTED_DEVICE_COOKIE,
  constantTimeSecretEquals,
  mfaRefusalMessage,
  resolveMfaSigningSecret,
  unverifiedBearerSubject,
  verifyMfaProofCookies,
  totpProofFromClaims,
  unverifiedBearerClaims,
} from './src/lib/adminMfaProof.js';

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
  '/join/',
  '/club-invite',
  '/club-invite/',
  '/api/commander-invite/',
  // Club Commander public QR registration pre-fill, member digital pass,
  // counter iPad companion display, and Apple/Google Wallet pass routes.
  // Live poker-club players and counter displays in restricted US states and
  // international venues must reach these routes without a 307 to
  // /jurisdiction-blocked before vercel.json proxies them to Club Commander.
  '/commander',
  '/commander/',
  '/commander/prefill',
  '/commander/demo',
  '/api/commander/demo',
  '/club-commander',
  '/club-commander/',
  '/club-commander/demo',
  '/club-commander/demo.md',
  '/preview/',
  '/partners',
  '/partner/',
  '/commander/pass',
  '/commander/pass/',
  '/commander/desk-display',
  '/commander/clock-setup',
  '/commander/displays/',
  '/commander/td/',
  '/commander/tournaments/',
  '/audio/announcements/',
  // Read-only venue offerings and authenticated/card-secret member rewards lookup.
  '/commander/rewards',
  '/api/commander/displays/live-clock',
  '/api/commander/tournaments/',
  '/api/commander/public/venue-offerings',
  '/api/commander/memberships/public-rewards',
  '/api/commander/memberships/mobile-checkout',
  '/api/commander/public/member-prefill',
  '/api/commander/public/member-pass',
  '/api/commander/public/member-pass-wallet',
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
  '/api/retention/weekly-games-unsubscribe',
  '/api/retention/weekly-games-confirm',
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
  '/embed-sdk.js',
  '/tools/embeds',
  '/tools/embeds.md',
  '/charity',
  '/charity.md',
  '/charity/',
  '/leagues',
  '/leagues.md',
  '/leagues/',
  '/league/',
  '/recap',
  '/recap/',
  '/tv/',
  '/table-scan/',
  '/table-tent/',
  '/guides/charity-poker-by-state',
  '/guides/charity-poker-by-state.md',
  '/guides/charity-poker-by-state/',
  '/templates/charity-poker-blind-structure',
  '/templates/charity-poker-blind-structure.md',
  '/api/ai/',
  '/sitemap.xml',
  '/sitemap_index.xml',
  '/sitemap-guides.xml',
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
  // The magazine's own anonymous reader counts: a reader anywhere counts.
  '/api/news/magazine-event',
  '/api/og/',
  '/go/promo',
  '/go/welcome-back',
  // Magazine sponsor tracked links (pages/go/s/[id].js): a printed QR sends a
  // reader to the sponsor from anywhere, like the magazine itself.
  '/go/s/',
  '/promo/welcome-back',
  // Reddit ad landing and signup. Account creation must stay reachable, same as /auth/.
  '/start',
  '/start/',
  '/api/reddit/start-signup',
  '/api/reddit/claim-welcome-bonus',
  // PWA install assets must stay reachable from every jurisdiction, including
  // logged-out app-directory crawlers. The matcher below already skips these
  // files; this list is the second guard if a later matcher change puts them
  // back on the edge.
  '/manifest.json',
  '/icons/',
  '/screenshots/',
];

function isAuthAlwaysAllow(pathname: string): boolean {
  // Only the numeric venue detail route, not arbitrary children or lookalikes.
  if (/^\/commander\/rewards\/(?:[1-9]\d{0,15}\/?|)$/.test(pathname)) return true;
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
  '/api/offerwall/',
  '/api/player-survey/',
  '/api/account/',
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
    'Authorization, Content-Type, Accept, X-Idempotency-Key, X-Request-ID, X-Requested-With, X-Smarter-Native-App'
  );
  res.headers.set('Access-Control-Max-Age', '600');
  res.headers.append('Vary', 'Origin');
  return res;
}

// [2026-12-08, review F1.12] /api/rewards/* AND /api/vip/* ARE NOT GATED HERE.
// Sections 2 and 4 below and the matcher still list both prefixes ("also
// geo-gated"), but the section 0 return added on 2026-09-07 ends this function
// for every caller of the app prefixes, web and app alike, before either gate.
// It was written on the belief that none of these paths had ever been matched;
// these two had. It is left as it is on purpose:
//   - sign-in: every handler under both prefixes verifies the session itself
//     and answers 401 without one. That is pinned, file by file and by running a handler,
//     in __tests__/internal-routes-need-a-real-credential.test.mjs, so a new
//     route there cannot rely on an edge check that never runs;
//   - jurisdiction: turning the gate back on would start answering 451 to the
//     native app in the restricted US states (config/geo-blocks.json says
//     state gating belongs at purchase and redemption time, inside the app).
//     That is a product decision, not a repair, and it is recorded as open in
//     .agent/audits/2026-12-08-admin-second-factor-and-internal-routes.md.
// Do not read the two lists below as protection for these prefixes.
const BOTID_PATH_PREFIX = '/149e9513-01fa-4fb0-aad4-566afd725d1b/';

// First-party Meta attribution cookie constants & helpers (kept inline here,
// matching BOTID_PATH_PREFIX above and pinned against src/lib/meta/attributionCookie.mjs,
// so the Edge bundle and strict middleware VM test harnesses need no new import).
const META_ATTR_COOKIE_NAME = 'sp_meta_attr';
const META_ATTR_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;
const META_FBCLID_RE = /^[A-Za-z0-9._-]{8,220}$/;
const META_LEAD_ID_RE = /^[0-9]{6,32}$/;
const META_UTM_RE = /^[A-Za-z0-9._:+/@ -]{1,120}$/;

function cleanMetaAttrToken(value: string | null | undefined, maxLen: number, re: RegExp): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen || !re.test(trimmed)) return '';
  return trimmed;
}

function attachMetaAttrCookie(request: NextRequest, response: NextResponse): NextResponse {
  if (request.nextUrl.pathname.startsWith('/api/')) return response;
  const rawSearch = request.nextUrl.search || '';
  if (!rawSearch) return response;
  const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
  const fbclid = cleanMetaAttrToken(params.get('fbclid'), 220, META_FBCLID_RE);
  const leadId = cleanMetaAttrToken(params.get('lead_id') || params.get('leadgen_id'), 32, META_LEAD_ID_RE);
  const utmSource = cleanMetaAttrToken(params.get('utm_source'), 120, META_UTM_RE);
  const utmMedium = cleanMetaAttrToken(params.get('utm_medium'), 120, META_UTM_RE);
  const utmCampaign = cleanMetaAttrToken(params.get('utm_campaign'), 120, META_UTM_RE);
  const utmContent = cleanMetaAttrToken(params.get('utm_content'), 120, META_UTM_RE);
  const utmTerm = cleanMetaAttrToken(params.get('utm_term'), 120, META_UTM_RE);
  if (!fbclid && !leadId && !utmSource && !utmMedium && !utmCampaign && !utmContent && !utmTerm) {
    return response;
  }
  let existing: Record<string, unknown> = {};
  const rawExisting = request.cookies.get(META_ATTR_COOKIE_NAME)?.value || '';
  if (rawExisting && rawExisting.length <= 1500) {
    try {
      const parsed = JSON.parse(rawExisting);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        existing = parsed as Record<string, unknown>;
      }
    } catch {
      existing = {};
    }
  }
  const merged: Record<string, unknown> = {
    ts: Number.isFinite(Number(existing.ts)) && Number(existing.ts) > 0 ? Math.floor(Number(existing.ts)) : Date.now(),
  };
  const pickFirst = (key: string, val: string, maxLen: number, re: RegExp) => {
    const prev = cleanMetaAttrToken(typeof existing[key] === 'string' ? (existing[key] as string) : '', maxLen, re);
    const chosen = prev || val;
    if (chosen) merged[key] = chosen;
  };
  const pickLatest = (key: string, val: string, maxLen: number, re: RegExp) => {
    const prev = cleanMetaAttrToken(typeof existing[key] === 'string' ? (existing[key] as string) : '', maxLen, re);
    const chosen = val || prev;
    if (chosen) merged[key] = chosen;
  };
  pickLatest('fbclid', fbclid, 220, META_FBCLID_RE);
  pickLatest('leadId', leadId, 32, META_LEAD_ID_RE);
  pickFirst('utmSource', utmSource, 120, META_UTM_RE);
  pickFirst('utmMedium', utmMedium, 120, META_UTM_RE);
  pickFirst('utmCampaign', utmCampaign, 120, META_UTM_RE);
  pickFirst('utmContent', utmContent, 120, META_UTM_RE);
  pickFirst('utmTerm', utmTerm, 120, META_UTM_RE);

  const serialized = JSON.stringify(merged);
  if (!serialized || serialized.length > 1500) return response;
  const hostname = (request.nextUrl.hostname || '').trim().toLowerCase().replace(/:\d+$/, '');
  const domain = hostname === 'smarter.poker' || hostname.endsWith('.smarter.poker') ? '.smarter.poker' : undefined;
  const secure = hostname !== 'localhost' && !hostname.startsWith('127.');
  response.cookies.set(META_ATTR_COOKIE_NAME, serialized, {
    path: '/',
    maxAge: META_ATTR_MAX_AGE_SECONDS,
    sameSite: 'lax',
    secure,
    httpOnly: false,
    ...(domain ? { domain } : {}),
  });
  return response;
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

  // ── 0b. Vercel BotID's own same-origin script and proxy (2026-12-11) ───
  // BOTID_PATH_PREFIX is declared just above this function (equal to
  // src/lib/security/frontDoor.mjs, pinned by
  // __tests__/front-door-bot-and-abuse-blocking.test.mjs; written here rather
  // than imported so the edge bundle and its test harness need no new import).
  // Rewritten to Vercel by next.config.js withBotId. Never redirected or
  // jurisdiction-gated: a person in a restricted region can still sign in
  // (AUTH_ALWAYS_ALLOW), and their browser must be able to load the check.
  if (pathname.startsWith(BOTID_PATH_PREFIX)) {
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

  // Paid traffic for the training and learn campaigns lands on the Poker
  // Academy, query string untouched (src/lib/academy/paidAcademyEntry.mjs).
  // Before the jurisdiction gate: the Academy is always reachable.
  const paidAcademy = paidAcademyRedirect(pathname, search, request.method);
  if (paidAcademy) {
    const target = request.nextUrl.clone();
    const queryAt = paidAcademy.indexOf('?');
    target.pathname = queryAt >= 0 ? paidAcademy.slice(0, queryAt) : paidAcademy;
    target.search = queryAt >= 0 ? paidAcademy.slice(queryAt) : '';
    const response = NextResponse.redirect(target, 307);
    response.headers.set('Cache-Control', 'private, no-store');
    return attachMetaAttrCookie(request, response);
  }

  // ── 2. Jurisdiction gate (geo-block) ───────────────────────────────────
  // Vercel injects { country, region, city } onto request.geo at the edge.
  // For local dev (where geo is undefined) we fail-open.
  if (!isAllowPath(pathname)) {
    // Operator bypass — value must match ADMIN_ROUTE_SECRET (same secret
    // that already guards /api/admin). Lets us test blocked regions via
    // a VPN without being locked out ourselves.
    const bypass = request.headers.get(ADMIN_BYPASS_HEADER);
    const bypassOk = await constantTimeSecretEquals(
      bypass || '',
      process.env.ADMIN_ROUTE_SECRET || ''
    );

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
    // Constant time, and an unset secret matches nothing.
    const hasAdminSecret = await constantTimeSecretEquals(adminSecret || '', envSecret || '');

    if (!hasAdminSecret) {
      // A planted decoy credential (src/lib/security/decoyCredentials.mjs) is
      // refused with this gate's normal 401 and its use recorded (one
      // Production Alert per source per hour). Anything else carries on to
      // the checks below unchanged. Variables are read by name for the edge.
      const decoy = await presentsDecoy(
        request.headers,
        {
          route: pathname,
          address: requestAddress(request.headers),
          userAgent: request.headers.get('user-agent'),
        },
        undefined,
        {
          CRON_SECRET: process.env.CRON_SECRET,
          ADMIN_API_KEY: process.env.ADMIN_API_KEY,
          ADMIN_ROUTE_SECRET: process.env.ADMIN_ROUTE_SECRET,
          INTERNAL_API_KEY: process.env.INTERNAL_API_KEY,
          WORKERS_CRON_SECRET: process.env.WORKERS_CRON_SECRET,
          NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
          SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
        } as unknown as NodeJS.ProcessEnv
      );
      if (decoy) {
        return NextResponse.json({ error: 'Admin routes require authentication.' }, { status: 401 });
      }

      // No admin secret = must be a human session. Require Bearer auth and,
      // except for the scoped Trivia policy below, proof on write methods.
      // [Phase 6.1.22] MFA gate at the edge.
      const authHeader = request.headers.get('authorization');
      const hasBearer = authHeader?.startsWith('Bearer ') && (authHeader?.length ?? 0) > 20;

      if (!hasBearer) {
        return NextResponse.json(
          { error: 'Admin routes require authentication.' },
          { status: 401 }
        );
      }

      // Require MFA cookie on non-read methods. GET handlers are
      // read-only introspection (health, check-*, list-*) and are
      // already covered by the Bearer check + handler-level auth.
      const method = request.method.toUpperCase();
      // Owner-approved content policy (2026-12-14): these exact POST paths
      // defer proof enforcement to withAdminSecondFactor, which verifies the
      // session and parsed action. Only edit preview/save and curate approve
      // omit MFA; quarantine, difficulty changes and unknown actions stay
      // strict. Keep the bearer/decoy checks above and all handler authority.
      const triviaContentPost = isTriviaContentPost(pathname, method);
      // [2026-12-11, wave 2] An authenticator-app sign-in (Supabase MFA,
      // aal2 with a 'totp' amr entry inside its 12 hours) is a second
      // factor too, and the preferred one. The edge cannot verify the
      // bearer's signature, so it only lets such a request through to the
      // handler, where src/lib/adminSecondFactor.js verifies the token and
      // checks the code was verified after the factor's last change (the
      // proof epoch). A forged aal2 claim dies there.
      const bearerClaims = unverifiedBearerClaims(authHeader || '');
      const authenticatorProof = totpProofFromClaims(bearerClaims, {
        expectedUserId: typeof bearerClaims?.sub === 'string' ? bearerClaims.sub : '',
      });
      if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && !triviaContentPost && !authenticatorProof.ok) {
        // [2026-08-04] Either factor satisfies the edge gate:
        //   - `mfa_session`        — 12h, minted on every code check
        //   - `mfa_trusted_device` — 30d, minted when the user asks
        //                            to remember this browser
        // One text code every 30 days must cover every gate, so a
        // live trusted device is accepted here exactly as a fresh
        // session cookie is.
        const mfaCookie = request.cookies.get(MFA_SESSION_COOKIE)?.value;
        const trustedCookie = request.cookies.get(MFA_TRUSTED_DEVICE_COOKIE)?.value;
        if (!mfaCookie && !trustedCookie) {
          return NextResponse.json(
            {
              error: 'MFA challenge required for admin write actions.',
              requiresMfa: true,
            },
            { status: 403 }
          );
        }

        // [2026-12-08, review F6.1 / F1.3 / F2.4] The cookie is VERIFIED
        // here, not looked at. This block used to accept any value shaped
        // `a.<recent number>.b` and say the HMAC "is verified in the
        // handler"; about forty admin handlers never did, so a copied
        // admin token plus a made-up cookie reached every admin write.
        //
        // Token (both cookies): <userId>.<issuedAtMs>.<proofEpoch>.<hex
        // hmac-sha256>, or the pre-epoch <userId>.<issuedAtMs>.<hex>.
        // THE PROOF EPOCH IS NOT CHECKED HERE (2026-12-10, F2.12): the edge
        // cannot read user_mfa_factors.proof_epoch, so this layer checks
        // signature, user and lifetime only. The handler's
        // src/lib/adminSecondFactor.js reads the current epoch and refuses a
        // proof signed before it was raised.
        // src/lib/adminMfaProof.js checks, with Web Crypto: the signature
        // (constant time), the lifetime, a not-in-the-future issue time,
        // and that the cookie was signed for the user the bearer names.
        // The edge cannot verify the bearer itself, so it binds to the
        // bearer's claimed subject; the handler verifies the same bearer
        // and re-checks the proof against the verified user
        // (src/lib/adminSecondFactor.js). No signing secret = refuse.
        // Each variable is read by name: the edge runtime guarantees
        // `process.env.NAME`, not enumeration of `process.env`.
        const signing = resolveMfaSigningSecret({
          MFA_SESSION_SECRET: process.env.MFA_SESSION_SECRET,
          SUPABASE_JWT_SECRET: process.env.SUPABASE_JWT_SECRET,
        });
        if (!signing) {
          return NextResponse.json(
            { error: mfaRefusalMessage('not_configured'), requiresMfa: true },
            { status: 503 }
          );
        }
        const proof = await verifyMfaProofCookies(
          { sessionToken: mfaCookie, trustedToken: trustedCookie },
          {
            secret: signing.secret,
            expectedUserId: unverifiedBearerSubject(authHeader || '') || '',
          }
        );

        if (!proof.ok) {
          return NextResponse.json(
            {
              error:
                proof.code === 'expired'
                  ? 'MFA session expired. Please re-verify.'
                  : 'MFA session could not be verified. Please re-verify.',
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
  if (redditStart) return attachMetaAttrCookie(request, redditStart);

  return attachMetaAttrCookie(request, NextResponse.next());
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
    //
    // PWA INSTALL ASSETS ALSO SKIP THIS FUNCTION (2026-12-23). An app
    // directory fetches /manifest.json plus the icons and screenshots it
    // names, often from a logged-out crawler. Those files must return 200
    // with their real content-type and no redirect. Pinned by
    // __tests__/pwa-install-assets-are-public.law.test.mjs.
    '/((?!api|_next/static|_next/image|favicon.ico|manifest\\.json$|icons/.*\\.(?:png|jpe?g|webp|svg|ico)$|screenshots/.*\\.png$|hub/club-arena/.*\\.(?:js|mjs|css|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|otf|mp3|ogg|wav|m4a|mp4|webm)$|audio/announcements/.*\\.(?:mp3|ogg|wav|m4a|webm)$).*)',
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
    '/api/offerwall/:path*',
    '/api/player-survey/:path*',
    '/api/account/:path*',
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
