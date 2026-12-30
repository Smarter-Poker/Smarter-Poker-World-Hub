/**
 * SocialLayer.jsx — Feature #4: Social Layer: See Friends At Venues
 * Shows friends checked in at venues with geofence integration.
 */
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getFreshAccessToken } from '../../lib/authUtils';
import { useModalHistory } from '../../hooks/useModalHistory';
import { useScrimDismiss } from '../../hooks/useScrimDismiss';
import { PokerNearMeConsoleIcon, PokerNearMePanelShell } from './PokerNearMeConsole';
import { resolveAvatarDisplay, handleAvatarImageError } from '../../lib/resolveAvatarDisplay';

// Friend check-ins older than this are history, not "at the venue right now".
const CHECKIN_WINDOW_MS = 24 * 60 * 60 * 1000;
// pages/api/poker/checkins.js FRIEND_IDS_MAX: the batched friends read refuses
// a longer list, so the feed asks for at most this many friends.
const FRIEND_BATCH_MAX = 50;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function timeAgo(dateStr) {
    const now = Date.now();
    const then = new Date(dateStr).getTime();
    const diff = Math.floor((now - then) / 1000);
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
}

export default function SocialLayer(props) {
    // Destroy the previous account's token, requests and open invite together.
    return <AccountSocialLayer key={props.userId || 'signed-out'} {...props} />;
}

function AccountSocialLayer({ userId, userLocation, venues = [], authToken, requireOnline }) {
    // Raw recent friend check-ins; the per-venue grouping is derived at render
    // time (friendCheckins below) so a new venue list never costs a re-fetch.
    const [recentFriendCheckins, setRecentFriendCheckins] = useState([]);
    const [friendsList, setFriendsList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [readError, setReadError] = useState('');
    const [inviteModal, setInviteModal] = useState(null);
    const [copyStatus, setCopyStatus] = useState('');
    const linkField = useRef(null);
    const inviteRevision = useRef(0);
    const [refreshing, setRefreshing] = useState(false);
    const abortRef = useRef(null);
    // BUG FIX: fetchFriendCheckins used to reuse fetchFriends' controller, so a
    // re-run of fetchFriends aborted the in-flight check-in requests and the venue
    // map silently collapsed to empty. Each request group now owns its controller.
    const checkinsAbortRef = useRef(null);
    const isMounted = useRef(true);

    // WIRING FIX: the lobby call site renders <SocialLayer> with no authToken prop, so
    // every request here ran unauthenticated — and /api/poker/checkins requires a Bearer
    // token on both the friends branch and the user_id branch. Fall back to the client's
    // own session token (getFreshAccessToken) when the prop is absent.
    const [resolvedToken, setResolvedToken] = useState(authToken || null);
    // REQUEST FLOOD FIX (2026-11-28): the friends list used to be requested
    // once WITHOUT a token (a guaranteed 401) and again when the token arrived.
    // The fetch now waits until token resolution has finished either way.
    const [tokenSettled, setTokenSettled] = useState(!!authToken);
    useEffect(() => {
        let cancelled = false;
        if (authToken) {
            setResolvedToken(authToken);
            setTokenSettled(true);
            return () => { cancelled = true; };
        }
        if (!userId) { setTokenSettled(true); return undefined; }
        (async () => {
            try {
                const token = await getFreshAccessToken();
                if (!cancelled && token) setResolvedToken(token);
            } catch (err) {
                console.warn('[SocialLayer] Could not resolve access token:', err?.message || err);
            } finally {
                if (!cancelled) setTokenSettled(true);
            }
        })();
        return () => { cancelled = true; };
    }, [authToken, userId]);

    const authHeaders = useCallback(
        () => (resolvedToken ? { Authorization: `Bearer ${resolvedToken}` } : {}),
        [resolvedToken]
    );

    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
            if (abortRef.current) abortRef.current.abort();
            if (checkinsAbortRef.current) checkinsAbortRef.current.abort();
        };
    }, []);

    // Fetch friends list
    const fetchFriends = useCallback(async () => {
        if (abortRef.current) abortRef.current.abort();
        const ac = new AbortController();
        abortRef.current = ac;
        const signal = ac.signal;

        if (!userId) {
            setLoading(false);
            return;
        }
        if (!tokenSettled) return;
        try {
            const headers = authHeaders();
            // WIRING FIX: '/api/friends/list' has no handler (verified against the full
            // repo — only pages/api/friends/index.js exists), so this 404'd on every load
            // and the Friends feed was permanently empty. The real contract is
            // GET /api/friends?action=list, which derives identity from the JWT (not a
            // query param) and answers { success, data: { friends: [...] } }.
            const res = await fetch('/api/friends?action=list', { headers, signal });
            if (!res.ok) throw new Error('Friends unavailable');
            const data = await res.json();
            if (!isMounted.current || signal.aborted) return;
            const rows = data?.data?.friends ?? data?.friends ?? data?.data;
            if (data?.success === false || !Array.isArray(rows)) throw new Error('Invalid friends list');
            setReadError('');
            setFriendsList(rows);
            // BUG FIX: loading was only cleared on !res.ok or catch. A successful
            // response with zero friends left the spinner ("Finding friends...") up
            // forever, because the effect below skips fetchFriendCheckins — the only
            // other success-path setLoading(false) — when the list is empty.
            setLoading(false);
        } catch (err) {
            if (!isMounted.current || signal.aborted) return;
            setReadError('friends');
            console.warn('Failed to fetch friends:', err);
            setLoading(false);
        }
    }, [userId, authHeaders, tokenSettled]);

    // The check-in fan-out is keyed on WHO the friends are, not on the identity
    // of the friends array, so an identical list never re-requests.
    const friendsListRef = useRef(friendsList);
    friendsListRef.current = friendsList;
    const friendKey = useMemo(() => friendsList.map(f => String(f.friend_id || f.id)).join(','), [friendsList]);

    // Fetch recent check-ins from friends
    const fetchFriendCheckins = useCallback(async () => {
        if (!userId) return;
        if (checkinsAbortRef.current) checkinsAbortRef.current.abort();
        const checkinsController = new AbortController();
        checkinsAbortRef.current = checkinsController;
        try {
            // Get all recent checkins and filter to friends
            const friendsList = friendsListRef.current;
            const friendIds = friendsList.map(f => f.friend_id || f.id);
            if (friendIds.length === 0) {
                setRecentFriendCheckins([]);
                setLoading(false);
                return;
            }

            // Batch fetch checkins for each friend (last 24h).
            // BUG FIX 1: the request carried no time bound, so a friend's ENTIRE
            // check-in history came back and every row was rendered with a green
            // "online" dot and counted in the "N active" badge — a check-in from
            // three weeks ago looked like the friend was at the venue right now.
            // BUG FIX 2: this was a serial await loop (up to 50 sequential round
            // trips), then a parallel fan-out; it is now one batched request.
            const cutoffMs = Date.now() - CHECKIN_WINDOW_MS;
            const since = new Date(cutoffMs).toISOString();
            // WIRING FIX 3: these requests carried NO Authorization header, but
            // /api/poker/checkins hard-requires a Bearer token on the user_id branch
            // (it is a physical location log). Every call 401'd, the 401 was swallowed
            // by the `r.ok ? ... : { checkins: [] }` fallback, and "Friends at Venues"
            // rendered its empty state even when friends were checked in.
            // REQUEST FLOOD FIX (2026-11-28): this was one `?user_id=<friend>`
            // request per friend (up to 50 on every load). `friend_ids=` asks
            // for all of them at once; the server applies the same accepted-
            // friendship check to every id against the caller's JWT and
            // answers only the ones the caller may read.
            const headers = authHeaders();
            const targets = [...new Set(friendIds.map(fid => String(fid)).filter(fid => UUID_RE.test(fid)))].slice(0, FRIEND_BATCH_MAX);
            const byId = new Map(friendsList.map(f => [String(f.friend_id || f.id).toLowerCase(), f]));
            let users = {};
            if (targets.length > 0) {
                try {
                    const res = await fetch(`/api/poker/checkins?friend_ids=${targets.map(encodeURIComponent).join(',')}&since=${encodeURIComponent(since)}`, {
                        headers,
                        signal: checkinsController.signal,
                    });
                    const data = res.ok ? await res.json() : null;
                    if (!data?.success || !data.users || typeof data.users !== 'object' || Array.isArray(data.users)) {
                        throw new Error('Check-ins unavailable');
                    }
                    users = data.users;
                } catch (fetchErr) {
                    if (checkinsController.signal.aborted) return;
                    throw fetchErr;
                }
            }
            if (!isMounted.current || checkinsController.signal.aborted) return;

            const allCheckins = [];
            Object.entries(users).forEach(([fid, entry]) => {
                const friend = byId.get(String(fid).toLowerCase());
                if (!friend) return;
                (entry?.checkins || []).forEach(c => {
                    // Enforce the 24h window client-side too.
                    const ts = c.created_at ? new Date(c.created_at).getTime() : NaN;
                    if (!Number.isFinite(ts) || ts <= cutoffMs || ts > Date.now()) return;
                    if (c.user_id && String(c.user_id).toLowerCase() !== fid.toLowerCase()) return;
                    allCheckins.push({ ...c, friend });
                });
            });

            // Sort by most recent
            allCheckins.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

            if (!isMounted.current || checkinsController.signal.aborted) return;
            setReadError('');
            setRecentFriendCheckins(allCheckins);
        } catch {
            if (!isMounted.current || checkinsController.signal.aborted) return;
            setRecentFriendCheckins([]);
            setReadError('checkins');
        } finally {
            if (isMounted.current && !checkinsController.signal.aborted) {
                setLoading(false);
                setRefreshing(false);
            }
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId, friendKey, authHeaders]);

    // Expire location evidence even when this screen stays open all day.
    useEffect(() => {
        if (!recentFriendCheckins.length) return;
        const expiry = Date.parse(recentFriendCheckins[recentFriendCheckins.length - 1].created_at) + CHECKIN_WINDOW_MS;
        const timer = setTimeout(() => {
            const cutoff = Date.now() - CHECKIN_WINDOW_MS;
            setRecentFriendCheckins(rows => rows.filter(c => Date.parse(c.created_at) > cutoff));
        }, Math.max(1, expiry - Date.now() + 1));
        return () => clearTimeout(timer);
    }, [recentFriendCheckins]);

    // Aggregate by venue. Venue names come from the current list, so a venue
    // refresh relabels the groups without touching the network.
    const friendCheckins = useMemo(() => {
        const venueMap = {};
        recentFriendCheckins.forEach(c => {
            const vid = c.venue_id;
            if (!/^[1-9][0-9]*$/.test(String(vid))) return;
            if (!venueMap[vid]) {
                const venue = (venues || []).find(v => String(v.id) === String(vid));
                if (!venue || venue.is_active === false || venue.is_suppressed || venue.is_sandbox) return;
                venueMap[vid] = {
                    venue_id: vid,
                    venue_name: venue?.name || `Venue #${vid}`,
                    venue_city: venue?.city || '',
                    venue_state: venue?.state || '',
                    checkins: [],
                };
            }
            venueMap[vid].checkins.push(c);
        });
        return Object.values(venueMap);
    }, [recentFriendCheckins, venues]);

    useEffect(() => {
        fetchFriends();
    }, [fetchFriends]);

    useEffect(() => {
        if (friendKey) {
            fetchFriendCheckins();
        }
        // Auto-refresh stays disabled per product decision; the header Refresh button
        // below replaces it (the old setInterval/clearInterval pair was dead code).
    }, [friendKey, fetchFriendCheckins]);

    // A11Y: the invite modal had no dialog role, no Escape handler and no focus move,
    // so keyboard and screen-reader users tabbed straight past it into the page behind.
    const inviteModalRef = useRef(null);
    // Mobile phase 3: back gesture closes the invite sheet; a drag that merely
    // ends on the scrim does not.
    const closeInvite = useCallback(() => {
        inviteRevision.current++;
        setInviteModal(null);
        setCopyStatus('');
    }, []);
    useModalHistory(!!inviteModal, closeInvite);
    const inviteScrim = useScrimDismiss(closeInvite);
    const inviteOpenerRef = useRef(null);
    useEffect(() => {
        if (!inviteModal) return undefined;
        if (typeof document === 'undefined') return undefined;
        inviteOpenerRef.current = document.activeElement;
        if (inviteModalRef.current) {
            try { inviteModalRef.current.focus(); } catch { /* focus not supported */ }
        }
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                closeInvite();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = prevOverflow;
            const opener = inviteOpenerRef.current;
            if (opener && typeof opener.focus === 'function') {
                try { opener.focus(); } catch { /* element gone */ }
            }
        };
    }, [inviteModal, closeInvite]);

    const handleManualRefresh = useCallback(() => {
        if (refreshing) return;
        setRefreshing(true);
        fetchFriendCheckins();
    }, [refreshing, fetchFriendCheckins]);

    // Share a public destination only. Never include the sender, friend or origin pin.
    const generateInviteLink = venueId => window.location.origin + (
        /^[1-9][0-9]*$/.test(String(venueId))
            ? '/hub/venues/' + venueId + '?action=checkin'
            : '/hub/poker-near-me/lobby'
    );

    const inviteFriends = async () => {
        if (typeof requireOnline === 'function' && !requireOnline()) return;
        const revision = ++inviteRevision.current;
        if (typeof navigator.share === 'function') {
            try {
                await navigator.share({ title: 'Join me on Smarter.Poker', url: generateInviteLink(null) });
                return;
            } catch (error) {
                if (error?.name === 'AbortError') return;
            }
        }
        if (isMounted.current && revision === inviteRevision.current) {
            setInviteModal({ venueId: null, venueName: 'Poker Near Me' });
        }
    };

    const copyInviteLink = async (venueId) => {
        if (typeof requireOnline === 'function' && !requireOnline()) return;
        const revision = ++inviteRevision.current;
        const link = generateInviteLink(venueId);
        try {
            await navigator.clipboard.writeText(link);
            if (isMounted.current && revision === inviteRevision.current) setCopyStatus('Copied');
        } catch {
            if (!isMounted.current || revision !== inviteRevision.current) return;
            linkField.current?.focus();
            linkField.current?.select();
            setCopyStatus('Select the link and copy it manually.');
        }
    };

    const totalFriendsActive = friendCheckins.reduce((sum, vc) => sum + vc.checkins.length, 0);

    return (
        <PokerNearMePanelShell
            as="section"
            className="social-layer pnm-console-tool"
            bodyClassName="pnm-console-tool__body"
            aria-labelledby="pnm-social-layer-title"
        >
            <div className="sl-header">
                <PokerNearMeConsoleIcon name="home" className="pnm-console-tool__header-icon" />
                <h2 id="pnm-social-layer-title">Friends At Venues</h2>
                {totalFriendsActive > 0 && (
                    <span className="sl-badge">{totalFriendsActive} Recent</span>
                )}
                {userId && friendsList.length > 0 && (
                    <button
                        type="button"
                        className="sl-refresh-btn"
                        onClick={handleManualRefresh}
                        disabled={refreshing}
                        title="Refresh friend check-ins"
                    >
                        {refreshing ? 'Refreshing...' : 'Refresh'}
                    </button>
                )}
            </div>

            {!userId && (
                <div className="sl-login-prompt">
                    <PokerNearMeConsoleIcon name="home" className="pnm-console-tool__state-icon" />
                    <p>Sign In To See Your Friends At Poker Venues</p>
                </div>
            )}

            {userId && loading && (
                <div className="sl-loading">
                    <div className="sl-spinner" />
                    <span>Finding Friends...</span>
                </div>
            )}

            {userId && !loading && readError && (
                <div className="sl-empty" role="status">
                    <p className="sl-empty-copy">{readError === 'friends' ? 'Friends unavailable.' : 'Check-ins unavailable.'}</p>
                    <button type="button" className="sl-refresh-btn" disabled={refreshing}
                        onClick={readError === 'friends' ? fetchFriends : handleManualRefresh}>Try Again</button>
                </div>
            )}

            {userId && !loading && !readError && friendCheckins.length === 0 && (
                <div className="sl-empty">
                    <div className="sl-empty-icon">
                        <PokerNearMeConsoleIcon name="home" className="pnm-console-tool__state-icon" />
                    </div>
                    <p className="sl-empty-title">No Nearby Check-Ins</p>
                    <p className="sl-empty-copy">
                        {friendsList.length === 0
                            ? 'Add friends to see when they visit poker rooms!'
                            : `No check-ins from friends in the selected area in the last 24 hours`}
                    </p>
                    <div className="sl-empty-ctas">
                        <button type="button" className="sl-cta-btn sl-cta-checkin" onClick={() => { if (typeof window !== 'undefined') window.location.href = '/hub/poker-near-me/venues'; }}>
                            <PokerNearMeConsoleIcon name="location" />
                            Check In At A Venue
                        </button>
                        <button type="button" className="sl-cta-btn sl-cta-invite" onClick={inviteFriends}>
                            <PokerNearMeConsoleIcon name="share" />
                            Invite Friends
                        </button>
                    </div>
                </div>
            )}

            {userId && !loading && friendCheckins.length > 0 && (
                <div className="sl-venue-list">
                    {friendCheckins.map((vc, i) => (
                        <div key={i} className="sl-venue-group">
                            <div className="sl-venue-header">
                                <div className="sl-venue-info">
                                    <div className="sl-venue-name">{vc.venue_name}</div>
                                    <div className="sl-venue-loc">{vc.venue_city}{vc.venue_state ? `, ${vc.venue_state}` : ''}</div>
                                </div>
                                <div className="sl-venue-count">
                                    <PokerNearMeConsoleIcon name="home" />
                                    {vc.checkins.length}
                                </div>
                            </div>

                            <div className="sl-friend-list">
                                {vc.checkins.map((c, ci) => {
                                    const name = c.user_name || c.friend?.display_name || 'Player';
                                    return (
                                        <div key={ci} className="sl-friend-card">
                                            <div className="sl-avatar">
                                                <img
                                                    src={resolveAvatarDisplay(c.avatar_url || c.friend?.avatar_url, name)}
                                                    alt={name}
                                                    onError={handleAvatarImageError}
                                                    loading="lazy"
                                                />
                                            </div>
                                            <div className="sl-friend-info">
                                                <div className="sl-friend-name">{name}</div>
                                                <div className="sl-friend-time">
                                                    <span className="sl-online-dot" />
                                                    Checked In {timeAgo(c.created_at)}
                                                    {c.message && <span className="sl-friend-msg"> - "{c.message}"</span>}
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                className="sl-invite-btn"
                                                onClick={() => {
                                                    inviteRevision.current++;
                                                    setInviteModal({ venueId: vc.venue_id, venueName: vc.venue_name });
                                                }}
                                            >
                                                <PokerNearMeConsoleIcon name="share" />
                                                Invite
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Invite Modal */}
            {inviteModal && (
                <div className="sl-modal-overlay" role="presentation" {...inviteScrim}>
                    <PokerNearMePanelShell
                        as="div"
                        className="sl-modal pnm-console-tool-subpanel"
                        bodyClassName="sl-modal__body"
                        role="dialog"
                        aria-modal="true"
                        aria-label={`Invite a friend to ${inviteModal.venueName}`}
                        tabIndex={-1}
                        surfaceRef={inviteModalRef}
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="sl-modal-header">
                            <h3>{inviteModal.venueId ? 'Invite To Table' : 'Invite Friends'}</h3>
                            <button type="button" className="sl-modal-close" aria-label="Close invite dialog" onClick={closeInvite}>
                                <PokerNearMeConsoleIcon name="close" />
                                <span>Close</span>
                            </button>
                        </div>
                        <p className="sl-modal-text">
                            Share This Link To Invite Someone To Join You At <strong>{inviteModal.venueName}</strong>:
                        </p>
                        <div className="sl-invite-link-box">
                            <input ref={linkField} aria-label="Invitation link" type="text" value={generateInviteLink(inviteModal.venueId)} readOnly className="sl-invite-link-input" />
                            <button type="button" className="sl-copy-btn" onClick={() => copyInviteLink(inviteModal.venueId)}>
                                Copy
                            </button>
                        </div>
                        <p role="status" className="sl-modal-text">{copyStatus}</p>
                    </PokerNearMePanelShell>
                </div>
            )}

        </PokerNearMePanelShell>
    );
}
