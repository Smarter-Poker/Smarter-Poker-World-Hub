import { AccountLabel } from './PokerAlias';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { MessageCircle, X, ExternalLink, Settings, Check } from './DockIcons';
import {
    DOCK_STORAGE_PREFIX,
    dockId,
    dockName,
    dockAccount,
    dockAccountLabel,
    dockLayout,
    dockNotificationLayout,
    dockHasSurface,
    dockFailureText,
    dockPreviewLayout,
    isDockResolutionCurrent,
    isOfficialBroadcastAccount,
    officialConversationPreview,
    restoreDock,
    shouldElevateOfficialConversation,
    updateDock,
    updateDockPreviews,
} from './dockState.mjs';
import MessengerChat from './MessengerChat';
import { createDockContinuityOwner } from './dockContinuityOwner.mjs';
import { messengerPreviewText } from '../../../lib/messengerPreview.mjs';
import { createRefreshGate, documentIsHidden, announceMessengerActivity } from '../../../lib/messenger/refreshGate.mjs';

// The dock's first inbox read waits for its realtime subscription, at most this long.
const DOCK_FIRST_READ_FALLBACK_MS = 3000;
const DOCK_INITIAL_SUBSCRIBED_COALESCE_MS = 2500;

const DOCK_DEFAULT_AVATAR = '/avatars/table/free_ninja@2x.webp';
function resolveDockAvatar(url) {
    const trimmed = typeof url === 'string' ? url.trim() : '';
    if (!trimmed) return DOCK_DEFAULT_AVATAR;
    if (/^data:image\/svg\+xml\b/i.test(trimmed)) {
        let decoded = trimmed;
        try { decoded = decodeURIComponent(trimmed); } catch { /* keep raw */ }
        if ((/<linearGradient\b/i.test(decoded) && /letter-spacing=["']1["']/i.test(decoded))
            || /<text\b[^>]*>\s*[A-Za-z0-9?]{0,3}\s*<\/text>/i.test(decoded)) {
            return DOCK_DEFAULT_AVATAR;
        }
    }
    return trimmed;
}
function Portrait({ conversation }) {
    return <img src={resolveDockAvatar(conversation?.otherUser?.avatar_url)} alt="" className="dock-avatar" />;
}
export default function MessengerDock({ services }) {
    const { supabase, getAuthUser, getPreferences, listenBroadcast, openMessenger } = services;
    const inboxRequest = async body => {
        const response = await services.request('/api/messenger/get-conversations', { method: 'POST', body: JSON.stringify(body), actorId: identity.current, currentActor: () => identity.current });
        const data = await response.json();
        if (!response.ok || data.success !== true || !Array.isArray(data.conversations)) throw new Error(data.error || 'Messages Are Unavailable');
        return data;
    };
    const [actorId, setActorId] = useState(null);
    const [chats, dispatch] = useReducer(updateDock, []);
    const [previews, previewAction] = useReducer(updateDockPreviews, []);
    const [inbox, setInbox] = useState(false);
    const [conversations, setConversations] = useState([]);
    const [error, setError] = useState('');
    // A refresh nobody asked for reports here: shown inside the open inbox
    // with Retry, never floated over the page (see dockFailureText).
    const [inboxError, setInboxError] = useState('');
    const [loading, setLoading] = useState(false);
    const [viewport, setViewport] = useState({ width: 1024, height: 768 });
    const [popups, setPopups] = useState(true);
    const [settings, setSettings] = useState(false);
    const [hydrated, setHydrated] = useState(null);
    const viewportRef = useRef(viewport);
    viewportRef.current = viewport;
    const identity = useRef(null);
    const [, continuityChanged] = useReducer(value => value + 1, 0);
    const continuityOwner = useRef(null);
    if (!continuityOwner.current) continuityOwner.current = createDockContinuityOwner({ getIdentity: () => identity.current, notify: continuityChanged });
    const interactions = useRef(new Map());
    const resolutions = useRef(new Map());
    const resolveGates = useRef(new Map());
    const [bottom, setBottom] = useState(76);
    const chatsRef = useRef(chats);
    chatsRef.current = chats;
    const generation = useRef(0);
    const inboxSequence = useRef(0);
    const seen = useRef(new Set());
    const loadedActor = useRef(null);
    const preferences = useRef(null);
    const automatic = useRef(popups);
    automatic.current = popups;
    const startedAt = useRef(Date.now());
    const lastTimes = useRef(new Map());
    const inFlightRefresh = useRef(null);
    const mutationSeq = useRef(0);
    const lastRefreshStart = useRef({ actor: null, epoch: -1, at: 0 });
    const layout = dockLayout(chats, viewport, inbox);

    const performResolve = useCallback(async (id, incoming = false) => {
        if (!dockId(id) || !identity.current) return;
        const isExpanded = () => dockLayout(chatsRef.current, viewportRef.current).expanded.some(chat => chat.id === id);
        if (incoming === true && (!automatic.current || isExpanded())) return;
        const actor = identity.current;
        const epoch = generation.current;
        if (!incoming) interactions.current.set(id, (interactions.current.get(id) || 0) + 1);
        const interaction = interactions.current.get(id) || 0;
        const resolution = (resolutions.current.get(id) || 0) + 1;
        resolutions.current.set(id, resolution);
        try {
            if (incoming === true) {
                const prefs = await preferences.current;
                if (identity.current !== actor || generation.current !== epoch || (interactions.current.get(id) || 0) !== interaction || !isDockResolutionCurrent(incoming, resolution, resolutions.current.get(id))) return;
                // Automatic opening respects both the account setting and dock
                // toggle BEFORE spending a workspace=resolve server round-trip.
                if (!automatic.current || prefs?.notifications === false || isExpanded()) return;
            }
            const data = await inboxRequest({ workspace: 'resolve', conversationId: id });
            if (identity.current !== actor || generation.current !== epoch || (interactions.current.get(id) || 0) !== interaction || !isDockResolutionCurrent(incoming, resolution, resolutions.current.get(id)) || data.conversation?.id !== id) return;
            const prefs = await preferences.current;
            if (identity.current !== actor || generation.current !== epoch || (interactions.current.get(id) || 0) !== interaction || !isDockResolutionCurrent(incoming, resolution, resolutions.current.get(id))) return;
            // Explicitly opening a conversation is always allowed. Automatic
            // opening respects both the existing account setting and dock toggle.
            if (incoming && (!automatic.current || prefs?.notifications === false)) return;
            setError('');
            const conversation = { ...data.conversation, dockWorkspace: { workspace: data.clubId ? 'club' : 'social', clubId: data.clubId, folder: data.folder } };
            if (incoming) {
                dispatch({ type: 'refresh', conversation });
                const visible = isExpanded();
                if (!visible) previewAction({ type: 'receive', conversation });
                return;
            }
            previewAction({ type: 'dismiss', id });
            dispatch({ type: 'open', conversation });
            setInbox(false);
        } catch (failure) {
            if (identity.current !== actor || generation.current !== epoch) return;
            if (!incoming) setError(dockFailureText(failure));
        }
    }, []);
    const performResolveRef = useRef(performResolve);
    performResolveRef.current = performResolve;
    const resolve = useCallback((id, incoming = false) => {
        if (!dockId(id) || !identity.current) return Promise.resolve();
        if (incoming !== true) return performResolveRef.current(id, false);
        if (!automatic.current) return Promise.resolve();
        if (dockLayout(chatsRef.current, viewportRef.current).expanded.some(chat => chat.id === id)) return Promise.resolve();
        let convGate = resolveGates.current.get(id);
        if (!convGate) {
            if (resolveGates.current.size >= 128) {
                for (const [oldId, oldGate] of resolveGates.current) {
                    if (!oldGate.pending.running && !oldGate.pending.queued && !oldGate.pending.deferred) {
                        resolveGates.current.delete(oldId);
                        break;
                    }
                }
            }
            convGate = createRefreshGate(() => performResolveRef.current(id, true), { isHidden: documentIsHidden });
            resolveGates.current.set(id, convGate);
        }
        convGate.request();
        return Promise.resolve();
    }, []);

    const refresh = useCallback(async (catchUp = false) => {
        const actor = identity.current;
        if (!actor) return;
        const epoch = generation.current;
        const existing = inFlightRefresh.current;
        if (existing && existing.actor === actor && existing.epoch === epoch && !existing.dirty && existing.mutationSeq === mutationSeq.current) {
            if (catchUp) existing.catchUp = true;
            return existing.promise;
        }
        const active = {
            actor,
            epoch,
            mutationSeq: mutationSeq.current,
            catchUp: !!catchUp,
            dirty: false,
            dirtyCatchUp: false,
            promise: null,
        };
        lastRefreshStart.current = { actor, epoch, at: Date.now() };
        const sequence = ++inboxSequence.current;
        setLoading(true);
        const run = (async () => {
            try {
                const data = await inboxRequest({ workspace: 'dock' });
                if (identity.current !== actor || generation.current !== epoch || sequence !== inboxSequence.current) return;
                setConversations(data.conversations);
                setError(''); setInboxError('');
                for (const conversation of data.conversations) {
                    const previous = lastTimes.current.get(conversation.id) || startedAt.current;
                    const next = Date.parse(conversation.last_message_at);
                    lastTimes.current.set(conversation.id, Math.max(previous, next || 0));
                    if (active.catchUp && next > previous && conversation.unreadCount > 0) void resolve(conversation.id, true);
                    if (chatsRef.current.some(chat => chat.id === conversation.id)) dispatch({ type: 'refresh', conversation: { ...conversation, dockWorkspace: chatsRef.current.find(chat => chat.id === conversation.id)?.conversation?.dockWorkspace } });
                }
            } catch (failure) {
                if (identity.current === actor && generation.current === epoch && sequence === inboxSequence.current) setInboxError(dockFailureText(failure));
            } finally {
                if (inFlightRefresh.current === active) inFlightRefresh.current = null;
                if (identity.current === actor && generation.current === epoch && sequence === inboxSequence.current) setLoading(false);
            }
        })();
        active.promise = run;
        inFlightRefresh.current = active;
        await run;
        if ((active.dirty || mutationSeq.current !== active.mutationSeq) && identity.current === actor && generation.current === epoch && !gate.current?.pending.queued) {
            gate.current?.request(active.dirtyCatchUp);
        }
    }, [resolve]);
    // Every automatic re-read goes through one gate: at most one inbox read in
    // flight plus one trailing read, and none while the tab is hidden (the
    // visibility handler runs the single catch-up). Clean concurrent requests
    // for the same actor reuse the in-flight read when no mutation intervened.
    const refreshRef = useRef(refresh);
    refreshRef.current = refresh;
    const gate = useRef(null);
    if (!gate.current) gate.current = createRefreshGate(catchUp => refreshRef.current(catchUp), { isHidden: documentIsHidden });
    const markRefreshDirty = useCallback((catchUp = false) => {
        ++mutationSeq.current;
        const active = inFlightRefresh.current;
        if (active && active.actor === identity.current && active.epoch === generation.current) {
            active.dirty = true;
            if (catchUp) active.dirtyCatchUp = true;
        }
    }, []);
    const requestRefresh = useCallback((catchUp = false) => {
        const active = inFlightRefresh.current;
        if (!documentIsHidden() && active && active.actor === identity.current && active.epoch === generation.current
            && !active.dirty && active.mutationSeq === mutationSeq.current) {
            if (catchUp) active.catchUp = true;
            return 'coalesced';
        }
        return gate.current.request(catchUp);
    }, []);

    useEffect(() => {
        let mounted = true;
        const accept = user => {
            if (!mounted || identity.current === (user?.id || null)) return;
            identity.current = user?.id || null;
            ++generation.current;
            continuityOwner.current.clear();
            setActorId(identity.current);
            for (const chat of chatsRef.current) dispatch({ type: 'close', id: chat.id });
            setConversations([]); setInbox(false); setError(''); setInboxError('');
            previewAction({ type: 'clear' });
            seen.current.clear(); lastTimes.current.clear(); interactions.current.clear(); resolutions.current.clear(); resolveGates.current.clear();
            inFlightRefresh.current = null; lastRefreshStart.current = { actor: null, epoch: -1, at: 0 };
            loadedActor.current = null; setHydrated(null);
            startedAt.current = Date.now();
            preferences.current = user?.id ? getPreferences(user.id).catch(() => ({ notifications: false })) : null;
        };
        const seed = getAuthUser?.();
        if (seed && typeof seed.then !== 'function') accept(seed);
        const authGeneration = generation.current;
        void Promise.resolve(seed).then(user => { if (mounted && generation.current === authGeneration && user?.id) accept(user); }).catch(() => { if (mounted && generation.current === authGeneration) setError('Sign In To Open Messages'); });
        const { data } = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_OUT') { if (!identity.current) ++generation.current; accept(null); }
            else if (session?.user) accept(session.user);
        });
        return () => { mounted = false; ++generation.current; continuityOwner.current.clear(); data?.subscription?.unsubscribe(); };
    }, []);

    useEffect(() => {
        if (!actorId) return;
        const epoch = generation.current;
        let stored = [];
        try {
            stored = restoreDock(sessionStorage.getItem(`${DOCK_STORAGE_PREFIX}${actorId}`));
            setPopups(localStorage.getItem(`${DOCK_STORAGE_PREFIX}popups:${actorId}`) !== 'false');
        } catch { /* Storage is optional for window geometry. */ }
        // Resolve restored IDs before mounting any content or showing a name.
        void Promise.all(stored.map(async chat => {
            try {
                const result = await inboxRequest({ workspace: 'resolve', conversationId: chat.id });
                if (identity.current !== actorId || generation.current !== epoch || result.conversation?.id !== chat.id) return;
                dispatch({ type: 'open', conversation: { ...result.conversation, dockWorkspace: { workspace: result.clubId ? 'club' : 'social', clubId: result.clubId, folder: result.folder } } });
                if (chat.minimized) dispatch({ type: 'minimize', id: chat.id });
            } catch { /* Revoked/deleted threads must not reappear. */ }
        })).then(() => { if (identity.current === actorId && generation.current === epoch) { loadedActor.current = actorId; setHydrated(actorId); } });
        // One first read per mount (2026-12-05). The mount used to read the
        // inbox at once AND again on SUBSCRIBED, two full reads per page load.
        // Reading on SUBSCRIBED alone still covers everything sent before the
        // subscription; the fallback reads if the channel never subscribes.
        let firstRead = setTimeout(() => { firstRead = null; requestRefresh(true); }, DOCK_FIRST_READ_FALLBACK_MS);
        let sawDisconnect = false;
        const subscribed = () => {
            if (firstRead) { clearTimeout(firstRead); firstRead = null; }
            const recentStart = lastRefreshStart.current.actor === actorId
                && lastRefreshStart.current.epoch === epoch
                && (Date.now() - lastRefreshStart.current.at) < DOCK_INITIAL_SUBSCRIBED_COALESCE_MS;
            if (!sawDisconnect && recentStart) {
                if (inFlightRefresh.current?.actor === actorId && inFlightRefresh.current.epoch === epoch) {
                    inFlightRefresh.current.catchUp = true;
                }
                return;
            }
            if (sawDisconnect) {
                sawDisconnect = false;
                markRefreshDirty(true);
            }
            requestRefresh(true);
        };

        const channel = supabase.channel(`messenger-dock:${actorId}:${Math.random().toString(36).slice(2, 8)}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'social_messages' }, payload => {
                const message = payload.new;
                if (identity.current !== actorId || generation.current !== epoch || message.sender_id === actorId || !dockId(message.id)) return;
                const isUpdate = payload.eventType === 'UPDATE';
                if (!isUpdate && seen.current.has(message.id)) return;
                if (!isUpdate) {
                    seen.current.add(message.id);
                    if (seen.current.size > 512) seen.current.delete(seen.current.values().next().value);
                }
                markRefreshDirty();
                announceMessengerActivity();
                // A hidden tab shows nothing: the catch-up read on return opens
                // what arrived meanwhile (refresh(true) resolves every newer
                // unread thread), so neither read is spent while hidden.
                if (documentIsHidden()) { gate.current.request(true); return; }
                if (!isUpdate) void resolve(message.conversation_id, true);
                requestRefresh();
            }).subscribe(status => {
                if (identity.current !== actorId || generation.current !== epoch) return;
                const disconnected = status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED';
                // SUBSCRIBED (first or after a reconnect) catches up; a failed
                // subscription only brings the first read forward.
                if (status === 'SUBSCRIBED' || (firstRead && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT'))) subscribed();
                if (disconnected) sawDisconnect = true;
            });
        const stop = listenBroadcast('smarter_poker_unread_sync', message => {
            if (message === 'refresh_unread') { markRefreshDirty(); requestRefresh(); }
        });
        let lastWakeRefreshAt = 0;
        // Returning to a hidden tab re-reads once (its socket may have slept).
        // A window focus while the tab stayed visible changed nothing realtime
        // did not already deliver, so it reads only what was deferred.
        const visible = event => {
            if (document.visibilityState === 'visible') {
                const now = Date.now();
                if (now - lastWakeRefreshAt < 1000) return;
                if (gate.current.wake(event?.type === 'visibilitychange') !== 'idle') lastWakeRefreshAt = now;
                for (const convGate of resolveGates.current.values()) convGate.wake(false);
            }
        };
        const online = () => requestRefresh(true);
        document.addEventListener('visibilitychange', visible);
        window.addEventListener('online', online);
        window.addEventListener('focus', visible);
        return () => {
            if (firstRead) clearTimeout(firstRead);
            supabase.removeChannel(channel); stop();
            document.removeEventListener('visibilitychange', visible);
            window.removeEventListener('online', online);
            window.removeEventListener('focus', visible);
        };
    }, [actorId, requestRefresh, resolve]);

    useEffect(() => {
        if (!actorId || loadedActor.current !== actorId) return;
        try { sessionStorage.setItem(`${DOCK_STORAGE_PREFIX}${actorId}`, JSON.stringify(chats.map(({ id, minimized }) => ({ id, minimized })))); }
        catch { /* Window persistence must not prevent sending in Messenger. */ }
    }, [actorId, chats, hydrated]);

    useEffect(() => {
        const footerHeight = () => Math.max(0, ...['--sp-footer-height', '--ca-bottom-chrome-h'].map(name =>
            Number.parseFloat(document.documentElement.style.getPropertyValue(name)) || 0));
        let measuredFooter = footerHeight();
        const measure = () => {
            const view = window.visualViewport;
            const keyboard = Math.max(0, window.innerHeight - (view?.height || window.innerHeight) - (view?.offsetTop || 0));
            const clearance = keyboard > 80 ? 8 : Math.max(76, measuredFooter + 8);
            setViewport({ width: document.documentElement.clientWidth, height: view?.height || window.innerHeight, clearance });
            setBottom(keyboard > 80 ? keyboard + 8 : clearance);
        };
        // Both maintained footers publish exact pixel height on the root. Only
        // that value changing triggers measurement; our own CSS writes do not.
        const footerObserver = new MutationObserver(() => {
            const next = footerHeight();
            if (next !== measuredFooter) { measuredFooter = next; measure(); }
        });
        footerObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
        measure();
        window.addEventListener('resize', measure);
        window.visualViewport?.addEventListener('resize', measure);
        window.visualViewport?.addEventListener('scroll', measure);
        return () => {
            footerObserver.disconnect();
            window.removeEventListener('resize', measure);
            window.visualViewport?.removeEventListener('resize', measure);
            window.visualViewport?.removeEventListener('scroll', measure);
        };
    }, []);
    useEffect(() => {
        const style = document.documentElement.style;
        const before = style.getPropertyValue('--sp-messenger-toast-clearance');
        const beforeRoom = style.getPropertyValue('--sp-messenger-toast-room');
        const active = actorId && dockHasSurface(chats, previews, inbox);
        const notice = dockPreviewLayout(window.innerHeight, bottom, !!(layout.expanded.length || inbox));
        const noticeTopClearance = notice.bottom + Math.min(notice.maxHeight, previews.length * 72 + 16) + 12;
        const notifications = previews.length ? { bottom: noticeTopClearance, maxHeight: Math.max(60, window.innerHeight - noticeTopClearance - 12) } : dockNotificationLayout(window.innerHeight, bottom, layout.height);
        style.setProperty('--sp-messenger-toast-clearance', `${active ? notifications.bottom : 0}px`);
        style.setProperty('--sp-messenger-toast-room', `${active ? notifications.maxHeight : window.innerHeight - 12}px`);
        return () => {
            if (before) style.setProperty('--sp-messenger-toast-clearance', before); else style.removeProperty('--sp-messenger-toast-clearance');
            if (beforeRoom) style.setProperty('--sp-messenger-toast-room', beforeRoom); else style.removeProperty('--sp-messenger-toast-room');
        };
    }, [actorId, chats.length, previews.length, inbox, layout.height, bottom, viewport.height]);
    const windowAction = (type, id) => {
        interactions.current.set(id, (interactions.current.get(id) || 0) + 1);
        if (layout.mobile) for (const chat of chatsRef.current) dispatch({ type: 'minimize', id: chat.id });
        dispatch({ type, id });
    };
    const unread = conversations.reduce((total, conversation) => total + (conversation.unreadCount || 0), 0);
    const togglePopups = () => {
        const next = !popups;
        setPopups(next);
        try { localStorage.setItem(`${DOCK_STORAGE_PREFIX}popups:${actorId}`, String(next)); } catch { setError('This Preference Could Not Be Saved On This Device'); }
    };
    const dismissPreview = id => {
        interactions.current.set(id, (interactions.current.get(id) || 0) + 1);
        previewAction({ type: 'dismiss', id });
    };
    const previewPlacement = dockPreviewLayout(typeof window === 'undefined' ? viewport.height : window.innerHeight, bottom, !!(layout.expanded.length || inbox));
    if (!actorId || !dockHasSurface(chats, previews, inbox)) return null;
    return <>
        {previews.length > 0 && <aside className="messenger-previews" aria-label="New Messages" aria-live="polite" style={previewPlacement}>
            {error && <p role="alert" className="dock-preview-error">{error}</p>}
            {previews.map(conversation => <article className="dock-preview" key={conversation.id}>
                <button type="button" className="dock-preview-open" title={`New Message From ${dockName(conversation)}`} aria-label={`Open Message From ${dockName(conversation)}`} onClick={() => resolve(conversation.id)}>
                    <MessageCircle size={26} />{conversation.unreadCount > 1 && <b className="dock-count">{conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}</b>}
                </button>
                <button type="button" className="dock-preview-close" aria-label={`Dismiss Message From ${dockName(conversation)}`} onClick={() => dismissPreview(conversation.id)}><X size={12} /></button>
            </article>)}
        </aside>}
        {(chats.length > 0 || inbox) &&
        <div className={`messenger-dock ${layout.mobile ? 'dock-mobile' : ''}`} aria-label="Messenger Chat Dock" onKeyDown={event => { if (event.key === 'Escape' && inbox) { event.stopPropagation(); setInbox(false); } }} style={{ width: layout.width, height: layout.height, bottom }}>
            {inbox ? <section key="dock-inbox" className="dock-inbox" aria-label="Chats">
                <header><strong>Chats</strong><button type="button" aria-label="Chat Settings" onClick={() => setSettings(value => !value)}><Settings size={20} /></button><button type="button" aria-label="Close Chat List" onClick={() => setInbox(false)}><X size={20} /></button></header>
                {settings && <button type="button" className="dock-setting" onClick={togglePopups} aria-pressed={popups}><span>Pop-Up New Messages</span>{popups && <Check size={18} />}</button>}
                <div className="dock-inbox-scroll">
                    {loading && !conversations.length && <p key="dock-inbox-loading" role="status"><span>Loading Messages...</span></p>}
                    {(error || inboxError) && <div key="dock-inbox-error" role="alert"><p>{error || inboxError}</p><button type="button" onClick={() => requestRefresh()}>Retry</button></div>}
                    {!loading && !error && !inboxError && !conversations.length && <p key="dock-inbox-empty"><span>No Conversations Yet</span></p>}
                    {[...conversations].sort((left, right) => {
                        const leftUnread = Number(left?.unreadCount || 0) > 0;
                        const rightUnread = Number(right?.unreadCount || 0) > 0;
                        if (leftUnread !== rightUnread) return leftUnread ? -1 : 1;
                        if (leftUnread && rightUnread) {
                            const leftUrgent = shouldElevateOfficialConversation(left);
                            const rightUrgent = shouldElevateOfficialConversation(right);
                            if (leftUrgent !== rightUrgent) return leftUrgent ? -1 : 1;
                        }
                        return 0;
                    }).map(conversation => {
                        const defaultDockPreview = messengerPreviewText(conversation.last_message_preview, 60);
                        const officialDockPreview = isOfficialBroadcastAccount(conversation)
                            ? officialConversationPreview(conversation.last_message_preview || '', defaultDockPreview)
                            : null;
                        return (
                        <div className="dock-conversation" key={conversation.id}>
                            <button type="button" className="dock-open-chat" aria-label={`Open Conversation With ${dockAccountLabel(conversation, actorId)}`} onClick={() => resolve(conversation.id)} />
                            <Portrait conversation={conversation} />
                            <span>
                                <strong data-user-content title={dockAccountLabel(conversation, actorId)}>
                                    <AccountLabel conversation={conversation} account={dockAccount(conversation, actorId)} />
                                </strong>
                                <small>
                                    {officialDockPreview?.badge && (
                                        <em className={`dock-preview-pill dock-preview-pill-${officialDockPreview.tone || 'info'}`}>
                                            {officialDockPreview.badge}
                                        </em>
                                    )}
                                    {(officialDockPreview ? messengerPreviewText(officialDockPreview.text, 60) : defaultDockPreview) || 'Open Conversation'}
                                </small>
                            </span>
                            {conversation.unreadCount > 0 && <b className="dock-count">{conversation.unreadCount}</b>}
                        </div>
                        );
                    })}
                </div>
                <button type="button" className="dock-open-full" onClick={() => openMessenger()}><span>Open Messenger</span>{' '}<ExternalLink size={16} /></button>
            </section> : layout.expanded.map(chat => <section className="dock-window" key={chat.id} aria-label={`Chat With ${dockName(chat.conversation)}`}>
                <MessengerChat key={`${actorId}:${chat.id}`} actorId={actorId} identity={identity} conversation={chat.conversation} services={services} continuityOwner={continuityOwner.current}
                    onMinimize={() => windowAction('minimize', chat.id)} onClose={() => windowAction('close', chat.id)} onRead={() => { dispatch({ type: 'read', id: chat.id }); markRefreshDirty(); requestRefresh(); }} />
            </section>)}
            <nav className="dock-rail" aria-label="Minimized Chats">
                {layout.bubbles.map(chat => <div className="dock-bubble-wrap" key={chat.id}>
                    <button type="button" className="dock-bubble" aria-label={`Restore Chat With ${dockName(chat.conversation)}`} title={dockName(chat.conversation)} onClick={() => resolve(chat.id)}><Portrait conversation={chat.conversation} />{(chat.unread || chat.conversation?.unreadCount > 0) && <i className="dock-unread-dot" />}</button>
                    <button type="button" className="dock-bubble-close" aria-label={`Close Chat With ${dockName(chat.conversation)}`} onClick={() => windowAction('close', chat.id)}><X size={12} /></button>
                </div>)}
                <button type="button" className="dock-launcher" aria-label={`Messages${unread ? `, ${unread} Unread` : ''}`} aria-expanded={inbox} onClick={() => { setInbox(value => !value); if (!inbox) requestRefresh(); }}><MessageCircle size={26} />{unread > 0 && <b className="dock-count">{unread > 99 ? '99+' : unread}</b>}</button>
            </nav>
        </div>}

    </>;
}
