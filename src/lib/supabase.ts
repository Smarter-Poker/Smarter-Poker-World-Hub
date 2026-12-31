/* ═══════════════════════════════════════════════════════════════════════════
   SUPABASE CLIENT — Production Configuration
   ═══════════════════════════════════════════════════════════════════════════
   
   This is the authoritative Supabase client for Smarter.Poker.
   Uses localStorage for session persistence with standard @supabase/supabase-js.
   
   Storage Key: 'smarter-poker-auth'
   ═══════════════════════════════════════════════════════════════════════════ */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/supabase';
import { resolveAnonKey, anonKeyWarning } from './supabaseKeys';
import { createHardenedSupabaseClient } from './realtimeTransportGuard';
import {
   AUTH_STORAGE_KEY,
   REQUEST_TOKEN_MARGIN_MS,
   attachLockFreeAccessToken,
   createWakeupResilientFetch,
   putAwayDemoSession,
} from './supabaseBrowserResilience.mjs';

// CRITICAL: .trim() removes trailing newlines/whitespace that cause connection issues
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();

// [2026-08-16] Legacy JWT API keys were disabled on this project at 00:38:16
// UTC, so a legacy-format value in this env var is not merely old -- every
// request carrying it returns "Legacy API keys are disabled". This client is
// the one the whole browser app authenticates through, so it resolves the key
// through the same helper as authUtils rather than trusting the raw env value.
// See src/lib/supabaseKeys.js.
const _anonResolved = resolveAnonKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim());
const supabaseAnonKey = _anonResolved.key;
const _anonWarning = anonKeyWarning(_anonResolved.source);
if (_anonWarning) console.warn(_anonWarning);

if (!supabaseUrl || !supabaseAnonKey) {
   const msg = '[Supabase] FATAL: Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY';
   console.warn(msg);
   // In browser, show error instead of silently failing
   if (typeof window !== 'undefined') {
      console.warn(msg + ' - check your .env.local file');
   }
   // Don't throw — allow build-time imports to succeed
   // Runtime calls will fail with a clear error
}

// Minimal logging
if (typeof window !== 'undefined' && supabaseUrl) {
   console.log('[Supabase] Init:', supabaseUrl.substring(8, 30) + '...');
}

// Before any session is read: the Commander demo login is never a player.
if (typeof window !== 'undefined') {
   try {
      putAwayDemoSession(window.localStorage, window.sessionStorage);
   } catch (_) {
      /* storage blocked: there is no stored login to put away */
   }
}

let _supabase: any = null;
const wakeupResilientRestFetch = createWakeupResilientFetch();

export { REQUEST_TOKEN_MARGIN_MS };

function getSupabase() {
   if (!_supabase) {
      // During Vercel SSG build, env vars may be omitted.
      // Use production fallback to satisfy createClient URL parser, preventing build crash.
      const safeUrl = supabaseUrl || 'https://auth.smarter.poker'; // Supabase Custom Domain (paid add-on, $10/mo)

      if (!supabaseAnonKey) {
         console.warn('[Supabase] FATAL: Missing NEXT_PUBLIC_SUPABASE_ANON_KEY - cannot create authenticated client');
      }

      _supabase = createHardenedSupabaseClient(createClient, safeUrl, supabaseAnonKey || '', {
         global: {
            fetch: async (input, init) => {
               const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
               if (url.startsWith(`${safeUrl.replace(/\/+$/, '')}/auth/v1/`)) {
                  const { fetchAuthWithDeadline } = await import('./authFetchDeadline');
                  // A full-page email signup keeps the SDK's original PKCE challenge, session
                  // parser, and retry path. Its own origin supplies the signed referral binding.
                  if (typeof window !== 'undefined' && window.location.pathname.replace(/\/$/, '') === '/auth/signup'
                     && init?.method === 'POST' && new URL(url).pathname === '/auth/v1/signup'
                     && typeof init.body === 'string' && Boolean(JSON.parse(init.body)?.data?.signup_referral_expected)) {
                     return fetchAuthWithDeadline('/api/auth/signup-email' + new URL(url).search, { ...init, credentials: 'same-origin' });
                  }
                  return fetchAuthWithDeadline(input, init);
               }
               return wakeupResilientRestFetch(input, init);
            },
         },
         auth: {
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: true,
            storageKey: 'smarter-poker-auth',
         },
      });
      // Eliminate cross-tab / HubFrame navigator.locks ('lock:smarter-poker-auth')
      // contention on every REST, RPC, Storage, Functions, and Realtime read when
      // a valid token (>= 60s before expiry) is already present in localStorage,
      // while preserving supabase.auth.* as the single rotating-token refresher.
      attachLockFreeAccessToken(_supabase, {
         storageKey: AUTH_STORAGE_KEY,
         marginMs: REQUEST_TOKEN_MARGIN_MS,
      });
      // Keep the Realtime WebSocket authenticated on initial session and every
      // token refresh, and explicitly clear Realtime auth on SIGNED_OUT so
      // a signed-out socket never retains the prior user's JWT.
      if (typeof window !== 'undefined' && typeof _supabase.auth?.onAuthStateChange === 'function') {
         try {
            _supabase.auth.onAuthStateChange((event: string, session: { access_token?: string } | null) => {
               if (event === 'SIGNED_OUT' || !session?.access_token) {
                  if (typeof _supabase.realtime?.setAuth === 'function') {
                     void Promise.resolve(_supabase.realtime.setAuth(null)).catch(() => {});
                  }
                  if (event === 'SIGNED_OUT' && typeof _supabase.removeAllChannels === 'function') {
                     void Promise.resolve(_supabase.removeAllChannels()).catch(() => {});
                  }
                  return;
               }
               if (typeof _supabase.realtime?.setAuth === 'function') {
                  void Promise.resolve(_supabase.realtime.setAuth(session.access_token)).catch(() => {});
               }
            });
         } catch (_) {
            /* ignore in restricted browser environments */
         }
      }
   }
   return _supabase;
}

/**
 * Create Supabase client with stable session persistence.
 * Wrapped in a Proxy to implement lazy-initialization without breaking module imports.
 */
export const supabase = new Proxy({}, {
   get(target, prop) {
      return getSupabase()[prop as keyof typeof _supabase];
   }
}) as SupabaseClient<Database>;

export default supabase;
