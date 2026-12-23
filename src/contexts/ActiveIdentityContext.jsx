/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ACTIVE IDENTITY CONTEXT — Personal vs Club Page Identity Switcher
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Allows Club Commander users to switch between posting/messaging as
 * themselves (personal) or as their Club Page.
 * 
 * Similar to SmarterPoker's "Switch to Page" feature.
 * 
 * Usage:
 *   const { activeIdentity, switchToPersonal, switchToClub, isClubMode } = useActiveIdentity();
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import { getAuthUser, getAccessToken } from '../lib/authUtils';

// Bearer header for /api/social/pages calls that ask for the caller's own
// pages: the route grants the owner view only to the verified token.
function ownerAuthInit() {
    const token = getAccessToken();
    return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
}

const ActiveIdentityContext = createContext({
    activeIdentity: { mode: 'personal', clubPage: null },
    switchToPersonal: () => { },
    switchToClub: () => { },
    isClubMode: false,
    clubPage: null,
    hasClubPage: false,
    ownedPages: [], // All pages owned/managed by user
});

const STORAGE_KEY = 'active-identity';

export function ActiveIdentityProvider({ children }) {
    // Initialize from localStorage SYNCHRONOUSLY to prevent persist/load race condition.
    // Without this, the persist effect (which fires on [activeIdentity] changes) would
    // overwrite localStorage with the default 'personal' state before the load effect
    // could read and restore the stored 'club' identity.
    const [activeIdentity, setActiveIdentity] = useState(() => {
        if (typeof window === 'undefined') return { mode: 'personal', clubPage: null };
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) {
                const parsed = JSON.parse(stored);
                if (parsed && parsed.mode) return parsed;
            }
        } catch (e) {
            console.warn('[ActiveIdentity] Failed to load stored identity:', e);
        }
        return { mode: 'personal', clubPage: null };
    });
    const [ownedPages, setOwnedPages] = useState([]);
    // Settled once club-page detection has finished, whether it found anything
    // or not. Without this, consumers cannot tell "still fetching" from "this
    // user genuinely owns no clubs" - and the messenger's Club Arena drawer sat
    // on "Loading your clubs..." forever whenever the lookup came back empty or
    // threw (both paths below swallow into console.warn).
    const [identityLoaded, setIdentityLoaded] = useState(false);

    // Auto-detect club page for Commander users
    // HARDENED: Always checks by owner_id as fallback, even without commander_staff in localStorage.
    // This ensures freshly registered Commanders can see their Club Page immediately after registration.
    useEffect(() => {
        let mounted = true; // Unmount guard — prevents state update on unmounted component

        const detectClubPage = async () => {
            try {
                // ── Step 1: Get userId from localStorage (AbortError-immune) ──
                // Uses the proven getAuthUser() utility which reads smarter-poker-auth
                // with 3-level fallback (explicit key → legacy sb-* keys → cached header user)
                const authUser = getAuthUser();
                const userId = authUser?.id || null;

                if (!userId) return; // Not logged in, nothing to detect

                let pagesFound = [];

                // PERF (2026-08-24): steps 2 and 3 used to be awaited one after
                // the other, so a Commander paid two SERIAL /api/social/pages
                // round-trips before the club drawer could settle. They share
                // no data - step 3 is merged INTO step 2's result afterwards -
                // so both are fired at once and merged when they land.
                //
                // Note on "skip the second call for users who own nothing": it
                // cannot be skipped, because the owner_id lookup IS the call
                // that discovers whether the user owns a page at all. What can
                // be skipped is the venue lookup, and that was already gated on
                // `commander_staff` - so a user with no club still makes
                // exactly ONE request here, as before.
                const venueId = (() => {
                    try {
                        const stored = localStorage.getItem('commander_staff');
                        if (!stored) return null;
                        return JSON.parse(stored)?.venue_id || null;
                    } catch (e) {
                        console.warn('[App] Handled exception:', e?.message || e);
                        return null;
                    }
                })();

                // Returns the page array, or null for "nothing usable" - every
                // failure path stays swallowed exactly as it was before.
                const readPages = async (url) => {
                    try {
                        // The owner view of /api/social/pages (own private
                        // pages, memberships, unread counts) is decided from
                        // the bearer token, never from owner_id alone.
                        const res = await fetch(url, ownerAuthInit());
                        if (!res.ok) return null;
                        const json = await res.json();
                        // A `restricted` row says only that a page exists; it
                        // is not a page this viewer can act as.
                        const pages = json?.success && Array.isArray(json.data)
                            ? json.data.filter((p) => p && !p.restricted)
                            : [];
                        return pages.length > 0 ? pages : null;
                    } catch (e) {
                        console.warn('[App] Handled exception:', e?.message || e);
                        return null;
                    }
                };

                // Step 2: venue_id lookup (only when commander_staff exists).
                // Step 3: owner_id lookup - always. This catches freshly
                //         registered Commanders who have not logged into
                //         Commander yet (so commander_staff is absent), and
                //         gets ALL pages the user owns or is a member of.
                const [venuePages, ownerPages] = await Promise.all([
                    venueId
                        ? readPages(`/api/social/pages?linked_venue_id=${venueId}`)
                        : Promise.resolve(null),
                    readPages(`/api/social/pages?owner_id=${userId}&include_memberships=true`),
                ]);

                if (!mounted) return;
                if (venuePages) pagesFound = [...venuePages];

                if (ownerPages) {
                    // Merge by id, FIELD-WISE. Skipping duplicates
                    // outright meant the step-2 venue lookup won, and
                    // that endpoint does not return unread_count --
                    // only this owner_id + include_memberships call
                    // does (it runs fn_get_all_identity_unread_counts).
                    // So for anyone with commander_staff in
                    // localStorage the enriched copy was discarded and
                    // every club badge read 0 until the 5-minute live
                    // sync happened to fire. Later fields win only
                    // where the earlier record has nothing.
                    const byId = new Map(pagesFound.map(p => [p.id, p]));
                    for (const p of ownerPages) {
                        const existing = byId.get(p.id);
                        if (!existing) {
                            pagesFound.push(p);
                            byId.set(p.id, p);
                            continue;
                        }
                        for (const [k, v] of Object.entries(p)) {
                            if (v !== null && v !== undefined &&
                                (existing[k] === null || existing[k] === undefined)) {
                                existing[k] = v;
                            }
                        }
                        // unread_count is the whole point of the second
                        // call, so it always wins when present.
                        if (p.unread_count !== null && p.unread_count !== undefined) {
                            existing.unread_count = p.unread_count;
                        }
                    }
                }

                if (mounted && pagesFound.length > 0) {
                    setOwnedPages(pagesFound.map(page => ({
                        id: page.id,
                        name: page.name,
                        avatar_url: page.avatar_url,
                        page_type: page.page_type || 'club',
                        unread_count: page.unread_count || 0,
                        // A club's social page has its OWN id; the club id lives in
                        // linked_entity_id. Club Arena forces identity by CLUB id, so
                        // this field is required for the forceIdentity match below.
                        linked_entity_id: page.linked_entity_id || null,
                        linked_entity_type: page.linked_entity_type || null,
                        slug: page.slug || null,
                    })));
                    console.debug('[ActiveIdentity] Club pages found:', pagesFound.length);
                }
            } catch (e) {
                console.warn('[ActiveIdentity] Club page detection failed:', e);
            } finally {
                if (mounted) setIdentityLoaded(true);
            }
        };

        detectClubPage();
        return () => { mounted = false; }; // Cleanup: mark as unmounted
    }, []);

    // ── Refresh just the per-identity unread counts ──
    //
    // The Club Arena drawer badge sums ownedPages[].unread_count, which is
    // populated once by the page fetch above and then only by the 5-minute
    // identity sync. The inbox beside it refreshes every 30 seconds. So the
    // badge and the club rows under it routinely showed different numbers -
    // not because they disagreed on the maths (they no longer do, see
    // 'identity_unread_counts_match_the_inbox') but because one was minutes
    // stale. The messenger calls this on the same tick as its inbox poll.
    const refreshUnreadCounts = useCallback(async () => {
        try {
            const authUser = getAuthUser();
            const userId = authUser?.id;
            if (!userId) return;
            const res = await fetch(
                `/api/social/pages?owner_id=${userId}&include_memberships=true`,
                ownerAuthInit()
            );
            if (!res.ok) return;
            const json = await res.json();
            if (!json?.success || !Array.isArray(json.data)) return;
            const counts = new Map(
                json.data.map((p) => [p.id, p.unread_count || 0])
            );
            setOwnedPages((prev) => {
                let changed = false;
                const next = prev.map((p) => {
                    if (!counts.has(p.id)) return p;
                    const fresh = counts.get(p.id);
                    if (fresh === p.unread_count) return p;
                    changed = true;
                    return { ...p, unread_count: fresh };
                });
                return changed ? next : prev;
            });
        } catch (e) {
            console.warn('[ActiveIdentity] Unread refresh failed:', e?.message || e);
        }
    }, []);

    // Persist to localStorage on change
    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(activeIdentity));
        } catch (e) {
            console.warn('[ActiveIdentity] Failed to persist identity:', e);
        }
    }, [activeIdentity]);

    // ── Cross-Tab Identity Sync ──
    // When identity changes in another tab via localStorage, update this tab
    useEffect(() => {
        const handleStorageChange = (e) => {
            if (e.key !== STORAGE_KEY || !e.newValue) return;
            try {
                const parsed = JSON.parse(e.newValue);
                if (parsed && parsed.mode) {
                    setActiveIdentity(parsed);
                    console.debug('[ActiveIdentity] Synced from another tab:', parsed.mode);
                }
            } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
        };
        window.addEventListener('storage', handleStorageChange);
        return () => window.removeEventListener('storage', handleStorageChange);
    }, []);

    // ── Force Identity via URL ──
    // Allows embedding apps (like Club Arena) to force a specific identity.
    // A ref gate ensures this only fires once per page load — prevents a flip-flop
    // loop where: parent sets clubId → context updates → storage listener fires →
    // context updates again → forceIdentity fires again → repeat.
    const forceAppliedRef = useRef(false);
    // Which forceId the ref above was set FOR. The provider sits above
    // <PageErrorBoundary key={pageInstanceKey}> in _app.js, so it survives every
    // client-side navigation — and this effect depended only on [ownedPages]
    // while reading the URL imperatively. Result: navigating in-app to
    // ?clubId=<uuid> never re-ran it. The club drawer opened (messenger.js
    // watches router.query) while the identity stayed personal, so outgoing
    // messages carried contextEntityId: null and the user silently messaged as
    // themselves inside the club inbox. Only a full document load worked, which
    // is why the iframe looked fine and in-app links did not.
    const lastForceIdRef = useRef(null);
    const router = useRouter();
    useEffect(() => {
        if (typeof window === 'undefined' || ownedPages.length === 0) return;

        const params = new URLSearchParams(window.location.search);
        const forceId = params.get('forceIdentity') || params.get('clubId');

        // Apply once per DISTINCT forceId. Re-running for the same one would
        // undo a manual switch the user made after arriving.
        if (forceAppliedRef.current && lastForceIdRef.current === forceId) return;

        if (forceId) {
            lastForceIdRef.current = forceId;
            if (forceId === 'personal') {
                setActiveIdentity({ mode: 'personal', clubPage: null });
                forceAppliedRef.current = true;
            } else {
                // Club Arena passes the CLUB id (clubId=<uuid>), which equals a
                // page linked_entity_id, NOT its social-page id. Also accept a direct
                // page id or slug so the switcher works regardless of the identifier.
                const page = ownedPages.find(p =>
                    p.id === forceId ||
                    p.linked_entity_id === forceId ||
                    p.slug === forceId
                );
                if (page) {
                    console.debug('[ActiveIdentity] Force switching to:', page.name);
                    setActiveIdentity({ mode: 'club', clubPage: page });
                    forceAppliedRef.current = true;
                }
            }
        }
    // ownedPages: the pages have to exist before we can match one.
    // router.asPath: the URL is an input to this effect, so it belongs here.
    // activeIdentity is deliberately absent — that is the flip-flop loop.
    }, [ownedPages, router.asPath]);

    const switchToPersonal = useCallback(() => {
        console.debug('[ActiveIdentity] Switching to personal');
        setActiveIdentity({ mode: 'personal', clubPage: null });
    }, []);

    // Debounce ref to prevent race conditions from rapid switching
    const switchDebounceRef = useRef(null);

    // Cleanup debounce timer on unmount — prevents zombie timeout
    useEffect(() => {
        return () => {
            if (switchDebounceRef.current) clearTimeout(switchDebounceRef.current);
        };
    }, []);

    const switchToClub = useCallback((clubPage = null) => {
        // When called without an explicit page, auto-select the first available page
        const page = clubPage || (ownedPages.length > 0 ? ownedPages[0] : null);
        if (!page) {
            console.warn('[ActiveIdentity] No club page available to switch to');
            return;
        }
        // 100ms debounce to prevent rapid switching race conditions
        if (switchDebounceRef.current) clearTimeout(switchDebounceRef.current);
        switchDebounceRef.current = setTimeout(() => {
            console.debug('[ActiveIdentity] Switching to club:', page.name);
            setActiveIdentity({ mode: 'club', clubPage: page });
        }, 100);
    }, [ownedPages]);

    // ── Stale Identity Guard ──
    // If the stored club page was deleted (admin action, etc.), auto-reset to personal
    useEffect(() => {
        if (activeIdentity.mode !== 'club' || !activeIdentity.clubPage?.id) return;
        let mounted = true; // Unmount guard — prevents state update after unmount
        const validateClubPage = async () => {
            try {
                // With the token: a page that is not public answers 404 to
                // anyone the route cannot verify, and a 404 here drops the
                // identity.
                const res = await fetch(`/api/social/pages?id=${activeIdentity.clubPage.id}`, ownerAuthInit());
                if (!mounted) return; // Guard: component unmounted during fetch
                if (!res.ok) {
                    // ONLY a 404 means "this page is gone". Treating every
                    // non-2xx as deletion meant one transient 5xx from Supabase
                    // or the edge silently dropped the user back to their
                    // personal identity and stripped the page from ownedPages --
                    // and in the Club Arena iframe the forceApplied gate then
                    // blocked re-application, so it never came back without a
                    // reload.
                    if (res.status === 404) {
                        console.warn('[ActiveIdentity] Club page 404 - page deleted, resetting to personal');
                        setActiveIdentity({ mode: 'personal', clubPage: null });
                        setOwnedPages(prev => prev.filter(p => p.id !== activeIdentity.clubPage.id));
                    } else {
                        console.warn('[ActiveIdentity] Club page check failed (HTTP', res.status, ') - keeping identity, this is not evidence of deletion');
                    }
                    return;
                }
                const json = await res.json();
                if (!mounted) return; // Guard: component unmounted during parse
                // Pages API returns { success, data } — data is object for single lookup
                if (!json.success || !json.data) {
                    console.warn('[ActiveIdentity] Stale club page detected, resetting to personal');
                    setActiveIdentity({ mode: 'personal', clubPage: null });
                    setOwnedPages(prev => prev.filter(p => p.id !== activeIdentity.clubPage.id));
                }
            } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
        };
        validateClubPage();
        return () => { mounted = false; }; // Cleanup: mark as unmounted
    }, []); // Only on mount

    // ── Club Avatar Live Sync ──
    // Refreshes club page data when tab regains focus or every 5 minutes.
    // Catches name/avatar changes made in Commander without requiring a page reload.
    useEffect(() => {
        if (ownedPages.length === 0) return;
        let mounted = true;
        let inFlight = false;
        let missedWhileHidden = false;

        const refreshClubData = async () => {
            if (inFlight) return;
            inFlight = true;
            try {
                // Fetch all owned pages to bulk-refresh
                const authUser = getAuthUser();
                if (!authUser?.id) return;
                
                const res = await fetch(`/api/social/pages?owner_id=${authUser.id}&include_memberships=true`, ownerAuthInit());
                if (!mounted || !res.ok) return;
                const json = await res.json();
                if (!mounted || !json.success || !json.data) return;
                
                const freshPages = json.data;
                const newOwnedPages = freshPages.map(page => ({
                    id: page.id,
                    name: page.name,
                    avatar_url: page.avatar_url,
                    page_type: page.page_type || 'club',
                    unread_count: page.unread_count || 0,
                    linked_entity_id: page.linked_entity_id || null,
                    linked_entity_type: page.linked_entity_type || null,
                    slug: page.slug || null,
                }));

                const isChanged = JSON.stringify(newOwnedPages) !== JSON.stringify(ownedPages);

                if (isChanged) {
                    setOwnedPages(newOwnedPages);
                    // Also update active identity if currently in club mode
                    setActiveIdentity(prev => {
                        if (prev.mode !== 'club' || !prev.clubPage?.id) return prev;
                        const freshActive = freshPages.find(p => p.id === prev.clubPage.id);
                        if (freshActive) {
                            return { 
                                ...prev, 
                                clubPage: { ...prev.clubPage, name: freshActive.name, avatar_url: freshActive.avatar_url } 
                            };
                        } else {
                            // The active club page was deleted
                            return { mode: 'personal', clubPage: null };
                        }
                    });
                    console.debug('[ActiveIdentity] Club data refreshed');
                }
            } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
            finally { inFlight = false; }
        };

        // Refresh on tab focus
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
                missedWhileHidden = false;
                refreshClubData();
            }
        };
        document.addEventListener('visibilitychange', handleVisibility);

        // Periodic refresh every 5 minutes (skip while hidden)
        const interval = setInterval(() => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
                missedWhileHidden = true;
                return;
            }
            refreshClubData();
        }, 5 * 60 * 1000);

        return () => {
            mounted = false;
            document.removeEventListener('visibilitychange', handleVisibility);
            clearInterval(interval);
        };
    }, [ownedPages.map(p => p.id).join(',')]);

    const value = {
        activeIdentity,
        switchToPersonal,
        switchToClub,
        isClubMode: activeIdentity.mode === 'club',
        clubPage: activeIdentity.clubPage || (ownedPages.length > 0 ? ownedPages[0] : null),
        hasClubPage: ownedPages.length > 0,
        ownedPages,
        identityLoaded,
        refreshUnreadCounts,
    };

    return (
        <ActiveIdentityContext.Provider value={value}>
            {children}
        </ActiveIdentityContext.Provider>
    );
}

export function useActiveIdentity() {
    return useContext(ActiveIdentityContext);
}

export default ActiveIdentityContext;
