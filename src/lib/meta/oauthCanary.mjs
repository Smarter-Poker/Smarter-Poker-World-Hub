/**
 * Daily Meta OAuth, Graph API Version & Pixel Health Canary (Observation-Only).
 *
 * Verifies end-to-end as an anonymous iOS Facebook In-App Browser (`FBAN/FBIOS`):
 *   1. `auth.smarter.poker/auth/v1/authorize?provider=facebook&scopes=public_profile`
 *      redirects to `facebook.com/dialog/oauth` with App ID `838993589254717` and
 *      deduplicated scopes (`email` + `public_profile`).
 *   2. Meta's OAuth dialog returns no "App not active", "not accessible right now",
 *      or "Feature Unavailable" errors, and checks `facebook-api-version` header
 *      against `MIN_SUPPORTED_GRAPH_MAJOR` for deprecation drift.
 *   3. `https://smarter.poker/` ships `fb:app_id=838993589254717`,
 *      `facebook-domain-verification=4biffukm6rd9wm7ogpjnepwrimua7c`, and does not
 *      reference retired orphaned dataset `2162276821049992`.
 *   4. `https://smarter.poker/data-deletion` responds HTTP 200, and the two
 *      callbacks Meta posts to can check a signature.
 */

export const EXPECTED_META_APP_ID = '838993589254717';
export const EXPECTED_META_DOMAIN_TOKEN = '4biffukm6rd9wm7ogpjnepwrimua7c';
export const EXPECTED_META_PIXEL_ID = '1146750628163022';
export const RETIRED_ORPHAN_PIXEL_ID = '2162276821049992';
export const MIN_SUPPORTED_GRAPH_MAJOR = 24;

export const FB_IAB_CANARY_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 [FBAN/FBIOS;FBAV/480.0.0.50.109;FBDV/iPhone16,1;FBMD/iPhone;FBSN/iOS;FBSV/18.0;FBSS/3;FBLC/en_US]';

export function parseGraphApiMajor(headerValue) {
  if (typeof headerValue !== 'string') return null;
  const match = headerValue.trim().match(/^v(\d+)(?:\.\d+)?$/i);
  return match ? Number(match[1]) : null;
}

/** A failure of signing in itself. Club Arena reads the same names in smarter_private.ca_owner_page_name. */
export const isSignInFailure = (failure) => /^(auth_authorize_|wrong_meta_app_id|missing_expected_scopes|meta_)/.test(String(failure));

/**
 * The canary runs once a day, so one bad answer would be the news of that day. When signing in
 * itself failed it is tried once more in the same run. Two failures in a row say so in the alert,
 * which is what sends it to the owner at once; a second try that works is the answer.
 */
export async function runConfirmedMetaOAuthCanary(options = {}, { waitMs = 15000, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const first = await runMetaOAuthCanary(options);
  if (!first.failures.some(isSignInFailure)) return { ...first, signInFailuresInARow: 0 };
  await wait(waitMs);
  const second = await runMetaOAuthCanary(options);
  return { ...second, durationMs: first.durationMs + second.durationMs, signInFailuresInARow: second.failures.some(isSignInFailure) ? 2 : 0 };
}

export const FB_LINK_PREVIEW_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

export async function runMetaOAuthCanary({
  fetchImpl = globalThis.fetch,
  authOrigin = 'https://auth.smarter.poker',
  siteOrigin = 'https://smarter.poker',
  timeoutMs = 10000,
  probeInviteCode = '',
} = {}) {
  const startedAt = Date.now();
  const failures = [];
  const warnings = [];
  const checks = {};
  let graphApiVersion = null;

  // 1. GoTrue authorize redirect contract
  let oauthDialogUrl = '';
  try {
    const authUrl = `${authOrigin}/auth/v1/authorize?provider=facebook&scopes=public_profile&redirect_to=${encodeURIComponent(`${siteOrigin}/auth/callback`)}`;
    const authRes = await fetchImpl(authUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': FB_IAB_CANARY_UA },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const loc = authRes.headers?.get?.('location') || '';
    checks.authorizeStatus = authRes.status;
    checks.authorizeLocation = loc ? loc.split('&state=')[0] : '';
    if (authRes.status < 300 || authRes.status >= 400 || !loc) {
      failures.push(`auth_authorize_no_redirect:${authRes.status}`);
    } else {
      let parsedLoc;
      try {
        parsedLoc = new URL(loc);
      } catch {
        parsedLoc = null;
      }
      if (!parsedLoc || !/facebook\.com$/i.test(parsedLoc.hostname)) {
        failures.push('auth_authorize_wrong_host');
      } else {
        const clientId = parsedLoc.searchParams.get('client_id');
        const scope = parsedLoc.searchParams.get('scope') || '';
        const scopeParts = scope.split(/[\s,+]+/).filter(Boolean);
        const uniqueScopes = new Set(scopeParts);
        checks.clientId = clientId;
        checks.scope = scope;
        if (clientId !== EXPECTED_META_APP_ID) {
          failures.push(`wrong_meta_app_id:${clientId || 'missing'}`);
        }
        if (!uniqueScopes.has('email') || !uniqueScopes.has('public_profile')) {
          failures.push(`missing_expected_scopes:${scope}`);
        }
        if (scopeParts.length !== uniqueScopes.size) {
          warnings.push(`duplicate_oauth_scopes:${scope}`);
        }
        oauthDialogUrl = loc;
      }
    }
  } catch (err) {
    failures.push(`auth_authorize_fetch_error:${err?.name || 'Error'}`);
  }

  // 2. Anonymous FB IAB OAuth dialog check + Graph API version header inspection
  if (oauthDialogUrl) {
    try {
      const fbRes = await fetchImpl(oauthDialogUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': FB_IAB_CANARY_UA,
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      checks.metaDialogStatus = fbRes.status;
      if (!fbRes.ok) {
        failures.push(`meta_dialog_http_${fbRes.status}`);
      }
      graphApiVersion = fbRes.headers?.get?.('facebook-api-version') || null;
      const deprecationHeader = fbRes.headers?.get?.('x-fb-deprecation') || '';
      checks.graphApiVersion = graphApiVersion;
      if (graphApiVersion) {
        const major = parseGraphApiMajor(graphApiVersion);
        if (major !== null && major < MIN_SUPPORTED_GRAPH_MAJOR) {
          warnings.push(`graph_api_version_drifted:${graphApiVersion}`);
        }
      }
      if (deprecationHeader) {
        warnings.push(`graph_api_deprecation_notice:${deprecationHeader.slice(0, 120)}`);
      }
      const fbHtml = await fbRes.text();
      if (/App not active/i.test(fbHtml) || /app is not accessible right now/i.test(fbHtml)) {
        failures.push('meta_app_not_active_error_detected');
      }
      if (/Feature Unavailable/i.test(fbHtml)) {
        failures.push('meta_feature_unavailable_error_detected');
      }
    } catch (err) {
      failures.push(`meta_dialog_fetch_error:${err?.name || 'Error'}`);
    }
  }

  // 3. Homepage live HTML Meta tags + absence of retired pixel ID
  try {
    const homeRes = await fetchImpl(`${siteOrigin}/`, {
      method: 'GET',
      headers: { 'User-Agent': FB_IAB_CANARY_UA },
      signal: AbortSignal.timeout(timeoutMs),
    });
    checks.homeStatus = homeRes.status;
    if (!homeRes.ok) {
      failures.push(`homepage_http_${homeRes.status}`);
    } else {
      const html = await homeRes.text();
      if (!html.includes(`content="${EXPECTED_META_APP_ID}"`)) {
        failures.push('missing_fb_app_id_meta_tag');
      }
      if (!html.includes(`content="${EXPECTED_META_DOMAIN_TOKEN}"`)) {
        failures.push('missing_facebook_domain_verification_tag');
      }
      if (html.includes(RETIRED_ORPHAN_PIXEL_ID)) {
        failures.push('retired_orphan_pixel_id_present_on_homepage');
      }
      const inlinePixelInit = html.match(/fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,20})['"]/i);
      if (inlinePixelInit && inlinePixelInit[1] !== EXPECTED_META_PIXEL_ID) {
        failures.push(`unexpected_pixel_id_on_homepage:${inlinePixelInit[1]}`);
      }
    }
  } catch (err) {
    failures.push(`homepage_fetch_error:${err?.name || 'Error'}`);
  }

  // 4. Dedicated /data-deletion compliance page availability
  try {
    const ddRes = await fetchImpl(`${siteOrigin}/data-deletion`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    });
    checks.dataDeletionStatus = ddRes.status;
    if (ddRes.status !== 200) {
      failures.push(`data_deletion_http_${ddRes.status}`);
    }
  } catch (err) {
    failures.push(`data_deletion_fetch_error:${err?.name || 'Error'}`);
  }

  // 4b. The callbacks Meta posts to. Until 2026-12-26 FACEBOOK_APP_SECRET was not
  // set in production, so both answered 503 to everybody, while this canary read
  // the page beside them and said ok. An unsigned request must be refused as
  // unsigned (400); it reads, records and closes nothing.
  for (const [name, path] of [['data_deletion', '/api/auth/facebook-data-deletion'], ['deauthorize', '/api/auth/facebook-deauthorize']]) {
    try {
      const res = await fetchImpl(`${siteOrigin}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'signed_request=canary.canary',
        signal: AbortSignal.timeout(timeoutMs),
      });
      checks[`${name}CallbackStatus`] = res.status;
      if (res.status === 503) failures.push(`${name}_callback_cannot_check_signatures`);
      else if (res.status !== 400) failures.push(`${name}_callback_http_${res.status}`);
    } catch (err) {
      failures.push(`${name}_callback_fetch_error:${err?.name || 'Error'}`);
    }
  }

  // 5. Optional live club invite funnel probe (e.g. /i/ZG9YGMZ -> /api/auth/signup-referral -> /auth/signup + assets)
  // Uses facebookexternalhit UA on /i/[code] so preview checks never inflate click_count.
  const cleanInviteCode = typeof probeInviteCode === 'string' ? probeInviteCode.trim().toUpperCase() : '';
  if (cleanInviteCode) {
    checks.inviteCode = cleanInviteCode;
    try {
      const previewRes = await fetchImpl(`${siteOrigin}/i/${encodeURIComponent(cleanInviteCode)}`, {
        method: 'GET',
        headers: { 'User-Agent': FB_LINK_PREVIEW_UA },
        signal: AbortSignal.timeout(timeoutMs),
      });
      checks.invitePreviewStatus = previewRes.status;
      if (!previewRes.ok) {
        failures.push(`invite_preview_http_${previewRes.status}`);
      } else {
        const previewHtml = await previewRes.text();
        if (!/property="og:title"/i.test(previewHtml) || !/property="og:image"/i.test(previewHtml)) {
          failures.push('invite_preview_missing_og_tags');
        }
        const descMatch = previewHtml.match(/property="og:description"\s+content="([^"]*)"/i);
        if (descMatch && descMatch[1].endsWith('...')) {
          failures.push('invite_preview_og_description_truncated');
        }
      }
    } catch (err) {
      failures.push(`invite_preview_fetch_error:${err?.name || 'Error'}`);
    }

    let resolvedReferral = null;
    try {
      const refRes = await fetchImpl(`${siteOrigin}/api/auth/signup-referral`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': FB_IAB_CANARY_UA },
        body: JSON.stringify({ mode: 'manual', code: cleanInviteCode, kind: 'club' }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      checks.inviteResolveStatus = refRes.status;
      if (!refRes.ok) {
        failures.push(`invite_resolve_http_${refRes.status}`);
      } else {
        const refJson = await refRes.json().catch(() => ({}));
        resolvedReferral = refJson?.referral || null;
        if (!resolvedReferral || resolvedReferral.kind !== 'club' || !resolvedReferral.clubName || !resolvedReferral.inviterName) {
          failures.push('invite_resolve_missing_club_or_host');
        } else {
          checks.inviteClubName = resolvedReferral.clubName;
          checks.inviteHostName = resolvedReferral.inviterName;
          checks.inviteClubNumber = resolvedReferral.clubNumber || null;
          if (cleanInviteCode === 'ZG9YGMZ' && resolvedReferral.clubNumber != null && String(resolvedReferral.clubNumber) !== '25450') {
            failures.push(`invite_resolve_wrong_club_number:${resolvedReferral.clubNumber}`);
          }
        }
      }
    } catch (err) {
      failures.push(`invite_resolve_fetch_error:${err?.name || 'Error'}`);
    }

    try {
      const signupRes = await fetchImpl(`${siteOrigin}/auth/signup?invite=${encodeURIComponent(cleanInviteCode)}`, {
        method: 'GET',
        headers: { 'User-Agent': FB_IAB_CANARY_UA },
        signal: AbortSignal.timeout(timeoutMs),
      });
      checks.inviteSignupStatus = signupRes.status;
      if (!signupRes.ok) {
        failures.push(`invite_signup_http_${signupRes.status}`);
      } else {
        const signupHtml = await signupRes.text();
        if (resolvedReferral?.clubName && !signupHtml.includes(resolvedReferral.clubName)) {
          failures.push('invite_signup_missing_club_branding');
        }
        if (resolvedReferral?.inviterName && !signupHtml.includes(resolvedReferral.inviterName)) {
          failures.push('invite_signup_missing_host_name');
        }
      }
    } catch (err) {
      failures.push(`invite_signup_fetch_error:${err?.name || 'Error'}`);
    }

    const assetUrls = [
      ['club_logo', resolvedReferral?.clubLogoUrl],
      ['inviter_avatar', resolvedReferral?.inviterAvatarUrl],
    ];
    for (const [label, rawAssetUrl] of assetUrls) {
      if (typeof rawAssetUrl !== 'string' || !rawAssetUrl.trim()) continue;
      const trimmedAsset = rawAssetUrl.trim();
      let assetUrl = '';
      if (/^https:\/\//i.test(trimmedAsset)) {
        assetUrl = trimmedAsset;
      } else if (trimmedAsset.startsWith('/') && !trimmedAsset.startsWith('//')) {
        assetUrl = `${siteOrigin.replace(/\/+$/, '')}${trimmedAsset}`;
      } else {
        continue;
      }
      try {
        const headRes = await fetchImpl(assetUrl, {
          method: 'HEAD',
          signal: AbortSignal.timeout(timeoutMs),
        });
        checks[`${label}Status`] = headRes.status;
        if (!headRes.ok) {
          failures.push(`invite_${label}_http_${headRes.status}`);
        }
      } catch (err) {
        failures.push(`invite_${label}_fetch_error:${err?.name || 'Error'}`);
      }
    }
  }

  return {
    ok: failures.length === 0,
    checks,
    failures,
    warnings,
    graphApiVersion,
    durationMs: Date.now() - startedAt,
  };
}
