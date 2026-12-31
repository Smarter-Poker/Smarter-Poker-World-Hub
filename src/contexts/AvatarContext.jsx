/**
 * AVATAR CONTEXT
 * Global context provider for user avatar state
 * Makes avatar available throughout the entire app
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import supabase from '../lib/supabase';
import { getAuthUser } from '../lib/authUtils';
import { listenBroadcast, broadcastSync } from '../lib/broadcastSync';
import { useProfileRealtime } from '../hooks/useProfileRealtime';
import { writeVipProof, readVipProof, clearVipProof } from '../lib/gates/vipCache';
import { invalidateHeaderStats } from '../lib/headerStats';
import { fetchJsonWithDeadline } from '../lib/server/fetchJsonWithDeadline';

// Signed-out pages have no portrait to fetch. Keep the generator, storage
// and gallery code out of the initial application bundle.
const loadAvatarService = () => import('../services/avatar-service');
const AvatarContext = createContext();

export function useAvatar() {
    const context = useContext(AvatarContext);
    if (!context) {
        throw new Error('useAvatar must be used within AvatarProvider');
    }
    return context;
}

export function AvatarProvider({ children, automaticPlayerWrites = true }) {
    const playerWritesAllowedRef = useRef(automaticPlayerWrites);
    playerWritesAllowedRef.current = automaticPlayerWrites;
    const [user, setUser] = useState(null);
    const identityRef = useRef({ id: null, generation: 0 });
    const vipRequestRef = useRef(0);
    const vipRetryRef = useRef(null);
    function recordIdentity(id) {
        if (identityRef.current.id === id) return;
        identityRef.current = { id, generation: identityRef.current.generation + 1 };
        vipRequestRef.current++;
        if (vipRetryRef.current) { clearTimeout(vipRetryRef.current); vipRetryRef.current = null; }
        setIsVip(false);
        setVipHint(false);
        setVipCheckFailed(false);
        setVipResolved(!id);
        setShowWelcomeModal(false);
    }
    // BUGFIX (header-audit, avatar reload): this was `useState(null)`. AvatarProvider is
    // the ONE piece of header state that survives navigation — it sits in _app above the
    // page-remount boundary — but starting at null meant it could not mask the avatar gap
    // on a hard load, because it only populates after an async DB round-trip. Seeding it
    // synchronously from the same localStorage payload the header already writes makes
    // the avatar paint on the very first frame.
    const [avatar, setAvatar] = useState(() => {
        if (typeof window === 'undefined') return null;
        try {
            const raw = localStorage.getItem('sp-cached-header-user');
            if (!raw) return null;
            const data = JSON.parse(raw);
            if (data?._ts && (Date.now() - data._ts) > 24 * 60 * 60 * 1000) return null;
            return data?.avatar ? { type: 'profile_upload', imageUrl: data.avatar } : null;
        } catch (_) { return null; }
    });
    const [loading, setLoading] = useState(true);
    // SECURITY (2026-08-05): isVip must NOT be seeded from localStorage.
    // `sp-vip-status` is devtools-writable, and isVip is the signal every
    // feature gate now trusts, so seeding from it handed out VIP for free for
    // the whole window before /api/vip/check-status answered. Consumers that
    // must not paywall a real VIP should wait on `vipResolved` rather than
    // reading a cache: an unresolved VIP state means "unknown", not "no".
    const [isVip, setIsVip] = useState(false);
    // False until a server answer (or an explicit signed-out state) has settled
    // the question. Gates treat unresolved as loading, never as not-VIP.
    const [vipResolved, setVipResolved] = useState(false);
    // DISPLAY ONLY. What this device last heard from the server, for drawing a
    // badge a moment early. Never read it to open a feature or skip a charge.
    const [vipHint, setVipHint] = useState(false);
    // True while the server has not been able to answer the VIP question.
    const [vipCheckFailed, setVipCheckFailed] = useState(false);
    // CRITICAL: Track auth initialization to prevent race condition
    // This stays true until INITIAL_SESSION event fires from Supabase
    const [initializing, setInitializing] = useState(true);
    // The pre-paint mark (SESSION_HINT_SCRIPT) becomes the real answer here.
    useEffect(() => {
        if (!initializing) document.documentElement.toggleAttribute('data-sp-session', Boolean(user));
    }, [initializing, user]);
    // NEW USER WELCOME: Track whether to show welcome modal
    const [showWelcomeModal, setShowWelcomeModal] = useState(false);

    // Fetch VIP status from the server. ONLY THE SERVER'S ANSWER SETS isVip.
    //
    // 2026-12-22: until now a failed or refused request ended in
    // `setIsVip(readVipProof(userId))`, and a proof younger than five minutes
    // skipped the request altogether. `sp-vip-proof` is a localStorage value,
    // so writing it in devtools (and, for the first path, blocking this one
    // request) made the whole app treat the account as VIP with no server
    // answer. The proof is now a display hint only (`vipHint`), and a request
    // that fails leaves the question open: isVip stays false, vipResolved
    // stays false ("unknown", which every gate treats as keep waiting, never
    // as not-VIP), and the request is retried.
    // Pinned by __tests__/no-gate-grants-from-the-device.law.test.mjs.
    async function fetchVipStatus(userId, attempt = 0) {
        if (!userId || identityRef.current.id !== userId) return;
        if (vipRetryRef.current) { clearTimeout(vipRetryRef.current); vipRetryRef.current = null; }
        const generation = identityRef.current.generation;
        const request = ++vipRequestRef.current;
        const current = () => identityRef.current.id === userId &&
            identityRef.current.generation === generation && vipRequestRef.current === request;
        let answered = false;
        try {
            const token = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}').access_token;
            const data = await fetchJsonWithDeadline(`/api/vip/check-status?userId=${userId}`, {
                requestOptions: { headers: token ? { Authorization: `Bearer ${token}` } : {} }
            });
            if (!current()) return;
            if (data) {
                answered = true;
                const vipStatus = data.isVip === true;
                setIsVip(vipStatus);
                setVipHint(vipStatus);
                writeVipProof(userId, vipStatus);
                try {
                    if (typeof sessionStorage !== 'undefined') {
                        sessionStorage.removeItem('sp_vip_force_refresh');
                    }
                } catch (_) { /* SSR / private-mode Safari */ }
            }
        } catch (err) {
            if (!current()) return;
            if (err?.name !== 'AbortError' && err?.name !== 'TimeoutError') console.warn('Error fetching VIP status:', err);
        }
        if (!current()) return;
        if (answered) {
            setVipCheckFailed(false);
            setVipResolved(true);
        } else {
            // No answer. Not VIP is not known and VIP is not known: say so and
            // ask again. Never fall back to what the device remembers.
            setVipCheckFailed(true);
            scheduleVipRetry(userId, attempt);
        }
    }

    const VIP_RETRY_WAITS_MS = [2000, 5000, 10000, 20000, 30000];
    function scheduleVipRetry(userId, attempt) {
        if (vipRetryRef.current) clearTimeout(vipRetryRef.current);
        const wait = VIP_RETRY_WAITS_MS[Math.min(attempt, VIP_RETRY_WAITS_MS.length - 1)];
        vipRetryRef.current = setTimeout(() => {
            vipRetryRef.current = null;
            fetchVipStatus(userId, attempt + 1);
        }, wait);
    }

    // Refresh user session to get latest metadata
    async function refreshUser() {
        const generation = identityRef.current.generation;
        try {
            const { data: authData, error } = await supabase.auth.refreshSession();
            const freshUser = authData?.user;
            if (freshUser && !error && identityRef.current.id === freshUser.id && identityRef.current.generation === generation) {
                setUser(freshUser);
                await fetchVipStatus(freshUser.id);
            }
        } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
    }

    // Load user on mount - WAIT for INITIAL_SESSION before concluding user is null
    useEffect(() => {
        async function ensureUserProfile(user, session) {
            // Staff evidence navigation must not initialize player records or rewards.
            if (!automaticPlayerWrites || !user) return;
            const ensureKey = `sp_ensure_profile_ok:${user.id}`;
            const inflightKey = `sp_ensure_profile_inflight:${user.id}`;
            const ENSURE_PROFILE_TTL_MS = 10 * 60 * 1000;
            const ENSURE_PROFILE_INFLIGHT_TTL_MS = 20 * 1000;
            const ENSURE_PROFILE_RETRY_BACKOFF_MS = 60 * 1000;
            const nowMs = Date.now();
            try {
                // Check both per-tab sessionStorage and cross-tab localStorage so
                // multi-tab sessions (e.g. Commander operators) share the 10-min TTL
                // instead of firing /api/auth/ensure-profile once per open tab.
                const readFresh = (store) => {
                    if (typeof store === 'undefined') return false;
                    const lastOk = Number(store.getItem(ensureKey) || 0);
                    return Number.isFinite(lastOk) && lastOk > 0 && (nowMs - lastOk) < ENSURE_PROFILE_TTL_MS;
                };
                if (readFresh(typeof sessionStorage !== 'undefined' ? sessionStorage : undefined) ||
                    readFresh(typeof localStorage !== 'undefined' ? localStorage : undefined)) {
                    return;
                }
                // Synchronous cross-tab lease closes the sub-millisecond window before
                // async BroadcastChannel messages arrive across 30+ Commander tabs.
                if (typeof localStorage !== 'undefined') {
                    const leaseUntil = Number(localStorage.getItem(inflightKey) || 0);
                    if (Number.isFinite(leaseUntil) && leaseUntil > nowMs) {
                        return;
                    }
                }
            } catch (_) { /* SSR / private-mode Safari */ }
            if (ensureInFlightUserId === user.id) return;
            if (remoteEnsureInFlight.get(user.id) && (Date.now() - remoteEnsureInFlight.get(user.id)) < 15_000) {
                return;
            }
            ensureInFlightUserId = user.id;
            let attemptedNetwork = false;
            let ensureSucceeded = false;
            try { ensureChannel?.postMessage?.({ type: 'in_flight', userId: user.id, ts: Date.now() }); } catch (_) {}
            const generation = identityRef.current.generation;
            try {
                // Use the session passed in directly (avoids race condition where
                // getSession() returns null because the new session isn't persisted yet)
                let token = session?.access_token || null;
                if (!token) {
                    // Fallback: try getSession() if no session was passed
                    const _lsToken2 = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}').access_token;
                    if (!_lsToken2) {
                        console.warn('[AvatarContext] ensureUserProfile skipped - no auth token available yet');
                        return; // Skip silently — will be called again on next auth event
                    }
                    token = _lsToken2;
                }

                if (!playerWritesAllowedRef.current) return;
                attemptedNetwork = true;
                try {
                    if (typeof localStorage !== 'undefined') {
                        localStorage.setItem(inflightKey, String(Date.now() + ENSURE_PROFILE_INFLIGHT_TTL_MS));
                    }
                } catch (_) { /* SSR / private-mode Safari */ }
                const data = await fetchJsonWithDeadline('/api/auth/ensure-profile', {
                    requestOptions: { method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify({
                        user_id: user.id,
                        email: user.email,
                        full_name: user.user_metadata?.full_name || user.user_metadata?.poker_alias,
                        username: user.user_metadata?.poker_alias,
                        avatar_url: user.user_metadata?.avatar_url,
                        metadata: user.user_metadata
                    }) }
                });
                if (!data || identityRef.current.id !== user.id ||
                    identityRef.current.generation !== generation || !playerWritesAllowedRef.current) return;
                ensureSucceeded = true;
                const stampedAt = String(Date.now());
                try {
                    if (typeof sessionStorage !== 'undefined') {
                        sessionStorage.setItem(ensureKey, stampedAt);
                    }
                } catch (_) { /* SSR / private-mode Safari */ }
                try {
                    if (typeof localStorage !== 'undefined') {
                        localStorage.setItem(ensureKey, stampedAt);
                        localStorage.removeItem(inflightKey);
                    }
                } catch (_) { /* SSR / private-mode Safari */ }
                // THE WELCOME POPUP NO LONGER OPENS (2026-12-17). Its art
                // (public/images/welcome-popup.jpg) is a "500 Diamonds + 30-Day
                // VIP Card" announcement, and nothing grants VIP for free any
                // more (Dan: "$1 VIP ONLY COVERS EVERYTHING"). It used to open
                // after ensure-profile reported a granted package and dispatch
                // vip-status-changed { vipGranted: true }, telling the header a
                // VIP card had been granted. A new player's welcome is the
                // /hub/verify-phone success screen (500 Diamonds, no VIP).
                // Pinned by __tests__/vip-is-only-ever-bought.law.test.mjs.
            } catch (err) {
                if (err.name === 'AbortError' || err.name === 'TimeoutError') {
                    console.warn('[ANTIGRAVITY] ensure-profile timed out (non-blocking)');
                } else {
                    console.warn('[ANTIGRAVITY] ensure-profile failed:', err);
                }
            } finally {
                if (attemptedNetwork && !ensureSucceeded) {
                    try {
                        if (typeof localStorage !== 'undefined') {
                            localStorage.setItem(inflightKey, String(Date.now() + ENSURE_PROFILE_RETRY_BACKOFF_MS));
                        }
                    } catch (_) { /* SSR / private-mode Safari */ }
                }
                if (ensureInFlightUserId === user.id) ensureInFlightUserId = null;
                try { ensureChannel?.postMessage?.({ type: 'done', userId: user.id, ts: Date.now() }); } catch (_) {}
            }
        }

        let ensureInFlightUserId = null;
        const remoteEnsureInFlight = new Map();
        let ensureChannel = null;
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                ensureChannel = new BroadcastChannel('sp_ensure_profile_sync');
                ensureChannel.onmessage = (ev) => {
                    const msg = ev?.data;
                    if (!msg || typeof msg.userId !== 'string') return;
                    if (msg.type === 'in_flight') remoteEnsureInFlight.set(msg.userId, Number(msg.ts) || Date.now());
                    else if (msg.type === 'done') remoteEnsureInFlight.delete(msg.userId);
                };
            }
        } catch (_) { ensureChannel = null; }

        // Listen for auth changes - this includes INITIAL_SESSION event
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            // Supabase awaits subscribers under the shared session lock. Never
            // return a network promise: other tabs need this lock to join Realtime.
            const prevUserId = identityRef.current.id;
            recordIdentity(session?.user?.id ?? null);
            console.debug('[AvatarContext] Auth event:', event, session?.user?.email || 'no session');

            // INITIAL_SESSION fires when Supabase restores session from localStorage
            if (event === 'INITIAL_SESSION') {
                if (session?.user) {
                    // Use the existing session IMMEDIATELY — don't block on refresh
                    console.debug('[AvatarContext] Session found, using immediately');
                    setUser(session.user);

                    // Run initialization steps concurrently, don't wait for profile generation to check VIP
                    ensureUserProfile(session.user, session).catch(e => console.warn('[AvatarContext] ensureUserProfile error:', e));

                    // PERF (2026-08-24): this was `await fetchVipStatus(...)`,
                    // which held up the session refresh below for a full VIP
                    // round-trip even though the two share no data. They now
                    // run genuinely concurrently - the VIP fetch still updates
                    // context state when it lands, it just no longer gates the
                    // refresh.
                    // 2026-12-22: a "fresh" (<5 min) VIP proof in localStorage used
                    // to be taken as the answer here, with no request at all.
                    // It is device storage, so it only ever paints the hint;
                    // the server is always asked.
                    setVipHint(readVipProof(session.user.id) === true);
                    fetchVipStatus(session.user.id)
                        .catch(e => console.warn('[AvatarContext] fetchVipStatus error:', e?.message || e));

                    // AUTH (2026-09-01): a background `supabase.auth.refreshSession()`
                    // used to run here, and it is deliberately gone.
                    //   1. It fired unconditionally on every INITIAL_SESSION — once per
                    //      tab per page load — against the SDK's own rotating refresh
                    //      token. The client is already constructed with
                    //      autoRefreshToken: true, which is the ONE refresher; a second
                    //      caller just races it and can burn a rotated token, taking the
                    //      whole session down with it. Do not reintroduce an automatic
                    //      refresh here.
                    //   2. Its failure path called
                    //      localStorage.removeItem('smarter-poker-auth') on
                    //      invalid_grant / Invalid Refresh Token. Club Arena and the Hub
                    //      SHARE that storage key, so the removal fired a cross-tab
                    //      `storage` event and bounced every other open tab to
                    //      /auth/login?redirect= . A context provider must NEVER
                    //      hand-clear the shared auth key. A real sign-out goes through
                    //      the SDK's own signOut(), which tears down every client
                    //      consistently.
                    // Explicit, user-triggered refresh still lives in refreshUser().
                } else {
                    // No session from Supabase — try direct localStorage fallback
                    // This catches the case where navigator.locks AbortError killed session restoration
                    const fallbackUser = getAuthUser();
                    if (fallbackUser?.id) {
                        console.debug('[AvatarContext] INITIAL_SESSION empty but found user in localStorage fallback:', fallbackUser.email);
                        recordIdentity(fallbackUser.id);
                        setUser(fallbackUser);
                        fetchVipStatus(fallbackUser.id);
                    } else {
                        // Truly not logged in
                        setUser(null);
                    }
                }
                setInitializing(false);
                return;
            }

            // SIGNED_OUT — always respect it
            if (event === 'SIGNED_OUT') {
                if (prevUserId) remoteEnsureInFlight.delete(prevUserId);
                setUser(null);
                setIsVip(false);
                setVipResolved(true);
                // Clear VIP cache so next user doesn't get stale VIP status
                clearVipProof();
                try {
                    if (typeof sessionStorage !== 'undefined') {
                        if (prevUserId) {
                            sessionStorage.removeItem(`sp_ensure_profile_ok:${prevUserId}`);
                        }
                        sessionStorage.removeItem('sp_vip_force_refresh');
                    }
                    if (typeof localStorage !== 'undefined' && prevUserId) {
                        localStorage.removeItem(`sp_ensure_profile_ok:${prevUserId}`);
                        localStorage.removeItem(`sp_ensure_profile_inflight:${prevUserId}`);
                    }
                } catch (_) { /* SSR / private-mode Safari */ }
                // Same reason, different cache: getHeaderStats memoises the
                // payload (diamonds, avatar, is_admin, unread counts) and its
                // in-flight request. Both must die with the session or the next
                // user can be served the previous user's stats.
                invalidateHeaderStats();
                return;
            }

            // For other events (SIGNED_IN, TOKEN_REFRESHED, etc.)
            setUser(session?.user ?? null);
            if (session?.user) {
                if (event === 'SIGNED_IN') {
                    // Supabase JS v2 re-emits SIGNED_IN on tab focus/token recovery
                    // across every open tab. Only clear the 10-min gate when the
                    // signed-in account actually changed (fresh sign-in or switch),
                    // so multi-tab focus storms cannot hammer /api/auth/ensure-profile.
                    if (prevUserId !== session.user.id) {
                        try {
                            if (typeof sessionStorage !== 'undefined') {
                                sessionStorage.removeItem(`sp_ensure_profile_ok:${session.user.id}`);
                            }
                            if (typeof localStorage !== 'undefined') {
                                localStorage.removeItem(`sp_ensure_profile_ok:${session.user.id}`);
                            }
                        } catch (_) { /* SSR / private-mode Safari */ }
                    }
                    void ensureUserProfile(session.user, session);
                }
                void fetchVipStatus(session.user.id);
            }
        });

        // Fallback timeout: if INITIAL_SESSION never fires (edge case), mark as initialized after 5s
        const fallbackTimeout = setTimeout(() => {
            setInitializing(prev => {
                if (prev) {
                    console.warn('[AvatarContext] Fallback: marking initialized after timeout');
                    return false;
                }
                return prev;
            });
        }, 5000);

        return () => {
            identityRef.current = { ...identityRef.current, generation: identityRef.current.generation + 1 };
            vipRequestRef.current++;
            if (vipRetryRef.current) { clearTimeout(vipRetryRef.current); vipRetryRef.current = null; }
            try { ensureChannel?.close?.(); } catch (_) {}
            subscription.unsubscribe();
            clearTimeout(fallbackTimeout);
        };
        // Re-subscribe when leaving the staff route so INITIAL_SESSION resumes
        // ordinary profile initialization without interrupting authenticated reads.
    }, [automaticPlayerWrites]);

    // ═══════════════════════════════════════════════════════════════════
    // HARDENED: Listen for vip-status-changed bus events so gates
    // update immediately when VIP is granted mid-session (e.g., phone
    // verification). Also update localStorage cache for optimistic loads.
    // ═══════════════════════════════════════════════════════════════════
    useEffect(() => {
        function handleVipChange(e) {
            console.debug('[AvatarContext] VIP status change event received:', e.detail);
            try {
                if (typeof sessionStorage !== 'undefined') {
                    sessionStorage.setItem('sp_vip_force_refresh', '1');
                }
            } catch (_) { /* SSR / private-mode Safari */ }
            // SECURITY (2026-08-05): this used to grant VIP optimistically from
            // the event detail. Any page script could fire
            //   window.dispatchEvent(new CustomEvent('vip-status-changed',
            //       { detail: { vipGranted: true } }))
            // and unlock every gate. The event is now only a hint to re-ask the
            // server; revocation still applies immediately because losing VIP is
            // never the unsafe direction.
            if (e.detail?.vipGranted === false) {
                vipRequestRef.current++;
                setIsVip(false);
                clearVipProof();
            }
            if (user?.id) {
                fetchVipStatus(user.id);
            }
        }

        function handleProfileUpdate(e) {
            console.debug('[AvatarContext] Profile update event received:', e.detail);
            const d = e.detail;
            if (!d) return; // Headers dispatch without detail — skip gracefully
            const { avatar_url, full_name, username } = d;

            setUser(prev => {
                if (!prev) return prev;
                // Create a clone of the user object to trigger React update
                const nextUser = { ...prev };
                if (!nextUser.user_metadata) nextUser.user_metadata = {};

                if (avatar_url) nextUser.user_metadata.avatar_url = avatar_url;
                if (full_name) nextUser.user_metadata.full_name = full_name;
                if (username) nextUser.user_metadata.poker_alias = username;

                return nextUser;
            });

            // If the user changed their basic profile pic, also update the active avatar state
            // so contextAvatar.imageUrl reflects the new image immediately
            if (d.avatar_url) {
                // A portrait equipped from the gallery outlives a new profile photo.
                setAvatar(prev => prev && prev.type !== 'profile_upload' ? prev : ({
                    ...prev,
                    type: 'profile_upload',
                    imageUrl: d.avatar_url
                }));
            }
        }

        window.addEventListener('vip-status-changed', handleVipChange);
        window.addEventListener('profile-updated', handleProfileUpdate);
        return () => {
            window.removeEventListener('vip-status-changed', handleVipChange);
            window.removeEventListener('profile-updated', handleProfileUpdate);
        };
    }, [user]);

    // ═══════════════════════════════════════════════════════════════════
    // TIER 1: VIP Status Realtime Sync
    // Uses the shared useProfileRealtime hook instead of a dedicated channel.
    // Replaces the old `vip:{userId}` supabase.channel() call.
    // Also listens for cross-tab VIP sync via BroadcastChannel.
    // ═══════════════════════════════════════════════════════════════════
    useProfileRealtime(user?.id, {
        onVipUpdate: (vipStatus, sourceUserId) => {
            // Sourced from a Postgres realtime row change, not from the client.
            if (!sourceUserId || identityRef.current.id !== sourceUserId) return;
            vipRequestRef.current++; // An earlier HTTP answer must not undo this row change.
            if (vipRetryRef.current) { clearTimeout(vipRetryRef.current); vipRetryRef.current = null; }
            setIsVip(vipStatus === true);
            setVipHint(vipStatus === true);
            setVipCheckFailed(false);
            setVipResolved(true);
            writeVipProof(sourceUserId, vipStatus === true);
        },
    });

    useEffect(() => {
        if (!user?.id) return;
        const cleanupVipSync = listenBroadcast('smarter_poker_vip_sync', (msg) => {
            if (msg && typeof msg === 'object' && msg.userId && msg.userId !== user.id) return;
            if (identityRef.current.id !== user.id) return;
            fetchVipStatus(user.id);
        });
        return () => cleanupVipSync();
    }, [user?.id]);

    // ═══════════════════════════════════════════════════════════════════════════
    // TIER 2: Avatar Changes — event-driven (no Realtime channel)
    // The old `avatar:{userId}` postgres_changes channel watched for admin-side
    // avatar changes, which happen <0.1% of the time. Replaced with:
    //   1. window focus refetch — covers the remote-change case
    //   2. BroadcastChannel — cross-tab sync when the user changes their own avatar
    // ═══════════════════════════════════════════════════════════════════════════
    const loadAvatarRef = useRef(null);

    // Keep a stable ref so the focus handler always calls the latest loadAvatar
    useEffect(() => {
        loadAvatarRef.current = loadAvatar;
    });

    useEffect(() => {
        if (!user?.id) return;

        // Cross-tab sync: another tab changed the avatar
        const cleanupAvatarSync = listenBroadcast('smarter_poker_avatar_sync', (msg) => {
            if (msg === 'refresh') {
                console.debug('[AvatarContext] Avatar refresh via BroadcastChannel');
                loadAvatarRef.current?.();
            }
        });

        // Tab focus: pick up any admin/remote avatar change on next focus
        const handleFocus = () => {
            loadAvatarRef.current?.();
        };
        window.addEventListener('focus', handleFocus);

        return () => {
            cleanupAvatarSync();
            window.removeEventListener('focus', handleFocus);
        };
    }, [user?.id]);

    // Load user's avatar when the user IDENTITY changes.
    // BUGFIX (header-audit): the dep was `[user]` — the whole object. setUser is called
    // with a fresh object on INITIAL_SESSION, again on the background refreshSession,
    // again on every TOKEN_REFRESHED, and again from handleProfileUpdate's spread — so
    // loadAvatar re-ran (two DB queries each time) for the same user, over and over.
    // Keying on the id collapses that to once per actual identity change.
    useEffect(() => {
        if (user?.id) {
            loadAvatar();
        } else if (!user) {
            setAvatar(null);
            setLoading(false);
        }
    }, [user?.id]);

    async function loadAvatar() {
        if (!user) return;

        const isLegacyLetterSvg = (url) => {
            if (typeof url !== 'string') return false;
            const trimmed = url.trim();
            if (!/^data:image\/svg\+xml\b/i.test(trimmed)) return false;
            let decoded = trimmed;
            try { decoded = decodeURIComponent(trimmed); } catch (_) { /* keep raw */ }
            return (/<linearGradient\b/i.test(decoded) && /letter-spacing=["']1["']/i.test(decoded))
                || /<text\b[^>]*>\s*[A-Za-z0-9?]{0,3}\s*<\/text>/i.test(decoded);
        };

        setLoading(true);
        try {
            const { getUserAvatar } = await loadAvatarService();
            const avatarData = await getUserAvatar(user.id);
            if (avatarData && !isLegacyLetterSvg(avatarData.imageUrl)) {
                setAvatar(avatarData);
            } else {
                // NO ACTIVE CUSTOM/PRESET: Fallback to uploaded profile photo
                const { data: profile } = await supabase.from('profiles').select('avatar_url').eq('id', user.id).maybeSingle();
                const profilePhoto = profile?.avatar_url && !isLegacyLetterSvg(profile.avatar_url) ? profile.avatar_url : null;
                const metaPhoto = user.user_metadata?.avatar_url && !isLegacyLetterSvg(user.user_metadata.avatar_url)
                    ? user.user_metadata.avatar_url
                    : null;
                if (profilePhoto) {
                    setAvatar({ type: 'profile_upload', imageUrl: profilePhoto });
                } else if (metaPhoto) {
                    setAvatar({ type: 'profile_upload', imageUrl: metaPhoto });
                } else {
                    setAvatar({
                        type: 'preset',
                        id: 'free-arch-002',
                        imageUrl: '/avatars/free/ninja.webp',
                        name: 'Shadow Ninja'
                    });
                }
            }
        } catch (error) {
            console.warn('Error loading avatar:', error);
            // A read that failed changes nothing already on screen.
            const rawMetaPic = user.user_metadata?.avatar_url;
            const profilePic = rawMetaPic && !isLegacyLetterSvg(rawMetaPic) ? rawMetaPic : null;
            setAvatar(prev => prev || (profilePic
                ? { type: 'profile_upload', imageUrl: profilePic }
                : { type: 'preset', id: 'free-arch-002', imageUrl: '/avatars/free/ninja.webp', name: 'Shadow Ninja' }));
        } finally {
            setLoading(false);
        }
    }

    async function selectPresetAvatar(avatarId, scope = 'arena') {
        if (!user) return { success: false, error: 'Not authenticated' };

        // Pass VIP status so the service can unlock the full library for VIP members
        let result;
        try {
            const { setPresetAvatar } = await loadAvatarService();
            result = await setPresetAvatar(user.id, avatarId, { isVip, scope });
        } catch {
            return { success: false, error: 'Could not load avatar selection. Please try again.' };
        }

        if (result.success) {
            await loadAvatar(); // Refresh avatar
            // Broadcast avatar change to other tabs
            broadcastSync('smarter_poker_avatar_sync', 'refresh');
            // Notify same-tab listeners (header, hamburger menu, open games)
            // that profiles.avatar_url changed
            if (result.imageUrl && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('profile-updated', {
                    detail: {
                        ...(scope !== 'social' && { arena_avatar_url: result.imageUrl }),
                        ...(scope !== 'arena' && { avatar_url: result.imageUrl }),
                    }
                }));
            }
        }

        return result;
    }

    async function createCustomAvatar(prompt, isVip = false, photoFile = null) {
        if (!user) return { success: false, error: 'Not authenticated' };

        const { generateCustomAvatar } = await loadAvatarService();
        return generateCustomAvatar(user.id, prompt, isVip, photoFile);
    }

    async function setActiveAvatar(imageUrl, type = 'custom', presetAvatarId = null, prompt = null, scope = 'arena') {
        if (!user) return { success: false, error: 'Not authenticated' };

        try {
            // user_avatars holds the ONE portrait worn at the table; a social-only
            // choice leaves it alone.
            const { error } = scope === 'social' ? { error: null } : await supabase
                .from('user_avatars')
                .upsert({
                    user_id: user.id,
                    preset_avatar_id: presetAvatarId,  // Correct column name
                    avatar_type: type,
                    custom_image_url: imageUrl,
                    custom_prompt: prompt,
                    is_active: true,
                    updated_at: new Date().toISOString()
                }, {
                    onConflict: 'user_id'  // Use the unique constraint
                });

            if (error) throw error;

            // Sync the profiles columns so Club Arena, training games and the
            // header (all of which read profiles) see the new avatar too.
            // SCOPE IS LOAD-BEARING - DO NOT COLLAPSE THIS BACK TO A BARE
            // { avatar_url } UPDATE (regression 2026-08-24, restored same day).
            // profiles.arena_avatar_url has exactly ONE writer in the estate:
            // this block. Club Arena reads it in 20+ places including the seat
            // renderer (server/src/services/supabase/tables.ts aliases
            // avatar_url:arena_avatar_url), so dropping the scope branch means
            // a player's avatar silently never changes at a poker table again.
            const updateData = {};
            if (scope === 'social' || scope === 'both') updateData.avatar_url = imageUrl;
            if (scope === 'arena' || scope === 'both') updateData.arena_avatar_url = imageUrl;

            if (imageUrl && Object.keys(updateData).length > 0) {
                const { data: profile, error: profileError } = await supabase
                    .from('profiles')
                    .update(updateData)
                    .eq('id', user.id)
                    .select('arena_avatar_url,avatar_url')
                    .maybeSingle();
                if (profileError || !profile || Object.entries(updateData).some(([field, value]) => profile[field] !== value)) {
                    throw new Error('Could not confirm your avatar selection. Please check your profile.');
                }
            }

            await loadAvatar(); // Refresh avatar

            // Broadcast avatar change to other tabs
            broadcastSync('smarter_poker_avatar_sync', 'refresh');

            // Notify same-tab listeners that profiles.avatar_url changed
            if (imageUrl && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('profile-updated', {
                    detail: updateData
                }));
            }

            return { success: true };
        } catch (error) {
            console.warn('Error setting active avatar:', error);
            return { success: false, error: error.message };
        }
    }

    async function setAvatarCosmetics(frame, aura) {
        if (!user) return { success: false, error: 'Not authenticated' };
        try {
            // Update user_avatars
            const { error: avatarError } = await supabase
                .from('user_avatars')
                .update({ equipped_frame: frame, equipped_aura: aura })
                .eq('user_id', user.id);
            if (avatarError) throw avatarError;

            // Sync down to profiles for the game engine
            const { error: profileError } = await supabase
                .from('profiles')
                .update({ equipped_frame: frame, equipped_aura: aura })
                .eq('id', user.id);
            if (profileError) console.warn('Profile cosmetic sync failed:', profileError.message);

            await loadAvatar();
            broadcastSync('smarter_poker_avatar_sync', 'refresh');
            return { success: true };
        } catch (error) {
            console.warn('Error setting cosmetics:', error);
            return { success: false, error: error.message };
        }
    }

    const dismissWelcomeModal = () => {
        setShowWelcomeModal(false);
        // Persist so it never shows again for this user
        if (user?.id) {
            try { localStorage.setItem(`sp-welcome-shown-${user.id}`, 'true'); } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
        }
    };

    const value = {
        avatar,
        loading,
        user,
        isVip,
        // False until the server has settled the VIP question. Gates must treat
        // this as "unknown" (keep showing a loading state) rather than as
        // "not VIP", so a paying member is never briefly paywalled — that need
        // is what the old devtools-writable localStorage seed was serving.
        vipResolved,
        // DISPLAY ONLY: the device's memory of the last server answer. For a
        // badge drawn a moment early. Never a reason to open a feature.
        vipHint,
        // The server could not answer the VIP question yet (it is being asked
        // again). With vipResolved false this is the retry state.
        vipCheckFailed,
        initializing, // CRITICAL: Consumers must check this before showing "not logged in" UI
        showWelcomeModal,
        dismissWelcomeModal,
        selectPresetAvatar,
        createCustomAvatar,
        setActiveAvatar,
        setAvatarCosmetics,
        refreshAvatar: loadAvatar,
        refreshUser
    };

    return (
        <AvatarContext.Provider value={value}>
            {children}
        </AvatarContext.Provider>
    );
}

export default AvatarContext;
