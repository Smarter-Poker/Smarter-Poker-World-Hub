/**
 * AVATAR CONTEXT
 * Global context provider for user avatar state
 * Makes avatar available throughout the entire app
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import supabase from '../lib/supabase';
import { getUserAvatar, setPresetAvatar, generateCustomAvatar } from '../services/avatar-service';
import { getAuthUser } from '../lib/authUtils';
import { listenBroadcast, broadcastSync } from '../lib/broadcastSync';
import { busEmit } from '../engine/EventBus';
import { useProfileRealtime } from '../hooks/useProfileRealtime';
import { writeVipProof, readVipProof, clearVipProof } from '../lib/gates/vipCache';
import { invalidateHeaderStats } from '../lib/headerStats';
import { fetchJsonWithDeadline } from '../lib/server/fetchJsonWithDeadline';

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
    function recordIdentity(id) {
        if (identityRef.current.id === id) return;
        identityRef.current = { id, generation: identityRef.current.generation + 1 };
        vipRequestRef.current++;
        setIsVip(false);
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
    // CRITICAL: Track auth initialization to prevent race condition
    // This stays true until INITIAL_SESSION event fires from Supabase
    const [initializing, setInitializing] = useState(true);
    // NEW USER WELCOME: Track whether to show welcome modal
    const [showWelcomeModal, setShowWelcomeModal] = useState(false);

    // Fetch VIP status from server-side API bridge (with fallbacks)
    async function fetchVipStatus(userId) {
        if (!userId || identityRef.current.id !== userId) return;
        const generation = identityRef.current.generation;
        const request = ++vipRequestRef.current;
        const current = () => identityRef.current.id === userId &&
            identityRef.current.generation === generation && vipRequestRef.current === request;
        try {
            const token = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}').access_token;
            const data = await fetchJsonWithDeadline(`/api/vip/check-status?userId=${userId}`, {
                requestOptions: { headers: token ? { Authorization: `Bearer ${token}` } : {} }
            });
            if (!current()) return;
            if (data) {
                const vipStatus = data.isVip === true;
                setIsVip(vipStatus);
                writeVipProof(userId, vipStatus);
                try {
                    if (typeof sessionStorage !== 'undefined') {
                        sessionStorage.removeItem('sp_vip_force_refresh');
                    }
                } catch (_) { /* SSR / private-mode Safari */ }
            } else {
                // Only the user-bound, expiring server proof is an offline fallback.
                setIsVip(readVipProof(userId));
            }
        } catch (err) {
            if (!current()) return;
            if (err?.name !== 'AbortError' && err?.name !== 'TimeoutError') console.warn('Error fetching VIP status:', err);
            setIsVip(readVipProof(userId));
        } finally {
            if (current()) setVipResolved(true);
        }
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
            const ENSURE_PROFILE_TTL_MS = 10 * 60 * 1000;
            try {
                if (typeof sessionStorage !== 'undefined') {
                    const lastOk = Number(sessionStorage.getItem(ensureKey) || 0);
                    if (Number.isFinite(lastOk) && lastOk > 0 && (Date.now() - lastOk) < ENSURE_PROFILE_TTL_MS) {
                        return;
                    }
                }
            } catch (_) { /* SSR / private-mode Safari */ }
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
                try {
                    if (typeof sessionStorage !== 'undefined') {
                        sessionStorage.setItem(ensureKey, String(Date.now()));
                    }
                } catch (_) { /* SSR / private-mode Safari */ }
                // THE WELCOME PACKAGE IS EARNED BY PHONE VERIFICATION (2026-10-07).
                // The "500 Diamonds + 30-Day VIP Card" popup is only true once the
                // package was actually granted; a brand-new unverified player is
                // shown /hub/verify-phone instead, and its success screen is the
                // welcome. ensure-profile says which case this is.
                // VIP SIGNUP PROMO (2026-12-14): the popup's art promises "500
                // Diamonds In Your Account", which phone verification no longer
                // pays (the $1 VIP signup does), so it opens only for a package
                // that really carried diamonds. ensure-profile reports 0 now.
                if ((data.created || data.isBrandNew) && data.welcomePackage?.granted === true
                    && Number(data.welcomePackage?.diamonds || 0) > 0) {
                    console.debug('[ANTIGRAVITY] Profile was missing or brand new - checking welcome modal for:', data.profile?.username);

                    // NEW USER WELCOME PACKAGE: Trigger welcome modal
                    // Only show once per user via localStorage flag
                    const welcomeKey = `sp-welcome-shown-${user.id}`;
                    if (!localStorage.getItem(welcomeKey)) {
                        setShowWelcomeModal(true);
                        // Dispatch VIP bus event so header updates immediately
                        window.dispatchEvent(new CustomEvent('vip-status-changed', { detail: { vipGranted: true } }));
                        // BUS EVENT: Hydrate diamond balance across the UI immediately
                        busEmit.diamondsEarned(0, 'Welcome Package Hydration');
                    }
                }
            } catch (err) {
                if (err.name === 'AbortError' || err.name === 'TimeoutError') {
                    console.warn('[ANTIGRAVITY] ensure-profile timed out (non-blocking)');
                } else {
                    console.warn('[ANTIGRAVITY] ensure-profile failed:', err);
                }
            }
        }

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
                    // Return handoff deduplication: if a fresh (<5 min) user-bound
                    // server VIP proof already exists and no vip-status-changed event
                    // forced a refresh, hydrate immediately without a redundant round-trip.
                    const VIP_FRESH_TTL_MS = 5 * 60 * 1000;
                    const VIP_PROOF_TTL_MS_FALLBACK = 24 * 60 * 60 * 1000;
                    let hasFreshVipProof = false;
                    let vipRefreshForced = false;
                    try {
                        if (typeof sessionStorage !== 'undefined') {
                            vipRefreshForced = sessionStorage.getItem('sp_vip_force_refresh') === '1';
                        }
                    } catch (_) { /* SSR / private-mode Safari */ }
                    if (!vipRefreshForced && readVipProof(session.user.id) === true) {
                        try {
                            if (typeof localStorage !== 'undefined') {
                                const rawProof = localStorage.getItem('sp-vip-proof');
                                if (rawProof) {
                                    const parsedProof = JSON.parse(rawProof);
                                    const writtenAt = Number.isFinite(parsedProof?.ts)
                                        ? parsedProof.ts
                                        : (Number.isFinite(parsedProof?.exp) ? parsedProof.exp - VIP_PROOF_TTL_MS_FALLBACK : 0);
                                    if (writtenAt > 0 && (Date.now() - writtenAt) >= 0 && (Date.now() - writtenAt) < VIP_FRESH_TTL_MS) {
                                        hasFreshVipProof = true;
                                    }
                                }
                            }
                        } catch (_) { /* ignore malformed proof */ }
                    }
                    if (hasFreshVipProof) {
                        setIsVip(true);
                        setVipResolved(true);
                    } else {
                        fetchVipStatus(session.user.id)
                            .catch(e => console.warn('[AvatarContext] fetchVipStatus error:', e?.message || e));
                    }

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
                    try {
                        if (typeof sessionStorage !== 'undefined') {
                            sessionStorage.removeItem(`sp_ensure_profile_ok:${session.user.id}`);
                        }
                    } catch (_) { /* SSR / private-mode Safari */ }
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
                setAvatar(prev => ({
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
            setIsVip(vipStatus === true);
            setVipResolved(true);
            writeVipProof(sourceUserId, vipStatus === true);
        },
    });

    useEffect(() => {
        if (!user?.id) return;
        const cleanupVipSync = listenBroadcast('smarter_poker_vip_sync', () => {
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
            const rawMetaPic = user.user_metadata?.avatar_url;
            const profilePic = rawMetaPic && !isLegacyLetterSvg(rawMetaPic) ? rawMetaPic : null;
            if (profilePic) {
                setAvatar({ type: 'profile_upload', imageUrl: profilePic });
            } else {
                setAvatar({
                    type: 'preset',
                    id: 'free-arch-002',
                    imageUrl: '/avatars/free/ninja.webp',
                    name: 'Shadow Ninja'
                });
            }
        } finally {
            setLoading(false);
        }
    }

    async function selectPresetAvatar(avatarId, scope = 'arena') {
        if (!user) return { success: false, error: 'Not authenticated' };

        // Pass VIP status so the service can unlock the full library for VIP members
        const result = await setPresetAvatar(user.id, avatarId, { isVip, scope });

        if (result.success) {
            await loadAvatar(); // Refresh avatar
            // Broadcast avatar change to other tabs
            broadcastSync('smarter_poker_avatar_sync', 'refresh');
            // Notify same-tab listeners (header, hamburger menu, open games)
            // that profiles.avatar_url changed
            if (result.imageUrl && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('profile-updated', {
                    detail: { avatar_url: result.imageUrl }
                }));
            }
        }

        return result;
    }

    async function createCustomAvatar(prompt, isVip = false, photoFile = null) {
        if (!user) return { success: false, error: 'Not authenticated' };

        const result = await generateCustomAvatar(user.id, prompt, isVip, photoFile);

        if (result.success) {
            await loadAvatar(); // Refresh avatar
        }

        return result;
    }

    async function setActiveAvatar(imageUrl, type = 'custom', presetAvatarId = null, prompt = null, scope = 'arena') {
        if (!user) return { success: false, error: 'Not authenticated' };

        try {
            // Update user avatar in database using correct column names
            const { error } = await supabase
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
                const { error: profileError } = await supabase
                    .from('profiles')
                    .update(updateData)
                    .eq('id', user.id);
                if (profileError) console.warn('Profile avatar sync failed (non-fatal):', profileError.message);
            }

            await loadAvatar(); // Refresh avatar

            // Broadcast avatar change to other tabs
            broadcastSync('smarter_poker_avatar_sync', 'refresh');

            // Notify same-tab listeners that profiles.avatar_url changed
            if (imageUrl && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('profile-updated', {
                    detail: { avatar_url: imageUrl }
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
