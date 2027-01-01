import VipOfferCard, { isVipOfferMessage } from '../VipOfferCard';
import MessengerChips from './MessengerChips';
import { ArenaRewardMessage, useArenaRewards } from '../ArenaRewardMessage';
import { arenaCard } from '../../../lib/messenger/arenaRewards.mjs';
import { PokerAlias, SupportBadge } from './PokerAlias';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, X, Maximize2, Send, ImagePlus, Reply, Smile, ThumbsUp, Phone, VideoCamera } from './DockIcons';
import { requestCall } from '../../calls/CallProvider';
import { messengerPreviewText } from '../../../lib/messengerPreview.mjs';
import {
    SMARTER_POKER_SUPPORT_ID,
    dockFailureText,
    dockName,
    dockAccount,
    dockAccountLabel,
    isOfficialBroadcastAccount,
    isOfficialMessengerAccount,
} from './dockState.mjs';
import { safeCopyToClipboard } from '../../../lib/clipboard';
import {
    confirmedAlertHides, receivedCriticalAlert,
    classifyOfficialThreadMessage,
    formatBatchOfficialHandoff,
    formatBugReportHandoff,
    groupOfficialAlertStorms,
    officialBugReportControls,
    parseOfficialBugReport,
    publishReliabilityIncidentTriage,
    readReliabilityIncidentOnce,
    reliabilityHandoffText,
    reliabilityIncidentBadge,
    reliabilityIncidentControls,
    reliabilityMessageParts,
    subscribeReliabilityIncidentUpdates,
} from '../../../lib/messenger/reliabilityIncident.mjs';
import { visibleMessageBoundary, isMessageId, CONTINUITY_PREFIX } from './messengerContinuity.mjs';
import { createMessengerSendOperation, forgetMessengerSendOperation, restoreMessengerSendOperations, performMessengerSend, takeClearedDraftRevision,
    mergeMessengerPendingMessages, reconcileMessengerMessage, messengerOperationMessage, acknowledgeMessengerSend } from './messengerSendOperation.mjs';
import { persistReadWithRetry, readFailureMessage } from '../../../lib/messengerReadRetry.mjs';
import { encodeMessageMedia, extractMediaDimensions, extractReplyPrefix, formatReplyQuote, isVisualMediaKind, mediaThumbnailUrl, parseMessageMedia, resolveUploadMedia, videoPreviewUrl } from '../../../lib/messenger/messageMedia.mjs';
import { prepareMessengerUploadFile, uploadFileWithProgress } from '../../../lib/messenger/mediaUpload';
import { getAccessToken } from '../../../lib/authUtils';
import MediaViewer, { ATTACHMENT_ATTRIBUTE } from '../MediaViewer';
import { useMessageAttachmentSrc } from '../../../lib/messenger/useMessageAttachmentSrc';
import DockInvoiceCard, { isDockPayableInvoice } from './DockInvoiceCard';

const MESSAGE_ROUTES = { 'get-messages': '/api/messenger/get-messages', 'mark-read': '/api/messenger/mark-read' };
const safeMedia = content => parseMessageMedia(content);
// A dock attachment is drawn from its signed source (2026-12-11, security lane
// X3); the stored address is never put in an element as it is.
function DockMedia({ media, dimensions = null, replyQuote }) {
    const { src, status } = useMessageAttachmentSrc(media?.url);
    if (!media) return null;
    if (status === 'pending') return <div className="dock-media-stage" aria-busy="true" data-attachment-state="pending" style={dimensions?.aspectRatio ? { aspectRatio: dimensions.aspectRatio } : { minHeight: 120 }} />;
    if (!src) return <div className="dock-media-fallback" role="img" aria-label="Attachment Unavailable" data-attachment-state="unavailable">Attachment Unavailable</div>;
    return <DockMediaView media={{ ...media, url: src }} dimensions={dimensions} replyQuote={replyQuote} />;
}
function DockAudio({ url }) {
    const { src } = useMessageAttachmentSrc(url);
    return src ? <audio src={src} controls /> : <span data-attachment-state="unavailable">Voice Message</span>;
}
function DockBugScreenshot({ url }) {
    const { src, status } = useMessageAttachmentSrc(url);
    const [viewing, setViewing] = useState(false);
    if (!url) return null;
    if (status === 'pending') return <div className="dock-official-screenshot-pending">Loading Screenshot...</div>;
    if (!src) return null;
    return (
        <div className="dock-official-screenshot">
            <button type="button" onClick={(e) => { e.stopPropagation(); setViewing(true); }}>
                <img src={src} alt="Bug Report Screenshot" loading="lazy" />
            </button>
            {viewing && <MediaViewer url={src} label="Bug Report Screenshot" onClose={() => setViewing(false)} />}
        </div>
    );
}
function DockOfficialCard({
    message,
    actorId,
    conversationId,
    supabaseClient,
    onOpenPath,
    occurrenceCount = 1,
    earlierOccurrences = null,
    statusOverride = null,
    onTriageIncident = null,
    onResolveBug = null,
    onIncidentStatusLoaded = null,
}) {
    const incident = reliabilityIncidentControls(message);
    const bug = !incident ? officialBugReportControls(message) : null;
    const parsedBug = bug ? parseOfficialBugReport(message) : null;
    const content = message.content || message.text || '';
    const parts = reliabilityMessageParts(content);
    const [incidentResult, setIncidentResult] = useState(null);
    const [copiedKey, setCopiedKey] = useState('');
    const [expanded, setExpanded] = useState(false);
    const [showEarlier, setShowEarlier] = useState(false);
    const [canShare, setCanShare] = useState(false);
    const [actionBusy, setActionBusy] = useState('');
    const copyTimer = useRef(null);
    const onLoadedRef = useRef(onIncidentStatusLoaded);
    onLoadedRef.current = onIncidentStatusLoaded;

    useEffect(() => {
        setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
        return () => clearTimeout(copyTimer.current);
    }, []);

    useEffect(() => {
        let alive = true;
        setIncidentResult(null);
        if (incident?.incidentId && supabaseClient) {
            readReliabilityIncidentOnce(supabaseClient, incident.incidentId).then(res => {
                if (!alive) return;
                setIncidentResult(res);
                const computed = reliabilityIncidentBadge(res, message.media_metadata);
                if (computed) onLoadedRef.current?.(message.id, computed.state, res);
            });
        }
        const unsub = incident?.incidentId
            ? subscribeReliabilityIncidentUpdates(update => {
                if (!alive || update.incidentId !== incident.incidentId) return;
                onLoadedRef.current?.(message.id, update.triageState, null);
                if (supabaseClient) {
                    readReliabilityIncidentOnce(supabaseClient, incident.incidentId).then(res => {
                        if (alive) setIncidentResult(res);
                    });
                }
            })
            : () => {};
        return () => {
            alive = false;
            unsub();
        };
    }, [incident?.incidentId, message.id, message.media_metadata, supabaseClient]);

    if (!incident && !bug) return null;

    const computedIncidentBadge = incident ? reliabilityIncidentBadge(incidentResult, message.media_metadata) : null;
    const isResolvedBug = Boolean(statusOverride === 'resolved' || parsedBug?.resolved);
    const badge = incident
        ? (statusOverride
            ? { state: statusOverride, label: statusOverride === 'resolved' ? 'Resolved' : statusOverride === 'claimed' ? 'Claimed' : 'Open' }
            : computedIncidentBadge)
        : { state: isResolvedBug ? 'resolved' : 'open', label: isResolvedBug ? 'Resolved' : 'Open' };
    const bodyText = parsedBug ? (parsedBug.description || parts.body) : parts.body;
    const lines = bodyText ? bodyText.split('\n') : [];
    const autoCollapsed = Boolean(incident && badge?.state === 'resolved' && !expanded);
    const clamped = !autoCollapsed && !expanded && lines.length > 16;
    const shownBody = clamped ? lines.slice(0, 16).join('\n') : bodyText;
    const earlierList = Array.isArray(earlierOccurrences) ? earlierOccurrences : [];

    const triggerCopy = async (key, textValue) => {
        const ok = await safeCopyToClipboard(textValue);
        if (ok) {
            setCopiedKey(key);
            clearTimeout(copyTimer.current);
            copyTimer.current = setTimeout(() => setCopiedKey(''), 3000);
        }
    };

    const handoffPayload = () => (incident
        ? reliabilityHandoffText(incidentResult, content)
        : formatBugReportHandoff(message));

    const openHref = incident?.href || bug?.queueHref || null;

    return (
        <div className="dock-official-card" data-testid={incident ? 'dock-incident-card' : 'dock-bug-card'}>
            <div className="dock-official-card-head">
                <strong>{parsedBug?.subject && parsedBug.subject !== 'No Subject' ? parsedBug.subject : parts.label}</strong>
                <span className="dock-official-pills">
                    {occurrenceCount > 1 && <span className="dock-official-count">{`x${occurrenceCount}`}</span>}
                    {badge && (
                        <span className={`dock-official-pill dock-official-pill-${badge.state}`}>
                            {badge.label}
                        </span>
                    )}
                </span>
            </div>
            {parsedBug && (parsedBug.reference || parsedBug.priority || parsedBug.page) && (
                <div className="dock-official-meta">
                    {parsedBug.priority && <span>{parsedBug.priority.toUpperCase()}</span>}
                    {parsedBug.reference && <span>{parsedBug.reference}</span>}
                    {parsedBug.page && <span>{parsedBug.page}</span>}
                </div>
            )}
            <div className="dock-official-actions">
                {openHref && (
                    <a
                        href={openHref}
                        className="dock-official-btn"
                        onClick={e => {
                            if (incident?.incidentId && conversationId && typeof window !== 'undefined') {
                                try {
                                    window.sessionStorage.setItem('sp:last-incident-origin', JSON.stringify({
                                        incidentId: incident.incidentId,
                                        conversationId,
                                        messageId: message.id,
                                        at: Date.now(),
                                    }));
                                } catch { /* ignore */ }
                            }
                            if (typeof onOpenPath === 'function') {
                                e.preventDefault();
                                onOpenPath(openHref);
                            }
                        }}
                    >
                        {incident ? 'Open Incident' : 'Open Queue'}
                    </a>
                )}
                <button
                    type="button"
                    className="dock-official-btn"
                    onClick={() => void triggerCopy('handoff', handoffPayload())}
                >
                    {copiedKey === 'handoff'
                        ? 'Handoff Copied'
                        : (incident ? 'Copy Agent Handoff' : 'Copy AI Handoff')}
                </button>
                {bug && (
                    <button
                        type="button"
                        className="dock-official-btn"
                        onClick={() => void triggerCopy('raw', content)}
                    >
                        {copiedKey === 'raw' ? 'Report Copied' : 'Copy Report'}
                    </button>
                )}
                {canShare && (
                    <button
                        type="button"
                        className="dock-official-btn"
                        onClick={() => {
                            const payload = handoffPayload();
                            if (payload) void navigator.share({ title: 'Smarter.Poker Alert', text: payload }).catch(() => {});
                        }}
                    >
                        Share
                    </button>
                )}
                {incident?.incidentId && typeof onTriageIncident === 'function' && badge?.state !== 'claimed' && badge?.state !== 'resolved' && (
                    <button
                        type="button"
                        className="dock-official-btn"
                        disabled={Boolean(actionBusy)}
                        onClick={async () => {
                            setActionBusy('claim');
                            try { await onTriageIncident({ messageId: message.id, incidentId: incident.incidentId, triageState: 'claimed' }); }
                            finally { setActionBusy(''); }
                        }}
                    >
                        {actionBusy === 'claim' ? 'Claiming...' : 'Claim'}
                    </button>
                )}
                {incident?.incidentId && typeof onTriageIncident === 'function' && badge?.state !== 'resolved' && (
                    <button
                        type="button"
                        className="dock-official-btn dock-official-btn-resolve"
                        disabled={Boolean(actionBusy)}
                        onClick={async () => {
                            setActionBusy('resolve');
                            try { await onTriageIncident({ messageId: message.id, incidentId: incident.incidentId, triageState: 'resolved' }); }
                            finally { setActionBusy(''); }
                        }}
                    >
                        {actionBusy === 'resolve' ? 'Resolving...' : 'Resolve'}
                    </button>
                )}
                {parsedBug?.reporterUserId && parsedBug.reporterUserId !== actorId && (
                    <a
                        href={`/hub/messenger?compose=true&uid=${encodeURIComponent(parsedBug.reporterUserId)}`}
                        className="dock-official-btn"
                        onClick={e => {
                            const dmHref = `/hub/messenger?compose=true&uid=${encodeURIComponent(parsedBug.reporterUserId)}`;
                            if (typeof onOpenPath === 'function') {
                                e.preventDefault();
                                onOpenPath(dmHref);
                            }
                        }}
                    >
                        Message Reporter
                    </a>
                )}
                {parsedBug?.sourceTable && parsedBug?.sourceId && typeof onResolveBug === 'function' && !isResolvedBug && (
                    <>
                        <button
                            type="button"
                            className="dock-official-btn dock-official-btn-resolve"
                            disabled={Boolean(actionBusy)}
                            onClick={async () => {
                                setActionBusy('resolve');
                                try {
                                    await onResolveBug({
                                        messageId: message.id,
                                        sourceTable: parsedBug.sourceTable,
                                        sourceId: parsedBug.sourceId,
                                        notifyReporter: false,
                                    });
                                } finally {
                                    setActionBusy('');
                                }
                            }}
                        >
                            {actionBusy === 'resolve' ? 'Resolving...' : 'Resolve Ticket'}
                        </button>
                        {parsedBug.reporterUserId && parsedBug.reporterUserId !== actorId && (
                            <button
                                type="button"
                                className="dock-official-btn dock-official-btn-resolve"
                                disabled={Boolean(actionBusy)}
                                onClick={async () => {
                                    setActionBusy('notify');
                                    try {
                                        await onResolveBug({
                                            messageId: message.id,
                                            sourceTable: parsedBug.sourceTable,
                                            sourceId: parsedBug.sourceId,
                                            notifyReporter: true,
                                        });
                                    } finally {
                                        setActionBusy('');
                                    }
                                }}
                            >
                                {actionBusy === 'notify' ? 'Resolving...' : 'Resolve & Notify'}
                            </button>
                        )}
                    </>
                )}
            </div>
            {autoCollapsed ? (
                <button type="button" className="dock-official-toggle" onClick={() => setExpanded(true)}>
                    Resolved Incident · Show Full Details
                </button>
            ) : (
                <>
                    {shownBody && <div className="dock-official-body">{shownBody}</div>}
                    {(lines.length > 16 || (incident && badge?.state === 'resolved')) && (
                        <button type="button" className="dock-official-toggle" onClick={() => setExpanded(v => !v)}>
                            {expanded ? 'Collapse Report' : `Show Full Report (${lines.length} Lines)`}
                        </button>
                    )}
                </>
            )}
            {parsedBug?.screenshotUrl && <DockBugScreenshot url={parsedBug.screenshotUrl} />}
            {earlierList.length > 0 && (
                <div className="dock-official-storm">
                    <button type="button" className="dock-official-toggle" onClick={() => setShowEarlier(v => !v)}>
                        {showEarlier
                            ? `Hide ${earlierList.length} Earlier`
                            : (incident
                                ? `${earlierList.length} Earlier ${earlierList.length === 1 ? 'Update' : 'Updates'}`
                                : `${earlierList.length} Earlier ${earlierList.length === 1 ? 'Report' : 'Reports'} On This Page`)}
                    </button>
                    {showEarlier && (
                        <div className="dock-official-storm-list">
                            {earlierList.map(oldMsg => (
                                <div key={oldMsg.id} className="dock-official-storm-item">
                                    <small>{new Date(oldMsg.created_at).toLocaleString()}</small>
                                    <div>{(oldMsg.content || '').slice(0, 260)}</div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
function DockMediaView({ media, dimensions = null, replyQuote }) {
    const [failed, setFailed] = useState(false);
    const [fitted, setFitted] = useState(true);
    const [viewing, setViewing] = useState(false);
    useEffect(() => { setFailed(false); setFitted(true); setViewing(false); }, [media?.url]);
    if (!media) return null;
    const replyEl = replyQuote ? <div className="dock-reply-quote">{replyQuote}</div> : null;
    const forwardedEl = media.forwarded ? <div className="dock-media-forwarded">Forwarded</div> : null;
    const captionEl = media.caption ? <div className="dock-media-caption">{media.caption}</div> : null;
    const hasChrome = Boolean(replyQuote || media.forwarded || media.caption);
    if (failed) {
        return <>
            {replyEl}
            {forwardedEl}
            <a className="dock-media-fallback" href={media.url} target="_blank" rel="noopener noreferrer">
                <span aria-hidden="true">📎</span>
                <span>{`${media.kind === 'video' ? 'Video' : 'Photo'} · Tap To Open`}</span>
            </a>
            {captionEl}
        </>;
    }
    if (media.kind === 'video') {
        return <>
            {replyEl}
            {forwardedEl}
            <div className="dock-media-stage dock-media-stage-video">
                <video
                    src={videoPreviewUrl(media.url) || media.url}
                    width={dimensions?.width}
                    height={dimensions?.height}
                    style={dimensions?.aspectRatio ? { aspectRatio: dimensions.aspectRatio } : undefined}
                    controls
                    playsInline
                    preload="metadata"
                    onError={() => setFailed(true)}
                />
            </div>
            {captionEl}
        </>;
    }
    const label = media.kind === 'gif' ? 'GIF' : 'Photo Attachment';
    const src = fitted ? (mediaThumbnailUrl(media.url, { kind: media.kind }) || media.url) : media.url;
    return <>
        {replyEl}
        {forwardedEl}
        <div className={`dock-media-stage ${hasChrome ? 'dock-media-stage-framed' : ''}`}>
            <img
                src={src}
                alt={label}
                width={dimensions?.width}
                height={dimensions?.height}
                style={dimensions?.aspectRatio ? { aspectRatio: dimensions.aspectRatio } : undefined}
                loading="lazy"
                decoding="async"
                {...{ [ATTACHMENT_ATTRIBUTE]: media.url }}
                onError={() => { if (src !== media.url) setFitted(false); else setFailed(true); }}
                onClick={event => { event.stopPropagation(); setViewing(true); }}
            />
        </div>
        {captionEl}
        {viewing && <MediaViewer url={media.url} label={label} onClose={() => setViewing(false)} />}
    </>;
}
export default function MessengerChat({ actorId, identity, conversation, services, continuityOwner, onMinimize, onClose, onRead }) {
    const id = conversation.id;
    const [messages, setMessages] = useState([]);
    const arenaRewards = useArenaRewards(services.supabase, actorId, messages);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [unavailable, setUnavailable] = useState(false);
    const [typing, setTyping] = useState(false);
    const [engaged, setEngaged] = useState(false);
    const [older, setOlder] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(null);
    const [pendingMedia, setPendingMedia] = useState(null);
    const [dragOver, setDragOver] = useState(false);
    const [newAvailable, setNewAvailable] = useState(false);
    const [emojis, setEmojis] = useState(false);
    const [officialFilter, setOfficialFilter] = useState('all');
    const [officialStatusById, setOfficialStatusById] = useState({});
    const [clearingResolved, setClearingResolved] = useState(false);
    const [batchCopied, setBatchCopied] = useState(false);
    const [recordClub, setRecordClub] = useState(null);
    const incidentResultsRef = useRef({});
    const syncedTicketKeysRef = useRef(new Set());
    const batchCopyTimerRef = useRef(null);
    const uploadAbort = useRef(null);
    const pendingPreviewUrl = useRef(null);
    const mounted = useRef(true);
    const sequence = useRef(0);
    const scroll = useRef(null);
    const composer = useRef(null);
    const file = useRef(null);
    const nearBottom = useRef(true);
    const channel = useRef(null);
    const typingTimer = useRef(null);
    const typingSent = useRef(0);
    const readThrough = useRef(null);
    const reading = useRef(false);
    const hasLoaded = useRef(false);
    const ops = useRef(new Map());
    const request = async (path, body) => {
        const response = await services.request(MESSAGE_ROUTES[path], { method: 'POST', body: JSON.stringify(body), actorId, currentActor: () => identity.current });
        const data = await response.json();
        if (!response.ok || data.success !== true) throw Object.assign(new Error(data.error || 'Messages Are Unavailable'), { status: response.status });
        return data;
    };
    const current = () => mounted.current && identity.current === actorId;
    const continuity = useMemo(() => {
        let storage = null;
        try { storage = window.localStorage; } catch { /* Controller reports the failure. */ }
        // The owner announces this controller's saves and ignores its own
        // announcements, delays and flushes its saves, and quietly resends an
        // automatic save the server refused (dockContinuityOwner.mjs).
        return continuityOwner.get(actorId, conversation.dockWorkspace || { workspace: 'social' }, { storage,
            broadcast: services.broadcastSync, listen: services.listenBroadcast,
            request: async body => {
                // A save must survive the tab closing (pagehide, tab hidden), as on the full page.
                const response = await services.request('/api/messenger/continuity', { method: 'POST', body: JSON.stringify(body), actorId, currentActor: () => identity.current, ...(body?.action === 'write' ? { keepalive: true } : {}) });
                let data = null;
                try { data = await response.json(); } catch { data = { success: false, error: 'Change Could Not Be Saved' }; }
                return { ok: response.ok, status: response.status, body: data };
            },
        });
    }, [actorId, id, services, continuityOwner]);
    const inFlightLoad = useRef(null);
    const loadMutationSeq = useRef(0);
    const draft = continuity.state(id).draft;
    const editDraft = text => {
        // Saved to the account after a pause in typing (dockContinuityOwner.mjs).
        continuityOwner.edit(continuity, id, 'draft', { text, replyToId: continuity.state(id).draft.replyToId });
    };
    const load = useCallback(async (before = null, anchor = null) => {
        const isLatestRead = before === null && anchor === null;
        if (isLatestRead && inFlightLoad.current && inFlightLoad.current.actorId === actorId && inFlightLoad.current.id === id
            && !inFlightLoad.current.dirty && inFlightLoad.current.mutationSeq === loadMutationSeq.current) {
            return inFlightLoad.current.promise;
        }
        const active = isLatestRead ? {
            actorId,
            id,
            mutationSeq: loadMutationSeq.current,
            dirty: false,
            promise: null,
        } : null;
        const requestSequence = ++sequence.current;
        const previousHeight = scroll.current?.scrollHeight || 0;
        const position = continuity.state(id).position;
        const boundary = visibleMessageBoundary(scroll.current);
        const anchorId = anchor || (!hasLoaded.current && isMessageId(position.messageId) ? position.messageId : null);
        const offset = boundary?.first === anchorId ? boundary.offset : position.messageId === anchorId ? position.offset : 0;
        const run = (async () => {
            try {
                const data = await request('get-messages', { conversationId: id, limit: 50,
                    ...(before ? { before: before.created_at, beforeId: before.id } : anchorId ? { anchorMessageId: anchorId } : {}) });
                if (!current() || sequence.current !== requestSequence || !Array.isArray(data.messages)) return;
                setMessages(previous => {
                    let next = before ? previous : [];
                    for (const message of data.messages) next = reconcileMessengerMessage(next, message);
                    for (const operation of ops.current.values()) {
                        const receipt = data.messages.find(message => message.request_id === operation.requestId && message.sender_id === actorId);
                        if (receipt) acknowledgeMessengerSend(operation, receipt, window.localStorage);
                    }
                    next = mergeMessengerPendingMessages(next, [...ops.current.values()], actorId, id);
                    return next.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
                });
                hasLoaded.current = true;
                setOlder(data.hasOlder === true || data.messages.length === 50);
                setUnavailable(false);
                setError('');
                requestAnimationFrame(() => {
                    if (!current() || !scroll.current) return;
                    if (anchorId) {
                        const row = scroll.current.querySelector(`[data-message-id="${anchorId}"]`);
                        if (row) scroll.current.scrollTop += row.getBoundingClientRect().top - scroll.current.getBoundingClientRect().top - offset;
                    }
                    else if (before) scroll.current.scrollTop += scroll.current.scrollHeight - previousHeight;
                    else if (nearBottom.current) {
                        const rows = [...scroll.current.querySelectorAll('[data-message-id]')];
                        const lastRow = rows.at(-1);
                        if (lastRow && lastRow.getBoundingClientRect().height > scroll.current.clientHeight * 0.75) {
                            scroll.current.scrollTop += lastRow.getBoundingClientRect().top - scroll.current.getBoundingClientRect().top - 8;
                            nearBottom.current = false;
                        } else {
                            scroll.current.scrollTop = scroll.current.scrollHeight;
                        }
                    }
                });
            } catch (failure) {
                if (current() && sequence.current === requestSequence) {
                    if ([401,403,404].includes(failure.status)) setMessages([]);
                    if ([403,404].includes(failure.status)) setUnavailable(true);
                    setError(dockFailureText(failure));
                }
            }
            finally {
                if (active && inFlightLoad.current === active) inFlightLoad.current = null;
                if (current() && sequence.current === requestSequence) setLoading(false);
            }
        })();
        if (active) {
            active.promise = run;
            inFlightLoad.current = active;
        }
        await run;
        if (active && (active.dirty || loadMutationSeq.current !== active.mutationSeq) && current()) {
            void load(null, !nearBottom.current ? visibleMessageBoundary(scroll.current)?.first : null);
        }
    }, [actorId, id, services]);

    useEffect(() => {
        mounted.current = true;
        inFlightLoad.current = null;
        const mountedAt = Date.now();
        let everSubscribed = false;
        let sawDisconnect = false;
        try {
            const pending = restoreMessengerSendOperations(window.localStorage, actorId).filter(operation => operation.conversationId === id);
            ops.current = new Map(pending.map(operation => [operation.requestId, operation]));
        } catch { /* A new send will explicitly report missing durable storage. */ }
        void continuity.read(id).then(() => { if (current()) void load(); });
        let refreshTimer = null;
        const refresh = payload => {
            if (!current()) return;
            if (payload?.eventType === 'UPDATE' && isMessageId(payload.new?.id)) {
                setMessages(previous => previous.some(m => m.id === payload.new.id)
                    ? reconcileMessengerMessage(previous, payload.new)
                    : previous);
            } else if (payload?.eventType === 'DELETE' && isMessageId(payload.old?.id)) {
                setMessages(previous => previous.filter(m => m.id !== payload.old.id));
            }
            ++loadMutationSeq.current;
            if (inFlightLoad.current) inFlightLoad.current.dirty = true;
            clearTimeout(refreshTimer);
            if (payload?.eventType === 'INSERT' && !nearBottom.current) { setNewAvailable(true); return; }
            // A chat nobody can see is not re-read for every message: two busy
            // hidden docks alone could pass the route's cap. returned() below
            // re-reads it the moment the tab is shown (MSGR-HIDDEN-DOCK-WAITS-1).
            if (document.visibilityState === 'hidden') return;
            const anchor = !nearBottom.current ? visibleMessageBoundary(scroll.current)?.first : null;
            refreshTimer = setTimeout(() => void load(null, anchor), 50);
        };
        const realtime = services.supabase.channel(`dock-conversation:${actorId}:${id}:${Math.random().toString(36).slice(2, 8)}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'social_messages', filter: `conversation_id=eq.${id}` }, refresh)
            .subscribe(status => {
                if (!current()) return;
                if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                    sawDisconnect = true;
                    return;
                }
                if (status === 'SUBSCRIBED') {
                    const shouldReload = sawDisconnect || (everSubscribed && Date.now() - mountedAt >= 2500);
                    everSubscribed = true;
                    sawDisconnect = false;
                    if (shouldReload) {
                        ++loadMutationSeq.current;
                        if (inFlightLoad.current) inFlightLoad.current.dirty = true;
                        void load(null, !nearBottom.current ? visibleMessageBoundary(scroll.current)?.first : null);
                    }
                }
            });
        const existingTyping = typeof services.supabase.getChannels === 'function'
            ? services.supabase.getChannels().find(ch => ch.topic === `realtime:typing:${id}` || ch.topic === `typing:${id}`)
            : null;
        const ownsTyping = !existingTyping;
        const live = (existingTyping || services.supabase.channel(`typing:${id}`))
            .on('broadcast', { event: 'typing' }, event => {
                if (!current() || event.payload?.userId === actorId) return;
                setTyping(true); clearTimeout(typingTimer.current);
                typingTimer.current = setTimeout(() => { if (current()) setTyping(false); }, 3000);
            }).on('broadcast', { event: 'read_receipt' }, event => {
                const payload = event.payload;
                if (!current() || payload?.readerId === actorId || payload?.conversationId !== id || !Number.isFinite(Date.parse(payload.readThrough))) return;
                setMessages(previous => previous.map(message => message.sender_id === actorId && Date.parse(message.created_at) <= Date.parse(payload.readThrough)
                    ? { ...message, is_read: true, status: 'read' } : message));
            });
        if (ownsTyping) live.subscribe();
        channel.current = live;
        // Hiding the tab is leaving: phones often never fire pagehide.
        const leaving = () => continuityOwner.flush(continuity, id);
        const returned = () => {
            if (document.visibilityState === 'hidden') { leaving(); return; }
            if (document.visibilityState === 'visible') { void load(null, !nearBottom.current ? visibleMessageBoundary(scroll.current)?.first : null); void continuity.read(id); }
        };
        const stored = event => { if (event.key === `${CONTINUITY_PREFIX}${actorId}:${id}`) continuity.acceptLocal(id); };
        const stop = continuityOwner.subscribe(continuity, id);
        document.addEventListener('visibilitychange', returned);
        window.addEventListener('online', returned);
        window.addEventListener('storage', stored);
        window.addEventListener('pagehide', leaving);
        return () => {
            // Closing or minimising the chat saves what is still waiting: the
            // draft's last words and the reading position.
            leaving();
            mounted.current = false; ++sequence.current;
            if (uploadAbort.current) { try { uploadAbort.current.abort(); } catch { /* unmounting */ } }
            if (pendingPreviewUrl.current) { URL.revokeObjectURL(pendingPreviewUrl.current); pendingPreviewUrl.current = null; }
            clearTimeout(refreshTimer); clearTimeout(typingTimer.current); stop();
            services.supabase.removeChannel(realtime); if (ownsTyping) services.supabase.removeChannel(live);
            channel.current = null;
            document.removeEventListener('visibilitychange', returned); window.removeEventListener('online', returned); window.removeEventListener('storage', stored); window.removeEventListener('pagehide', leaving);
        };
    }, [actorId, id, services, continuity, continuityOwner, load]);

    const markVisible = useCallback(async () => {
        if (!engaged || !current() || reading.current || document.visibilityState !== 'visible') return;
        const boundary = visibleMessageBoundary(scroll.current);
        if (!boundary || boundary.last === readThrough.current) return;
        reading.current = true;
        let confirmed = false;
        try {
            // Transient failures retry quietly (the receipt is idempotent);
            // a refusal or a failure that outlasts every retry is shown.
            const saved = await persistReadWithRetry(() => request('mark-read', { conversationId: id, throughMessageId: boundary.last, includeIssuerThreads: true }),
                { stillWanted: () => current() && document.visibilityState === 'visible' });
            if (!saved.ok) {
                // Nothing advanced: readThrough, badges and the receipt stay as
                // they were, so the next displayed message retries the read.
                if (!saved.abandoned && current()) setError(readFailureMessage(saved.error));
                return;
            }
            const result = saved.value;
            if (identity.current !== actorId) return;
            // The acknowledged read still refreshes badges if this panel was
            // minimized while the request was in flight. No unmounted UI write.
            services.broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('sp:messenger-read-updated', { detail: { conversationId: id, throughMessageId: boundary.last } }));
            }
            if (!mounted.current) return;
            readThrough.current = boundary.last; confirmed = true;
            const prefs = await services.getPreferences(actorId);
            if (current() && prefs.readReceipts !== false) void channel.current?.send({ type: 'broadcast', event: 'read_receipt', payload: { readerId: actorId, conversationId: id, readThrough: result.readThrough } });
            if (current()) onRead();
        } catch (failure) { if (current()) setError(dockFailureText(failure)); }
        finally {
            reading.current = false;
            const latest = visibleMessageBoundary(scroll.current);
            if (confirmed && current() && latest && latest.last !== readThrough.current) void markVisible();
        }
    }, [engaged, actorId, id, services]);
    useEffect(() => { const frame = requestAnimationFrame(() => void markVisible()); return () => cancelAnimationFrame(frame); }, [messages, engaged, markVisible]);

    const attempt = async (operation, capturedDraft) => {
        // The send clears the draft it was written from; the server answers
        // with the draft's new revision and no separate save follows.
        const ticket = capturedDraft && !operation.inFlight && !operation.receipt ? continuityOwner.beginSend(continuity, id, capturedDraft) : null;
        try {
            await performMessengerSend(operation, { storage: window.localStorage, currentActor: () => identity.current, draftRevision: ticket?.revision,
                send: body => services.request('/api/messenger/send-message', { method: 'POST', body, actorId, currentActor: () => identity.current }),
                changed: changed => {
                    if (!current()) return;
                    if (changed.refusal === 404 && !changed.receipt) setUnavailable(true);
                    setMessages(previous => reconcileMessengerMessage(previous, changed.receipt || messengerOperationMessage(changed)));
                },
            });
            continuityOwner.endSend(continuity, id, ticket, capturedDraft, { sent: Boolean(operation.receipt), clearedRevision: ticket ? takeClearedDraftRevision(operation) : null });
            if (current() && operation.receipt) { nearBottom.current = true; void load(); }
        } catch (failure) {
            continuityOwner.endSend(continuity, id, ticket, capturedDraft, { sent: false });
            if (current()) setError(dockFailureText(failure));
        }
    };
    // A refused message has no Retry, so without this it would sit in the chat
    // and block the same words for good, even after the reason was put right.
    const removeRefused = requestId => {
        const operation = ops.current.get(requestId);
        if (!operation?.refusal || operation.receipt || operation.inFlight) return;
        try { forgetMessengerSendOperation(window.localStorage, operation); }
        catch { setError('This Message Could Not Be Removed. Try Again.'); return; }
        ops.current.delete(requestId);
        setError('');
        setMessages(previous => previous.filter(message => message.id !== `temp-${requestId}`));
    };
    const send = (content = draft.text, consume = true, metadata = null) => {
        if (!current() || !content.trim() || content.length > 2000) return;
        const captured = continuity.state(id).draft;
        const quoted = consume && captured.replyToId ? messages.find(message => message.id === captured.replyToId) : null;
        const wireContent = quoted ? `[REPLY:${formatReplyQuote(quoted.content || '', 80)}] ${content}` : content;
        if (wireContent.length > 2000) { setError('Reply Is Too Long. Shorten The Message'); return; }
        // Repeated Enter/clicks while a send is ambiguous retain its request ID.
        const pending = [...ops.current.values()].find(operation => !operation.receipt && JSON.parse(operation.body).content === wireContent);
        if (pending?.refusal) { setError(messengerOperationMessage(pending).sendProblem); return; }
        if (pending) { void attempt(pending, consume ? captured : null); return; }
        const operation = createMessengerSendOperation({ actorId, conversationId: id, content: wireContent, metadata });
        ops.current.set(operation.requestId, operation);
        void attempt(operation, consume ? captured : null);
    };
    const clearPendingMedia = () => {
        if (pendingPreviewUrl.current) { URL.revokeObjectURL(pendingPreviewUrl.current); pendingPreviewUrl.current = null; }
        setPendingMedia(null);
    };
    const stageMedia = media => {
        if (!media || !current()) return;
        const resolved = resolveUploadMedia(media);
        if (!resolved || media.size > (resolved.kind === 'video' ? 50 : 10) * 1024 * 1024) { setError('Choose An Image Under 10MB Or Video Under 50MB'); return; }
        if (pendingPreviewUrl.current) { URL.revokeObjectURL(pendingPreviewUrl.current); pendingPreviewUrl.current = null; }
        const previewUrl = URL.createObjectURL(media);
        pendingPreviewUrl.current = previewUrl;
        setError('');
        setPendingMedia({ file: media, kind: resolved.kind, mimeType: resolved.mimeType, name: media.name || (resolved.kind === 'video' ? 'Video' : 'Photo'), previewUrl });
        composer.current?.focus();
    };
    const sendPendingMedia = async () => {
        if (!pendingMedia || !current() || uploading) return;
        const mediaToSend = pendingMedia;
        const caption = draft.text.trim();
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        uploadAbort.current = controller;
        setError('');
        setUploading(true);
        setUploadProgress(0);
        try {
            const prepared = await prepareMessengerUploadFile(mediaToSend.file);
            if (!prepared) throw new Error('Choose An Image Under 10MB Or Video Under 50MB');
            if (prepared.file.size > (prepared.kind === 'video' ? 50 : 10) * 1024 * 1024) throw new Error('Choose An Image Under 10MB Or Video Under 50MB');
            const response = await services.request('/api/social/upload-url', { method: 'POST', body: JSON.stringify({ fileName: prepared.fileName, fileSize: prepared.file.size, mimeType: prepared.mimeType, bucket: 'messenger_media', conversationId: id }), actorId, currentActor: () => identity.current, signal: controller?.signal });
            const result = await response.json();
            // 2026-12-11 (security lane X3): the attachment is private (messenger_media
            // under this conversation); the message stores its authenticated address.
            if (!response.ok || !result.success || !result.signedUrl || !result.storedUrl) throw new Error('Upload Could Not Be Started');
            if (!current()) return;
            await uploadFileWithProgress(prepared.file, result, {
                kind: prepared.kind,
                mimeType: prepared.mimeType,
                accessToken: getAccessToken(),
                onProgress: pct => { if (current()) setUploadProgress(pct); },
                signal: controller?.signal,
                timeoutMs: prepared.kind === 'video' ? 600000 : 300000,
            });
            const encoded = encodeMessageMedia({ kind: prepared.kind, url: result.storedUrl, caption });
            if (!encoded) throw new Error('Upload Produced An Unusable Address');
            const meta = prepared.width && prepared.height ? { media_width: prepared.width, media_height: prepared.height } : null;
            if (current()) {
                clearPendingMedia();
                send(encoded, Boolean(caption), meta);
            }
        } catch (failure) {
            if (current() && failure?.name !== 'AbortError') setError(dockFailureText(failure));
        } finally {
            if (uploadAbort.current === controller) uploadAbort.current = null;
            if (current()) { setUploading(false); setUploadProgress(null); }
        }
    };
    const upload = event => {
        const media = event.target.files?.[0]; event.target.value = '';
        stageMedia(media);
    };
    const handlePaste = event => {
        if (uploading) return;
        const items = Array.from(event.clipboardData?.items || []);
        for (const item of items) {
            if (item.kind === 'file') {
                const pasted = item.getAsFile?.();
                if (pasted && resolveUploadMedia(pasted)) { event.preventDefault(); stageMedia(pasted); return; }
            }
        }
        const pasted = Array.from(event.clipboardData?.files || []).find(f => resolveUploadMedia(f));
        if (pasted) { event.preventDefault(); stageMedia(pasted); }
    };
    const handleSubmit = () => {
        if (pendingMedia) { void sendPendingMedia(); return; }
        send();
    };
    const openFull = () => { onMinimize(); services.openMessenger(id); };
    // Payable invoices read their live status and Mark As Paid through the
    // same actor-bound transport as every other dock request.
    const invoiceRequest = async body => {
        const response = await services.request('/api/messenger/receivables', { method: 'POST', body: JSON.stringify(body), actorId, currentActor: () => identity.current });
        let data = null;
        try { data = await response.json(); } catch { data = null; }
        return { ok: response.ok, status: response.status, data };
    };
    const name = dockName(conversation);
    const account = dockAccount(conversation, actorId, undefined, recordClub);
    const rawChatAvatar = typeof conversation.otherUser?.avatar_url === 'string' ? conversation.otherUser.avatar_url.trim() : '';
    const isLegacyChatSvg = /^data:image\/svg\+xml\b/i.test(rawChatAvatar) && (() => {
        let decoded = rawChatAvatar;
        try { decoded = decodeURIComponent(rawChatAvatar); } catch { /* keep raw */ }
        return (/<linearGradient\b/i.test(decoded) && /letter-spacing=["']1["']/i.test(decoded))
            || /<text\b[^>]*>\s*[A-Za-z0-9?]{0,3}\s*<\/text>/i.test(decoded);
    })();
    const chatAvatarSrc = !rawChatAvatar || isLegacyChatSvg
        ? '/avatars/table/free_ninja@2x.webp'
        : rawChatAvatar;
    // Phone and video in every floating chat (2026-10-31). Calls run in the
    // app-wide CallProvider, so they keep working when this window closes.
    const official = isOfficialMessengerAccount(conversation);
    const officialBroadcaster = isOfficialBroadcastAccount(conversation);
    useEffect(() => () => clearTimeout(batchCopyTimerRef.current), []);
    useEffect(() => {
        if (!officialBroadcaster || !messages.length) return undefined;
        const targets = [];
        const msgIdsBySourceKey = new Map();
        for (const msg of messages) {
            if (!msg || msg.is_deleted || msg.media_metadata?.resolved === true) continue;
            const parsed = parseOfficialBugReport(msg);
            if (!parsed?.sourceTable || !parsed?.sourceId) continue;
            const key = `${parsed.sourceTable}:${parsed.sourceId}`;
            if (syncedTicketKeysRef.current.has(key)) continue;
            syncedTicketKeysRef.current.add(key);
            targets.push({ sourceTable: parsed.sourceTable, sourceId: parsed.sourceId });
            const list = msgIdsBySourceKey.get(key) || [];
            list.push(msg.id);
            msgIdsBySourceKey.set(key, list);
        }
        if (!targets.length) return undefined;
        let alive = true;
        void (async () => {
            try {
                const resp = await services.request('/api/messenger/bug-reports', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'ticket_statuses', targets }),
                    actorId,
                    currentActor: () => identity.current,
                });
                const data = await resp.json().catch(() => null);
                if (!alive || !current() || !resp.ok || !data?.statuses) return;
                const updates = {};
                for (const [key, info] of Object.entries(data.statuses)) {
                    if (info?.resolved) {
                        for (const msgId of msgIdsBySourceKey.get(key) || []) updates[msgId] = 'resolved';
                    }
                }
                if (Object.keys(updates).length > 0) {
                    setOfficialStatusById(prev => ({ ...prev, ...updates }));
                }
            } catch { /* best-effort background status sync */ }
        })();
        return () => { alive = false; };
    }, [officialBroadcaster, messages, actorId, services]);

    const handleDockTriageIncident = async ({ messageId, incidentId, triageState }) => {
        try {
            const resp = await services.request('/api/messenger/bug-reports', {
                method: 'POST',
                body: JSON.stringify({ action: 'triage_incident', incidentId, triageState, messageId }),
                actorId,
                currentActor: () => identity.current,
            });
            const data = await resp.json().catch(() => null);
            if (!resp.ok || data?.success !== true) throw new Error(data?.error || 'Could Not Update Incident');
            const now = data.triaged?.triagedAt || new Date().toISOString();
            publishReliabilityIncidentTriage(incidentId, triageState, now);
            setOfficialStatusById(prev => ({ ...prev, [messageId]: triageState }));
            setMessages(prev => prev.map(m => (m.id === messageId || m.media_metadata?.incident_id === incidentId
                ? { ...m, media_metadata: { ...(m.media_metadata || {}), owner_triage_status: triageState, owner_triaged_at: now, ...(triageState === 'resolved' ? { resolved: true, resolved_at: now } : { resolved: false }) } }
                : m)));
            services.broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
            return true;
        } catch (failure) {
            if (current()) setError(dockFailureText(failure));
            return false;
        }
    };

    const handleDockResolveBug = async ({ messageId, sourceTable, sourceId, notifyReporter = false }) => {
        try {
            const resp = await services.request('/api/messenger/bug-reports', {
                method: 'POST',
                body: JSON.stringify({ action: 'resolve', sourceTable, sourceId, notifyReporter }),
                actorId,
                currentActor: () => identity.current,
            });
            const data = await resp.json().catch(() => null);
            if (!resp.ok || data?.success !== true) throw new Error(data?.error || 'Could Not Resolve Ticket');
            const now = new Date().toISOString();
            setOfficialStatusById(prev => ({ ...prev, [messageId]: 'resolved' }));
            setMessages(prev => prev.map(m => (m.id === messageId
                ? { ...m, media_metadata: { ...(m.media_metadata || {}), resolved: true, resolved_at: now } }
                : m)));
            services.broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('sp:messenger-read-updated', { detail: { conversationId: id } }));
            }
            return true;
        } catch (failure) {
            if (current()) setError(dockFailureText(failure));
            return false;
        }
    };

    const handleDockClearResolved = async (resolvedIds) => {
        if (clearingResolved || !resolvedIds.length) return;
        setClearingResolved(true);
        try {
            const resp = await services.request('/api/messenger/delete-message', {
                method: 'POST',
                body: JSON.stringify({ messageIds: resolvedIds, deleteType: 'for_me' }),
                actorId,
                currentActor: () => identity.current,
            });
            const data = await resp.json().catch(() => null);
            if (!resp.ok || data?.success !== true) throw new Error(data?.error || 'Could Not Clear Resolved Alerts');
            const hidden = confirmedAlertHides(resolvedIds, data);
            if (current()) {
                // Discard any page read started before the hide committed.
                ++sequence.current;
                ++loadMutationSeq.current;
                setMessages(prev => prev.filter(m => !hidden.has(m.id)));
                setError(hidden.size < resolvedIds.length ? 'Some Alerts Could Not Be Deleted' : '');
                services.broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
                onRead();
            }
        } catch (failure) {
            if (current()) setError(dockFailureText(failure));
        } finally {
            if (current()) setClearingResolved(false);
        }
    };

    const isDockMsgResolved = msg => Boolean(
        officialStatusById[msg.id] === 'resolved'
        || msg.media_metadata?.resolved === true
        || msg.media_metadata?.owner_triage_status === 'resolved'
    );
    const resolvedDockIds = officialBroadcaster
        ? messages.filter(m => !m.is_deleted && isMessageId(m.id) && isDockMsgResolved(m)).map(m => m.id)
        : [];
    const openDockMessages = officialBroadcaster
        ? messages.filter(m => !m.is_deleted && !isDockMsgResolved(m))
        : [];
    const filteredDockMessages = !officialBroadcaster || officialFilter === 'all'
        ? messages
        : messages.filter(m => {
            if (officialFilter === 'open') return !isDockMsgResolved(m);
            if (officialFilter === 'bug') {
                const kind = classifyOfficialThreadMessage(m);
                return kind === 'bug_report' || kind === 'help_ticket';
            }
            return classifyOfficialThreadMessage(m) === officialFilter;
        });
    const dockStormGroups = officialBroadcaster
        ? groupOfficialAlertStorms(filteredDockMessages)
        : filteredDockMessages.map(m => ({ latest: m, earlier: [], incidentId: null }));
    const canCall = !!conversation.otherUser?.id && !official && !conversation.is_group && !conversation.isRequest && !conversation.isAccounting;
    const call = type => void requestCall({ conversationId: id, otherUser: conversation.otherUser, callType: type, isGroup: !!conversation.is_group, isRequest: !!conversation.isRequest });
    const openSupport = () => {
        const supportPath = `/hub/messenger?compose=true&uid=${SMARTER_POKER_SUPPORT_ID}`;
        if (typeof services.openHubPath === 'function') services.openHubPath(supportPath);
        else if (typeof window !== 'undefined') window.location.assign(supportPath);
    };
    return <div className={`dock-chat ${dragOver ? 'dock-chat-dragover' : ''}`} data-dock-conversation={id} onFocusCapture={() => setEngaged(true)} onPointerDown={() => setEngaged(true)} onDragOver={event => { if (officialBroadcaster) return; if (Array.from(event.dataTransfer?.types || []).includes('Files')) { event.preventDefault(); setDragOver(true); } }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragOver(false); }} onDrop={event => { if (officialBroadcaster) return; event.preventDefault(); setDragOver(false); const dropped = Array.from(event.dataTransfer?.files || []).find(f => resolveUploadMedia(f)); if (dropped) stageMedia(dropped); }} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onMinimize(); } }}>
        <header className="dock-chat-header" data-account={account.alias ? "true" : undefined}>
            <img className="dock-chat-avatar" src={chatAvatarSrc} alt="" />
            <div className="dock-chat-person">
              <button type="button" className="dock-open-chat" title={dockAccountLabel(conversation, actorId)} aria-label={`Open Conversation With ${account.name}`} onClick={openFull} />
              <strong data-user-content><SupportBadge thread={conversation} />{account.alias ? account.name : <PokerAlias conversation={conversation} account={account} />}</strong>
              <small data-user-content>{account.alias ? <PokerAlias conversation={conversation} account={account} /> : <span key={typing ? 'typing' : 'idle'}>{typing ? 'Typing...' : 'Messenger'}</span>}</small>
            </div>
            {canCall && <button type="button" className="dock-call" aria-label={`Voice Call ${name}`} title="Voice Call" onClick={() => call('audio')}><Phone size={19} /></button>}
            {canCall && <button type="button" className="dock-call" aria-label={`Video Call ${name}`} title="Video Call" onClick={() => call('video')}><VideoCamera size={21} /></button>}
            <button type="button" aria-label="Expand Conversation" title="Open In Messenger" onClick={openFull}><Maximize2 size={17} /></button>
            <button type="button" aria-label="Minimize Conversation" onClick={onMinimize}><Minus size={20} /></button>
            <button type="button" aria-label="Close Conversation" onClick={onClose}><X size={20} /></button>
        </header>
        <MessengerChips db={services.supabase} viewer={actorId} conversation={conversation} onClub={setRecordClub} />
        {!official && conversation.relationshipTags?.length > 0 && <div className="dock-chat-relationships" aria-label="Club Relationships">
            {conversation.relationshipTags.map(tag => <p key={tag.clubId}>{tag.label}</p>)}
        </div>}
        {!unavailable && error && <div key="dock-error" className="dock-chat-error" role="alert"><span>{error}</span>{' '}<button type="button" onClick={() => { void load(); void markVisible(); }}>Retry</button></div>}
        {continuityOwner.needsAttention(continuity, id) && <div key="dock-sync-error" className="dock-chat-error" role="status"><span>Conversation Sync Needs Attention</span>{' '}<button type="button" onClick={() => { void continuity.read(id); void continuity.write(id, 'draft'); void continuity.write(id, 'position'); }}>Retry</button></div>}
        {officialBroadcaster && messages.length > 0 && (
            <div className="dock-official-triage" data-testid="dock-official-triage-bar">
                {[
                    ['all', 'All'],
                    ['open', 'Open'],
                    ['incident', 'Incidents'],
                    ['bug', 'Bugs'],
                ].map(([filterKey, filterLabel]) => (
                    <button
                        key={filterKey}
                        type="button"
                        aria-pressed={officialFilter === filterKey}
                        className={`dock-official-chip ${officialFilter === filterKey ? 'dock-official-chip-active' : ''}`}
                        onClick={() => setOfficialFilter(filterKey)}
                    >
                        {filterLabel}
                    </button>
                ))}
                {openDockMessages.length > 0 && (
                    <button
                        type="button"
                        className="dock-official-chip"
                        onClick={async () => {
                            const brief = formatBatchOfficialHandoff(openDockMessages, incidentResultsRef.current);
                            if (brief && await safeCopyToClipboard(brief)) {
                                setBatchCopied(true);
                                clearTimeout(batchCopyTimerRef.current);
                                batchCopyTimerRef.current = setTimeout(() => setBatchCopied(false), 3000);
                            }
                        }}
                    >
                        {batchCopied ? 'Copied All' : `Copy Open (${openDockMessages.length})`}
                    </button>
                )}
                {resolvedDockIds.length > 0 && (
                    <button
                        type="button"
                        className="dock-official-chip dock-official-chip-danger"
                        disabled={clearingResolved}
                        onClick={() => void handleDockClearResolved(resolvedDockIds)}
                    >
                        {clearingResolved ? 'Clearing...' : `Clear (${resolvedDockIds.length})`}
                    </button>
                )}
            </div>
        )}
        <div className="dock-chat-messages" ref={scroll} role="log" aria-label={`Messages With ${name}`} aria-live="polite" onScroll={() => {
            if (scroll.current) nearBottom.current = scroll.current.scrollHeight - scroll.current.clientHeight - scroll.current.scrollTop < 64;
            if (engaged) {
                const boundary = visibleMessageBoundary(scroll.current);
                // Remembered on the device now; saved to the account on leaving.
                if (boundary) continuityOwner.edit(continuity, id, 'position', { messageId: boundary.first, offset: boundary.offset });
            }
            void markVisible();
        }}>
            {loading && <p key="dock-loading" role="status"><span>Loading Messages...</span></p>}
            {older && <button key="dock-history" className="dock-history" type="button" onClick={() => void load(messages.find(message => isMessageId(message.id)))}>Load Earlier Messages</button>}
            {!loading && !messages.length && !error && <p key="dock-empty" className="dock-empty"><span>{`Start A Conversation With ${name}`}</span></p>}
            {!loading && messages.length > 0 && dockStormGroups.length === 0 && (
                <p key="dock-filter-empty" className="dock-empty"><span>No Matching Alerts In This Filter</span></p>
            )}
            {dockStormGroups.map(group => {
                const message = group.latest;
                const own = message.sender_id === actorId;
                const rewardCard = arenaCard(message, actorId, arenaRewards);
                const { replyQuote, body } = extractReplyPrefix(message.content || '');
                const media = !message.is_deleted && message.message_type !== 'invoice' && safeMedia(message.content);
                const visualMedia = Boolean(media && isVisualMediaKind(media.kind));
                const payableInvoice = !message.is_deleted && isDockPayableInvoice(message);
                const structuredOfficial = !message.is_deleted && Boolean(reliabilityIncidentControls(message) || officialBugReportControls(message));
                return <div key={message.id} data-message-id={message.id} className={`dock-message ${own ? 'dock-own' : ''} ${(officialBroadcaster || structuredOfficial) ? 'dock-official-message' : ''}`}>
                    <div className={`dock-message-bubble ${visualMedia || isVipOfferMessage(message) ? 'dock-media-bubble' : ''} ${payableInvoice ? 'dock-invoice-bubble' : ''} ${structuredOfficial ? 'dock-official-bubble' : ''}`} data-media-frame={visualMedia ? media.kind : undefined} title={new Date(message.created_at).toLocaleString()}>
                        {message.is_deleted ? <em key="dock-removed">Message Removed</em> : payableInvoice ? <DockInvoiceCard key="dock-invoice" conversationId={message.conversation_id} meta={message.media_metadata || message.metadata} request={invoiceRequest} onOpen={openFull} />
                            : message.message_type === 'invoice' ? <button type="button" onClick={openFull}>Open Invoice In Messenger</button>
                            : visualMedia ? <DockMedia key="dock-visual-media" media={media} dimensions={extractMediaDimensions(message.media_metadata || message.metadata)} replyQuote={replyQuote} />
                            : media?.kind === 'audio' ? <Fragment key="dock-audio-body">{replyQuote && <div className="dock-reply-quote">{replyQuote}</div>}<DockAudio url={media.url} /></Fragment>
                            : String(body || '').startsWith('[CALL_RECEIPT]') ? <span className="dock-call-receipt">{messengerPreviewText(body, 0)}</span>
                            : structuredOfficial ? (
                                <DockOfficialCard
                                    key="dock-official-card"
                                    message={message}
                                    actorId={actorId}
                                    conversationId={id}
                                    supabaseClient={services.supabase}
                                    onOpenPath={services.openHubPath}
                                    occurrenceCount={1 + group.earlier.length}
                                    earlierOccurrences={group.earlier}
                                    statusOverride={officialStatusById[message.id] || null}
                                    onTriageIncident={officialBroadcaster ? handleDockTriageIncident : null}
                                    onResolveBug={officialBroadcaster ? handleDockResolveBug : null}
                                    onIncidentStatusLoaded={(msgId, stateValue, res) => {
                                        if (res?.incident?.id) incidentResultsRef.current[res.incident.id] = res;
                                        if (stateValue) {
                                            setOfficialStatusById(prev => (prev[msgId] === stateValue ? prev : { ...prev, [msgId]: stateValue }));
                                        }
                                    }}
                                />
                            )
                            : isVipOfferMessage(message) ? <VipOfferCard key="dock-vip-offer" message={message} />
                            : rewardCard ? <ArenaRewardMessage key="dock-reward" card={rewardCard} messageId={message.id} />
                            : <Fragment key="dock-text-body">{replyQuote && <div className="dock-reply-quote">{replyQuote}</div>}<span>{body}</span></Fragment>}
                        {receivedCriticalAlert(message, own) && (
                            <button type="button" className="dock-official-btn dock-official-chip-danger"
                                aria-label="Delete Message" disabled={clearingResolved}
                                style={{ minHeight: 44, display: 'block', marginLeft: 'auto' }}
                                onClick={() => handleDockClearResolved([message.id])}>Delete</button>
                        )}
                    </div>
                    {own && <small className="dock-message-status">{message.status === 'sending' ? <span key="status-sending">Sending...</span> : message.status === 'failed' && message.sendProblem ? <span key="status-refused"><span role="alert">{message.sendProblem}</span>{' '}<button type="button" onClick={() => removeRefused(message.request_id)}>Remove</button></span> : message.status === 'failed' ? <button key="status-failed" type="button" onClick={() => { const operation = ops.current.get(message.request_id); if (operation) void attempt(operation); }}>Not Sent. Retry</button> : message.is_read || message.status === 'read' ? <span key="status-read">Seen</span> : <span key="status-sent">Sent</span>}</small>}
                    {!officialBroadcaster && !message.is_deleted && isMessageId(message.id) && <button type="button" className="dock-reply" aria-label="Reply To Message" onClick={() => { continuityOwner.edit(continuity, id, 'draft', { text: draft.text, replyToId: message.id }); composer.current?.focus(); }}><Reply size={14} /></button>}
                </div>;
            })}
            {typing && <div key="dock-typing" className="dock-typing" role="status"><span>{`${name} Is Typing...`}</span></div>}
        </div>
        {newAvailable && <button type="button" className="dock-new-messages" onClick={() => { setNewAvailable(false); nearBottom.current = true; void load(); }}>{officialBroadcaster ? 'New Alert Below' : 'New Messages'}</button>}
        {unavailable ? <div role="alert" className="dock-chat-error">Conversation Unavailable. Check Unconfirmed Messages In Messenger.</div> : officialBroadcaster ? (
            <div key="dock-official-readonly" className="dock-official-readonly" data-testid="dock-official-readonly">
                <span>Automated System Alerts</span>
                <button type="button" onClick={openSupport}>Message Support</button>
            </div>
        ) : (
            <>
                {draft.replyToId && <div className="dock-reply-banner"><span>Replying To Message</span>{' '}<button type="button" aria-label="Cancel Reply" onClick={() => { continuity.edit(id, 'draft', { text: draft.text, replyToId: null }); void continuity.write(id, 'draft'); }}><X size={14} /></button></div>}
                {emojis && <div className="dock-emojis">{['\u{1f600}','\u{1f602}','\u{2764}\u{fe0f}','\u{1f44d}','\u{1f389}','\u{1f60e}'].map(emoji => <button key={emoji} type="button" aria-label={`Insert ${emoji}`} onClick={() => { editDraft((draft.text + emoji).slice(0, 2000)); setEmojis(false); composer.current?.focus(); }}>{emoji}</button>)}</div>}
                {uploading && <div className="dock-upload-progress" role="status"><span>{uploadProgress != null ? `Uploading ${uploadProgress}%` : 'Uploading...'}</span><div className="dock-upload-bar"><div style={{ width: `${Math.max(5, uploadProgress ?? 15)}%` }} /></div><button type="button" aria-label="Cancel Upload" onClick={() => { try { uploadAbort.current?.abort(); } catch { /* ignore */ } }}>Cancel</button></div>}
                {pendingMedia && !uploading && <div className="dock-media-preview" data-attachment-preview>{pendingMedia.kind === 'video' ? <video src={pendingMedia.previewUrl} muted playsInline preload="metadata" /> : <img src={pendingMedia.previewUrl} alt="Attachment Preview" />}<span><strong>{pendingMedia.kind === 'video' ? 'Video Ready' : 'Photo Ready'}</strong><small>{pendingMedia.name}</small></span><button type="button" aria-label="Remove Attachment" onClick={clearPendingMedia}><X size={14} /></button></div>}
                <form className="dock-composer" onSubmit={event => { event.preventDefault(); handleSubmit(); }}>
                    <input ref={file} type="file" accept="image/*,video/*" hidden onChange={upload} />
                    <button type="button" aria-label="Attach Photo Or Video" disabled={uploading} onClick={() => file.current?.click()}><ImagePlus size={21} /></button>
                    <textarea ref={composer} aria-label={`Message ${name}`} placeholder={uploading ? 'Uploading...' : pendingMedia ? 'Add A Caption...' : 'Aa'} rows={1} maxLength={2000} value={draft.text} onPaste={handlePaste} onChange={event => {
                        editDraft(event.target.value);
                        if (Date.now() - typingSent.current > 1500) { typingSent.current = Date.now(); void channel.current?.send({ type: 'broadcast', event: 'typing', payload: { userId: actorId } }); }
                    }} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); handleSubmit(); } }} />
                    <button type="button" aria-label="Choose Emoji" aria-expanded={emojis} onClick={() => setEmojis(value => !value)}><Smile size={21} /></button>
                    {(draft.text.trim() || pendingMedia) ? <button type="submit" disabled={uploading} aria-label={pendingMedia ? 'Send Attachment' : 'Send Message'}><Send size={21} /></button> : <button type="button" aria-label="Send Like" onClick={() => send('\u{1f44d}', false)}><ThumbsUp size={21} /></button>}
                </form>
            </>
        )}
    </div>;
}
