/**
 * POST /api/reddit/start-signup
 *
 * Reddit-only account creation endpoint for /start/signup.
 * Creates the Supabase Auth user server-side with email_confirm: true (without
 * changing the global Supabase Auth email-confirmation setting), signs the user
 * in immediately so no email or phone verification is required, and grants the
 * idempotent Reddit Welcome Bonus (500 Diamonds, 25 Chips; no VIP since 2026-12-17) when
 * eligible.
 *
 * THE ADDRESS IS NOT PROVEN (2026-12-08, review finding F2.1). Nobody received
 * mail at this address, so Supabase Auth's "confirmed" flag on these accounts
 * says nothing about who owns the mailbox. The account is stamped in
 * app_metadata (server-owned, the browser cannot write it) as
 * email_ownership: 'unproven', and anything that grants access because of an
 * email address must require profiles.email_verified (set only by the mailed
 * link, /api/email/verify), never user.email or email_confirmed_at.
 * /api/employee/link-by-email is the worked example.
 *
 * Normal signups (/auth/signup) and /i/ invite flows never call this route.
 */

import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import antiAbuse from '../../../src/lib/antiAbuse.js';
import { validatePasswordLocal } from '../../../src/lib/passwordStrength.js';
import { signupAliasAvailable } from '../../../src/lib/signupAlias.mjs';
import { isAbortedAuthRequest } from '../../../src/lib/signupOutcome.mjs';
import { resolveAnonKey, SUPABASE_URL_FALLBACK } from '../../../src/lib/supabaseKeys.js';
import {
  ALIAS_RE,
  cleanAlias,
  emailSignupMetadata,
} from '../../../src/lib/redditStart/account.mjs';
import { redditWelcomeMetadata } from '../../../src/lib/growth/redditWelcome.mjs';
import {
  grantRedditStartWelcomeBonus,
  isRedditStartBonusEligible,
} from '../../../src/lib/redditStart/welcomeBonus.mjs';

const { extractClientIP } = antiAbuse;
const DAN_BEKAVAC_ID = '47965354-0e56-43ef-931c-ddaab82af765';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let _supabaseAdmin = null;
function getSupabaseAdmin() {
  if (!_supabaseAdmin) _supabaseAdmin = createClient();
  return _supabaseAdmin;
}

function getSupabaseUrl() {
  return String(
    process.env.NEXT_PUBLIC_SUPABASE_URL
      || process.env.SUPABASE_URL
      || SUPABASE_URL_FALLBACK,
  ).trim();
}

function getAnonKey() {
  return resolveAnonKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY).key;
}

function createAnonClient() {
  return createSupabaseJsClient(getSupabaseUrl(), getAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function createUserScopedClient(accessToken) {
  return createSupabaseJsClient(getSupabaseUrl(), getAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

function isDuplicateEmailError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return code === 'email_exists'
    || code === 'user_already_exists'
    || msg.includes('already been registered')
    || msg.includes('already registered')
    || (msg.includes('email') && msg.includes('already exists'));
}

function aliasConflict(res) {
  return res.status(409).json({ ok: false, code: 'alias_taken', error: 'That Poker Alias Is Not Available.' });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Allow', 'POST');

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return undefined;

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({ ok: false, error: 'Server Configuration Error' });
  }

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const alias = cleanAlias(body.alias || body.username || '');
    const firstTouch = body.firstTouch && typeof body.firstTouch === 'object' ? body.firstTouch : {};
    const query = body.query && typeof body.query === 'object' ? body.query : {};
    const deviceFingerprint = typeof body.deviceFingerprint === 'string'
      ? body.deviceFingerprint.trim().slice(0, 256)
      : '';

    if (!EMAIL_RE.test(email) || email.length > 254) {
      return res.status(400).json({ ok: false, code: 'invalid_email', error: 'Enter A Valid Email.' });
    }

    const pwCheck = validatePasswordLocal(password);
    if (!pwCheck.ok) {
      return res.status(400).json({
        ok: false,
        code: 'weak_password',
        error: pwCheck.reason || 'Choose A Stronger Password.',
      });
    }

    if (!ALIAS_RE.test(alias)) {
      return res.status(400).json({
        ok: false,
        code: 'invalid_alias',
        error: 'Use An Alias Of 3 To 20 Letters, Numbers, Or Underscores.',
      });
    }

    const supabaseAdmin = getSupabaseAdmin();

    if (!(await signupAliasAvailable(supabaseAdmin, alias))) {
      return aliasConflict(res);
    }

    const nowIso = new Date().toISOString();
    const eligible = isRedditStartBonusEligible({ firstTouch, query });
    const userMetadata = emailSignupMetadata({
      alias,
      email,
      touch: firstTouch,
      welcome: eligible ? redditWelcomeMetadata({ query, firstTouch }) : {},
      nowIso,
    });

    // Create confirmed account server-side without changing global Auth settings
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: userMetadata,
      app_metadata: { signup_route: 'reddit_start', email_ownership: 'unproven' },
    });

    if (createErr || !created?.user?.id) {
      if (isDuplicateEmailError(createErr)) {
        return res.status(409).json({
          ok: false,
          code: 'email_exists',
          error: 'That Email Already Has An Account. Use The Sign In Link Below.',
        });
      }
      // GoTrue may hide a racing unique-username error behind a database error.
      if ((createErr?.status >= 500 || createErr?.code === '23505') && !isAbortedAuthRequest(createErr)) {
        if (await signupAliasAvailable(supabaseAdmin, alias) === false) return aliasConflict(res);
      }
      return res.status(400).json({
        ok: false,
        code: 'create_failed',
        error: createErr?.message || 'Could Not Create Your Account. Please Try Again.',
      });
    }

    const userId = created.user.id;

    // The auth trigger already claimed the exact alias in the account transaction.
    await Promise.all([
      supabaseAdmin
        .from('profiles')
        .update({
          social_profile_completed: true,
          age_verified: true,
          last_login: nowIso,
          last_active: nowIso,
          is_online: true,
        })
        .eq('id', userId),
      supabaseAdmin
        .from('wallets')
        .upsert(
          { user_id: userId, wallet_type: 'PLAYER', balance: 0, locked_balance: 0 },
          { onConflict: 'user_id,wallet_type', ignoreDuplicates: true },
        ),
      userId !== DAN_BEKAVAC_ID
        ? supabaseAdmin.from('friendships').upsert(
            [
              { user_id: userId, friend_id: DAN_BEKAVAC_ID, status: 'accepted' },
              { user_id: DAN_BEKAVAC_ID, friend_id: userId, status: 'accepted' },
            ],
            { onConflict: 'user_id,friend_id', ignoreDuplicates: true },
          )
        : Promise.resolve(),
      userId !== DAN_BEKAVAC_ID
        ? supabaseAdmin.from('social_follows').upsert(
            { follower_id: userId, following_id: DAN_BEKAVAC_ID },
            { onConflict: 'follower_id,following_id', ignoreDuplicates: true },
          )
        : Promise.resolve(),
    ]);

    // Immediately sign the user in so the browser lands authenticated right away
    const anonClient = createAnonClient();
    const { data: signInData, error: signInErr } = await anonClient.auth.signInWithPassword({
      email,
      password,
    });

    const session = signInData?.session || null;
    if (signInErr || !session?.access_token) {
      return res.status(500).json({
        ok: false,
        code: 'signin_failed',
        error: 'Account Created, But Sign In Failed. Please Use Sign In Below.',
      });
    }

    // Grant the idempotent, abuse-guarded Reddit Welcome Bonus server-side
    const bonus = await grantRedditStartWelcomeBonus(supabaseAdmin, {
      userId,
      email,
      accessToken: session.access_token,
      firstTouch,
      query,
      clientIp: extractClientIP(req),
      deviceFingerprint,
      userSupabaseFactory: createUserScopedClient,
    });
    await import('../../../src/lib/push/fastClubJoin.mjs')
        .then(({ afterJoin }) => afterJoin(supabaseAdmin, userId))
        .catch(() => console.warn('[JoinPush] Dispatch deferred'));


    return res.status(200).json({
      ok: true,
      session,
      user: {
        id: userId,
        email,
        alias,
      },
      bonus,
    });
  } catch (err) {
    try {
      reportApiError(err, req);
    } catch (_e) {
      /* noop */
    }
    if (!res.headersSent) {
      return res.status(500).json({
        ok: false,
        code: 'server_error',
        error: 'Could Not Create Your Account Right Now. Please Try Again.',
      });
    }
    return undefined;
  }
}
