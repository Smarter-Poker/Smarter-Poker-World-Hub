import React, { useState, useEffect, useRef } from 'react';
import MediaViewer, { ATTACHMENT_ATTRIBUTE } from './MediaViewer';
import { defaultTheme } from './MessengerTheme';
import { Avatar } from './Avatar';
import { Phone, PhoneMissed, Video } from 'lucide-react';
import AccountingInvoiceCard from './AccountingInvoiceCard';
import AgentStatementCard from './AgentStatementCard';
import InvoicePaymentStatus from './InvoicePaymentStatus';
import CashoutRequestActions, { formatChips } from './CashoutRequestActions';
import ReliabilityIncidentControls, { OfficialBugReportControls, ReliabilityMessageHeader, ReliabilityMessageDelete } from './ReliabilityIncidentControls';
import { isUnverifiedCorrectionPlaceholder } from '../../lib/accountingMessage.mjs';
import { invoiceReminderMessageMeta } from '../../lib/invoiceDisplay.mjs';
import InvoiceReminderCard from './InvoiceReminderCard';
import { unionEcoRows } from '../../lib/unionEco.mjs';
import { getAccessToken, authedFetch } from '../../lib/authUtils';
import { useMessageAttachmentSrc } from '../../lib/messenger/useMessageAttachmentSrc';
import VipOfferCard, { isVipOfferMessage } from './VipOfferCard';
import { parseMessageMedia, isMediaMessage, isVisualMediaKind, extractMediaDimensions, mediaThumbnailUrl, videoPreviewUrl, shortLinkLabel } from '../../lib/messenger/messageMedia.mjs';
import { isLiveInvite, liveInviteHref } from '../../lib/messenger/liveInvite.mjs';
import { isCallReceipt, parseCallReceipt } from '../../lib/messenger/callReceipt.mjs';
import {
    RELIABILITY_PLATFORM_SENDER_ID, receivedCriticalAlert,
    formatBugReportHandoff,
    officialBugReportControls,
    parseOfficialBugReport,
    reliabilityIncidentBadge,
    reliabilityIncidentControls,
    reliabilityMessageParts,
} from '../../lib/messenger/reliabilityIncident.mjs';
import { REACTION_EMOJIS, groupMessageReactions, hasUserReacted, normalizeMessageReactions, toggleMessageReaction } from '../../lib/messengerReactions.mjs';

const URL_REGEX = /(https?:\/\/[^\s<]+)/g;
const linkPreviewCache = {}; // Module-level cache for link previews

function formatMessageTime(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function BugReportScreenshot({ url, borderColor }) {
    const { src, status } = useMessageAttachmentSrc(url);
    const [open, setOpen] = useState(false);
    if (status === 'pending') {
        return <div data-testid="official-bug-screenshot-loading" style={{ marginTop: 10, fontSize: 12, opacity: 0.7 }}>Loading Screenshot...</div>;
    }
    if (!src) return null;
    return (
        <div data-testid="official-bug-screenshot" style={{ marginTop: 10 }}>
            <button type="button"
                aria-label="Open Bug Report Screenshot"
                onClick={(e) => { e.stopPropagation(); setOpen(true); }}
                style={{
                    padding: 0, border: `1px solid ${borderColor}`, borderRadius: 10,
                    overflow: 'hidden', background: 'transparent', cursor: 'zoom-in', maxWidth: '100%',
                }}>
                <img src={src} alt="Bug Report Screenshot" loading="lazy"
                    style={{ display: 'block', maxWidth: '100%', maxHeight: 220, objectFit: 'contain' }} />
            </button>
            {open && (
                <MediaViewer url={src} label="Bug Report Screenshot"
                    onClose={() => setOpen(false)} />
            )}
        </div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// 🔗 LINK PREVIEW CARD
// ═══════════════════════════════════════════════════════════════════════════
export function LinkPreviewCard({ url, isOwn, theme: C = defaultTheme }) {
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(true);
    const fetchedRef = useRef(false);

    useEffect(() => {
        if (!url || fetchedRef.current) return;
        fetchedRef.current = true;

        if (linkPreviewCache[url]) {
            setPreview(linkPreviewCache[url]);
            setLoading(false);
            return;
        }

        const fetchPreview = async () => {
            try {
                const token = getAccessToken();
                const resp = await authedFetch('/api/messenger/link-preview', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify({ url }),
                });
                const data = await resp.json();
                if (data.success && data.preview?.title) {
                    linkPreviewCache[url] = data.preview;
                    setPreview(data.preview);
                }
            } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
            setLoading(false);
        };
        fetchPreview();
    }, [url]);

    if (loading || !preview) return null;

    return (
        <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
                display: 'block',
                marginTop: 8,
                borderRadius: 12,
                overflow: 'hidden',
                border: `1px solid ${isOwn ? 'rgba(255,255,255,0.2)' : C.border}`,
                background: isOwn ? 'rgba(255,255,255,0.1)' : '#FAFAFA',
                textDecoration: 'none',
                cursor: 'pointer',
                transition: 'opacity 0.2s',
            }}
            onMouseEnter={e => e.currentTarget.style.opacity = '0.85'}
            onMouseLeave={e => e.currentTarget.style.opacity = '1'}
        >
            {preview.image && (
                <img
                    src={preview.image}
                    alt={preview.title}
                    style={{
                        width: '100%',
                        height: 140,
                        objectFit: 'cover',
                        display: 'block',
                    }}
                    loading="lazy"
                    onError={e => { e.target.style.display = 'none'; }}
                />
            )}
            <div style={{ padding: '10px 12px' }}>
                <div style={{
                    fontSize: 11,
                    color: isOwn ? 'rgba(255,255,255,0.6)' : C.textSec,
                    marginBottom: 4,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    textTransform: 'uppercase',
                    letterSpacing: 0.5,
                }}>
                    {preview.favicon && (
                        <img
                            src={preview.favicon}
                            alt=""
                            style={{ width: 12, height: 12, borderRadius: 2 }}
                            onError={e => { e.target.style.display = 'none'; }}
                        />
                    )}
                    {preview.domain}
                </div>
                <div style={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: isOwn ? 'white' : C.text,
                    lineHeight: 1.3,
                    marginBottom: preview.description ? 4 : 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                }}>
                    {preview.title}
                </div>
                {preview.description && (
                    <div style={{
                        fontSize: 12,
                        color: isOwn ? 'rgba(255,255,255,0.7)' : C.textSec,
                        lineHeight: 1.3,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                    }}>
                        {preview.description}
                    </div>
                )}
            </div>
        </a>
    );
}
LinkPreviewCard.displayName = 'LinkPreviewCard';

// ═══════════════════════════════════════════════════════════════════════════
// 🖼️ MEDIA ATTACHMENT (PHOTO / VIDEO / GIF / VOICE)
// Every attachment in the thread is drawn here, from the one dialect in
// src/lib/messenger/messageMedia.mjs. If the file itself cannot load, the
// bubble shows a tappable card — never the raw markup it was stored as.
// ═══════════════════════════════════════════════════════════════════════════
/**
 * A message attachment is drawn from the SIGNED source of its stored address
 * (2026-12-11, security lane X3): a messenger_media address or a pre-change
 * social-media/messages URL is never put in an element as stored. While the
 * link is being asked for the bubble keeps its size; a reader who may not see
 * it gets "Attachment Unavailable", never the stored address.
 */
export function MediaAttachment({ media, dimensions = null, isOwn, theme = defaultTheme }) {
    const { src, status } = useMessageAttachmentSrc(media?.url);
    if (!media) return null;
    if (status === 'pending') {
        return (
            <div aria-busy="true" data-attachment-state="pending" style={{
                minWidth: 160, minHeight: 120, background: 'rgba(0,0,0,0.25)',
                ...(dimensions?.aspectRatio ? { aspectRatio: dimensions.aspectRatio, maxHeight: 'min(520px, 68dvh)' } : {}),
            }} />
        );
    }
    if (!src) {
        return (
            <div role="img" aria-label="Attachment Unavailable" data-attachment-state="unavailable"
                style={{ padding: '10px 14px', fontSize: 13, opacity: 0.75 }}>
                Attachment Unavailable
            </div>
        );
    }
    return <MediaAttachmentView media={{ ...media, url: src }} dimensions={dimensions} isOwn={isOwn} theme={theme} />;
}
MediaAttachment.displayName = 'MediaAttachment';

function MediaAttachmentView({ media, dimensions = null, isOwn, theme: C = defaultTheme }) {
    const [failed, setFailed] = useState(false);
    const [viewing, setViewing] = useState(false);
    // The thread draws a fitted copy; `fitted` drops to the original if the
    // render service cannot produce one, so a transform outage costs a little
    // bandwidth rather than the picture.
    const [fitted, setFitted] = useState(true);
    useEffect(() => { setFailed(false); setViewing(false); setFitted(true); }, [media?.url]);
    // A photo opens over the conversation, never in a new tab or another
    // browser: leaving the app to look at a picture loses the thread, the
    // scroll position and the draft. MediaViewer owns everything after that.
    if (!media) return null;

    const isVisual = isVisualMediaKind(media.kind);
    const caption = media.caption
        ? (
            <div style={isVisual ? {
                padding: '8px 12px',
                background: isOwn ? C.ownBubble : C.otherBubble,
                color: isOwn ? 'white' : C.text,
                fontSize: 15,
                lineHeight: 1.4,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
            } : { marginTop: 6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {media.caption}
            </div>
        )
        : null;
    const forwarded = media.forwarded
        ? (
            <span style={isVisual ? {
                display: 'block',
                padding: '6px 10px',
                background: C.card,
                borderBottom: `1px solid ${C.border}`,
                fontSize: 11,
                color: '#58a6ff',
                fontStyle: 'italic',
            } : { display: 'block', fontSize: 11, color: '#58a6ff', marginBottom: 4, fontStyle: 'italic' }}>
                Forwarded
            </span>
        )
        : null;

    if (failed) {
        return (
            <div style={{ display: 'block', background: isVisual ? C.card : 'transparent' }}>
                {forwarded}
                <a
                    href={media.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={e => e.stopPropagation()}
                    style={{
                        display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px',
                        borderRadius: isVisual ? 0 : 10, textDecoration: 'none',
                        border: isVisual ? 'none' : `1px solid ${isOwn ? 'rgba(255,255,255,0.35)' : C.border}`,
                        background: isVisual ? C.card : 'transparent',
                        color: isVisual ? C.text : (isOwn ? 'white' : C.text),
                    }}
                >
                    <span style={{ fontSize: 20 }} aria-hidden="true">📎</span>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>
                        {`${media.kind === 'video' ? 'Video' : media.kind === 'audio' ? 'Voice Message' : 'Photo'} · Tap To Open`}
                    </span>
                </a>
                {caption}
            </div>
        );
    }

    if (media.kind === 'video') {
        const videoSrc = videoPreviewUrl(media.url) || media.url;
        return (
            <div style={{ display: 'block' }}>
                {forwarded}
                <div style={{ display: 'block', background: '#000' }}>
                    <video
                        src={videoSrc}
                        width={dimensions?.width}
                        height={dimensions?.height}
                        controls
                        playsInline
                        preload="metadata"
                        onError={() => setFailed(true)}
                        onClick={e => e.stopPropagation()}
                        style={{
                            display: 'block',
                            margin: '0 auto',
                            width: 'auto',
                            height: 'auto',
                            maxWidth: '100%',
                            maxHeight: 'min(520px, 68dvh)',
                            ...(dimensions?.aspectRatio ? { aspectRatio: dimensions.aspectRatio } : {}),
                            objectFit: 'contain',
                            background: '#000',
                            borderRadius: 0,
                        }}
                    />
                </div>
                {caption}
            </div>
        );
    }

    if (media.kind === 'audio') {
        return (
            <div style={{ display: 'block' }}>
                {forwarded}
                <AudioMessage src={media.url} isOwn={isOwn} duration={media.duration} theme={C} />
                {caption}
            </div>
        );
    }

    const label = media.kind === 'gif' ? 'GIF' : 'Photo Attachment';
    const threadSrc = fitted ? (mediaThumbnailUrl(media.url, { kind: media.kind }) || media.url) : media.url;
    const hasMediaChrome = Boolean(media.caption || media.forwarded);
    return (
        <div style={{ display: 'block' }}>
            {forwarded}
            <div style={{ display: 'block', background: hasMediaChrome ? C.bg : 'transparent' }}>
                <img
                    src={threadSrc}
                    alt={label}
                    width={dimensions?.width}
                    height={dimensions?.height}
                    loading="lazy"
                    decoding="async"
                    onError={() => { if (threadSrc !== media.url) setFitted(false); else setFailed(true); }}
                    onClick={e => { e.stopPropagation(); setViewing(true); }}
                    {...{ [ATTACHMENT_ATTRIBUTE]: media.url }}
                    style={{
                        display: 'block',
                        margin: '0 auto',
                        width: 'auto',
                        height: 'auto',
                        maxWidth: media.kind === 'gif' ? 'min(320px, 100%)' : '100%',
                        maxHeight: media.kind === 'gif' ? 'min(360px, 60dvh)' : 'min(520px, 68dvh)',
                        ...(dimensions?.aspectRatio ? { aspectRatio: dimensions.aspectRatio } : {}),
                        objectFit: 'contain',
                        borderRadius: 0,
                        cursor: 'zoom-in',
                    }}
                />
            </div>
            {caption}
            {viewing && <MediaViewer url={media.url} label={label} onClose={() => setViewing(false)} />}
        </div>
    );
}
MediaAttachmentView.displayName = 'MediaAttachmentView';

// The sender separates sections with blank lines and entries with single
// breaks. Agent transaction rows also separate each person's figures with pipes.
function WeeklySummary({ content, agent }) {
    return <article data-weekly-summary="" style={{ display: 'grid', gap: 16, lineHeight: 1.5,
        overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', fontVariantNumeric: 'tabular-nums' }}>
        {content.split(/(?:\r?\n){2,}/).map((block, index) => {
            const lines = block.split(/\r?\n/);
            return <section key={index} style={{ display: 'grid', gap: 5 }}>
                {lines.map((line, row) => {
                    const [label, ...figures] = agent ? line.split(' | ') : [line];
                    const heading = figures.length > 0 || (row === 0 && (index === 0 || lines.length > 1));
                    return <React.Fragment key={row}>
                        {heading ? <strong>{label}</strong> : <div>{label}</div>}
                        {figures.map((figure, i) => <div key={i} style={{ paddingInlineStart: 12 }}>{figure}</div>)}
                    </React.Fragment>;
                })}
            </section>;
        })}
    </article>;
}

// ═══════════════════════════════════════════════════════════════════════════
// 💬 MESSAGE CONTENT (MARKDOWN/HTML DETECTOR)
// ═══════════════════════════════════════════════════════════════════════════
export function MessageContent({ content, isOwn = false, theme = defaultTheme }) {
    if (!content || typeof content !== 'string') return <span>{content}</span>;

    const media = parseMessageMedia(content);
    if (media) return <MediaAttachment media={media} isOwn={isOwn} theme={theme} />;

    const isForwarded = content.startsWith('[Forwarded] ');
    const displayContent = isForwarded ? content.slice(12) : content;
    
    const parts = displayContent.split(URL_REGEX);
    if (parts.length === 1 && !isForwarded) return <span>{content}</span>;
    
    return (
        <span>
            {isForwarded && <span style={{ display: 'block', fontSize: 11, color: '#58a6ff', marginBottom: 4, fontStyle: 'italic' }}>Forwarded</span>}
            {parts.map((part, i) => {
                URL_REGEX.lastIndex = 0; 
                if (URL_REGEX.test(part)) {
                    return (
                        <a
                            key={i}
                            href={part}
                            title={part}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-short-link="true"
                            style={{
                                color: '#58a6ff',
                                textDecoration: 'underline',
                                wordBreak: 'break-all',
                            }}
                            onClick={e => e.stopPropagation()}
                        >
                            {shortLinkLabel(part)}
                        </a>
                    );
                }
                return <span key={i}>{part}</span>;
            })}
        </span>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// 🔊 AUDIO MESSAGE (VOICE MESSAGE PLAYER)
// ═══════════════════════════════════════════════════════════════════════════
export function AudioMessage({ src, isOwn, duration: durationProp, theme: C = defaultTheme }) {
    const audioRef = useRef(null);
    const [playing, setPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(durationProp || 0);
    const [scrubberFocused, setScrubberFocused] = useState(false);
    const animFrameRef = useRef(null);

    useEffect(() => {
        return () => {
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
            if (audioRef.current) {
                try { audioRef.current.pause(); } catch { /* unmounting */ }
            }
        };
    }, []);

    const togglePlay = (e) => {
        e.stopPropagation();
        if (!audioRef.current) return;
        if (playing) {
            audioRef.current.pause();
            setPlaying(false);
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        } else {
            audioRef.current.play().catch(err => console.warn('[App] Handled promise rejection:', err?.message || err));
            setPlaying(true);
            const tick = () => {
                if (audioRef.current) {
                    const dur = audioRef.current.duration || duration || 1;
                    const cur = audioRef.current.currentTime || 0;
                    setCurrentTime(cur);
                    setProgress(Math.max(0, Math.min(1, cur / dur)));
                }
                animFrameRef.current = requestAnimationFrame(tick);
            };
            tick();
        }
    };

    const handleSeek = (e) => {
        e.stopPropagation();
        const ratio = Math.max(0, Math.min(1, Number(e.target.value) / 1000));
        const dur = (audioRef.current?.duration && isFinite(audioRef.current.duration))
            ? audioRef.current.duration
            : duration;
        if (audioRef.current && dur > 0) {
            audioRef.current.currentTime = ratio * dur;
        }
        setCurrentTime(dur > 0 ? ratio * dur : 0);
        setProgress(ratio);
    };

    const handleEnded = () => {
        setPlaying(false);
        setProgress(0);
        setCurrentTime(0);
        if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };

    const handleLoadedMetadata = () => {
        if (audioRef.current?.duration && isFinite(audioRef.current.duration)) {
            setDuration(audioRef.current.duration);
        }
    };

    const formatDur = (s) => {
        if (!s || !isFinite(s)) return '0:00';
        const m = Math.floor(s / 60);
        const sec = Math.floor(s % 60);
        return `${m}:${sec.toString().padStart(2, '0')}`;
    };

    const bars = useRef(
        Array.from({ length: 28 }, (_, i) => {
            const seed = (i * 2654435761) >>> 0;
            return 0.2 + (seed % 100) / 100 * 0.8;
        })
    );

    const sliderValue = Math.round(progress * 1000);
    const activeTimeLabel = playing || currentTime > 0 ? formatDur(currentTime) : formatDur(duration);

    return (
        <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            minWidth: 200,
            padding: '4px 0',
        }}>
            <audio
                ref={audioRef}
                src={src}
                preload="metadata"
                onEnded={handleEnded}
                onLoadedMetadata={handleLoadedMetadata}
            />
            <button
                type="button"
                aria-label={playing ? 'Pause Voice Message' : 'Play Voice Message'}
                onClick={togglePlay}
                style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    border: 'none',
                    background: isOwn ? 'rgba(255,255,255,0.25)' : C.blue,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    transition: 'transform 0.15s',
                }}
                onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.1)'}
                onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
            >
                {playing ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="white" aria-hidden="true">
                        <rect x="6" y="4" width="4" height="16" rx="1" />
                        <rect x="14" y="4" width="4" height="16" rx="1" />
                    </svg>
                ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="white" aria-hidden="true">
                        <path d="M8 5v14l11-7z" />
                    </svg>
                )}
            </button>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    height: 24,
                    borderRadius: 6,
                    outline: scrubberFocused ? `2px solid ${isOwn ? '#FFFFFF' : C.blue}` : 'none',
                    outlineOffset: 3,
                }}>
                    {bars.current.map((h, i) => {
                        const filled = i / bars.current.length <= progress;
                        return (
                            <div
                                key={i}
                                aria-hidden="true"
                                style={{
                                    width: 3,
                                    height: `${h * 100}%`,
                                    borderRadius: 2,
                                    background: filled
                                        ? (isOwn ? 'white' : C.blue)
                                        : (isOwn ? 'rgba(255,255,255,0.3)' : '#D0D0D0'),
                                    transition: 'background 0.1s',
                                    pointerEvents: 'none',
                                }}
                            />
                        );
                    })}
                    <input
                        type="range"
                        min={0}
                        max={1000}
                        step={1}
                        value={sliderValue}
                        onChange={handleSeek}
                        onFocus={() => setScrubberFocused(true)}
                        onBlur={() => setScrubberFocused(false)}
                        onClick={e => e.stopPropagation()}
                        aria-label="Voice Message Progress"
                        aria-valuetext={`${formatDur(currentTime)} Of ${formatDur(duration)}`}
                        style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            margin: 0,
                            opacity: 0,
                            cursor: 'pointer',
                        }}
                    />
                </div>
                <span style={{
                    fontSize: 11,
                    color: isOwn ? 'rgba(255,255,255,0.7)' : C.textSec,
                }}>
                    {activeTimeLabel}
                </span>
            </div>
        </div>
    );
}
AudioMessage.displayName = 'AudioMessage';

// ═══════════════════════════════════════════════════════════════════════════
// CLUB STATEMENT CARD
// ═══════════════════════════════════════════════════════════════════════════
// The union's weekly square-up, delivered into this club's inbox by
// fn_union_send_club_message as message_type 'invoice'. The readable body is
// in content; every figure is also in media_metadata.lines, so this renders
// the numbers rather than re-parsing prose. Anything that does not recognise
// the type still shows the text, which is why both are sent.
const statementMoney = (n) => {
    const v = n === null || n === undefined ? NaN : Number(n);
    if (!Number.isFinite(v)) return 'Not Available';
    return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export function ClubStatementCard({ meta, isOwn, theme: C = defaultTheme }) {
    const [open, setOpen] = useState(false);
    const lines = meta?.lines || {};
    const outstanding = Number(meta?.outstanding || 0);
    const owes = outstanding < 0;
    const accent = outstanding === 0 ? C.textSec : owes ? '#E41E3F' : C.blue;
    const label = outstanding === 0 ? 'Square for the week' : owes ? 'Amount due' : 'Owed to you';

    const period = [meta?.period_start, meta?.period_end]
        .map((d) => (d ? String(d).slice(0, 10) : null))
        .filter(Boolean)
        .join(' to ');

    const row = (text, value, note) => (
        <div key={text} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '5px 0', fontSize: 12 }}>
            <span style={{ color: isOwn ? 'rgba(255,255,255,0.75)' : C.textSec }}>
                {text}
                {note ? <span style={{ opacity: 0.7 }}> {note}</span> : null}
            </span>
            <span style={{ fontVariantNumeric: 'tabular-nums', color: isOwn ? '#fff' : C.text }}>
                {statementMoney(value)}
            </span>
        </div>
    );

    return (
        <div
            style={{
                minWidth: 240,
                maxWidth: 320,
                borderRadius: 10,
                overflow: 'hidden',
                border: `1px solid ${isOwn ? 'rgba(255,255,255,0.22)' : C.border || 'rgba(0,0,0,0.12)'}`,
                background: isOwn ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.03)',
            }}
        >
            <div style={{ padding: '10px 12px', borderBottom: `1px solid ${isOwn ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)'}` }}>
                <div style={{ fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: isOwn ? 'rgba(255,255,255,0.7)' : C.textSec }}>
                    Weekly Statement
                </div>
                {period ? (
                    <div style={{ fontSize: 11, marginTop: 2, color: isOwn ? 'rgba(255,255,255,0.7)' : C.textSec }}>{period}</div>
                ) : null}
                <div style={{ marginTop: 8, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                    <span style={{ fontSize: 11, color: isOwn ? 'rgba(255,255,255,0.75)' : C.textSec }}>{label}</span>
                    <span style={{ fontSize: 20, fontWeight: 800, color: accent, fontVariantNumeric: 'tabular-nums' }}>
                        {statementMoney(Math.abs(outstanding))}
                    </span>
                </div>
                {meta?.due_at && outstanding !== 0 ? (
                    <div style={{ fontSize: 11, marginTop: 2, color: isOwn ? 'rgba(255,255,255,0.6)' : C.textSec }}>
                        Due {String(meta.due_at).slice(0, 10)}
                    </div>
                ) : null}
            </div>

            {open ? (
                <div style={{ padding: '8px 12px 10px' }}>
                    {row('Rake generated', lines.rake_generated)}
                    {row('Your Rakeback', lines.rakeback_due)}
                    {row('Union Fee Kept', lines.union_fee_kept)}
                    {row('Player win/loss', lines.players_won)}
                    {row('Settled in chips', lines.settled_in_chips)}
                    {row('Combined ECO Adjustment', lines.eco_amount)}
                    {unionEcoRows(lines, { recorded: true }).map(eco => row(eco.label, eco.amount, eco.detail))}
                    {Number(lines.presettled || 0) !== 0 ? row('Payments received', lines.presettled) : null}
                    <div style={{ marginTop: 8, fontSize: 11, lineHeight: 1.45, color: isOwn ? 'rgba(255,255,255,0.65)' : C.textSec }}>
                        The Statement Separates Amounts Earned From Transfers Recorded.
                        An Amount Due Is Not A Completed Payment.
                    </div>
                </div>
            ) : null}

            <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
                style={{
                    width: '100%',
                    padding: '8px 12px',
                    background: 'transparent',
                    border: 'none',
                    borderTop: `1px solid ${isOwn ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)'}`,
                    color: isOwn ? '#fff' : C.blue,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    textAlign: 'left',
                }}
            >
                {open ? 'Hide breakdown' : 'View breakdown'}
            </button>
        </div>
    );
}
ClubStatementCard.displayName = 'ClubStatementCard';

function MessageStatusIcon({ isOwn, status, message, onRetry }) {
    if (!isOwn) return null;
    if (status === 'sending') return <span key="sending" style={{ opacity: 0.7, fontSize: 10 }}>○</span>;
    if (status === 'failed' && message?.sendProblem) return null;
    if (status === 'failed') {
        return (
            <span
                key="failed"
                onClick={() => onRetry?.(message)}
                style={{ color: '#E41E3F', fontSize: 10, cursor: 'pointer' }}
                title="Failed - Tap To Retry"
            >⚠</span>
        );
    }
    if (status === 'read' || message?.is_read) {
        return <span key="read" style={{ color: '#0084FF', fontSize: 10 }} title="Read">{'\u2713\u2713'}</span>;
    }
    if (status === 'delivered') {
        return <span key="delivered" style={{ color: '#7F97B0', fontSize: 10 }} title="Delivered">{'\u2713\u2713'}</span>;
    }
    return <span key="sent" style={{ color: '#65676B', fontSize: 10 }} title="Sent">{'\u2713'}</span>;
}
MessageStatusIcon.displayName = 'MessageStatusIcon';

// ═══════════════════════════════════════════════════════════════════════════
// 💬 MESSAGE BUBBLE COMPONENT
// ═══════════════════════════════════════════════════════════════════════════
export function MessageBubble({ 
    message, 
    isOwn, 
    showAvatar, 
    sender, 
    showTime, 
    isLastInGroup, 
    onRetry, 
    onReact, 
    onDelete, 
    onEdit, 
    onForward, 
    onCallBack, 
    onReply, 
    onUnsend,
    onSave,
    isSaved = false,
    saving = false,
    currentUserId,
    rewardCard,
    occurrenceCount = 1,
    earlierOccurrences = null,
    onOfficialStatusChange,
    onResolveBugReport,
    onTriageIncident,
    isHighlighted = false,
    theme: C = defaultTheme 
}) {
    const senderIsVip = sender?.is_vip || false;
    const isOfficialPlatformSender = typeof message?.sender_id === 'string'
        && message.sender_id.toLowerCase() === RELIABILITY_PLATFORM_SENDER_ID;
    const [hydrated, setHydrated] = useState(false);
    const [incidentBadge, setIncidentBadge] = useState(() => reliabilityIncidentBadge(null, message?.media_metadata));
    const [expandedIncident, setExpandedIncident] = useState(false);
    const [showEarlierUpdates, setShowEarlierUpdates] = useState(false);
    const [showEarlierBugBurst, setShowEarlierBugBurst] = useState(false);
    const [expandedBugBody, setExpandedBugBody] = useState(false);
    const [bugResolvedLocal, setBugResolvedLocal] = useState(() => Boolean(message?.media_metadata?.resolved));
    const [resolvingBug, setResolvingBug] = useState(false);
    useEffect(() => { setHydrated(true); }, []);
    useEffect(() => {
        if (message?.media_metadata?.resolved) setBugResolvedLocal(true);
        const metaBadge = reliabilityIncidentBadge(null, message?.media_metadata);
        if (metaBadge) setIncidentBadge(prev => (metaBadge.state === 'resolved' || !prev ? metaBadge : prev));
    }, [message?.media_metadata]);
    const isInvoice = message?.message_type === 'invoice';
    const isVipOffer = isVipOfferMessage(message);
    const isFinancialDocument = isInvoice || ['weekly_agent_transaction_summary', 'agent_weekly_statement'].includes((message?.media_metadata || message?.metadata)?.kind);
    const [showReactions, setShowReactions] = useState(false);
    const [showMenu, setShowMenu] = useState(false);
    const [reactions, setReactions] = useState(() => normalizeMessageReactions(message?.reactions));

    // Reactions used to exist only as optimistic local state, because
    // /api/messenger/get-messages never returned them. It does now, so the
    // bubble has to adopt what the server says - otherwise a reload would
    // still show nothing. Keyed on the serialised canonical array so a fresh
    // identity from the API mapping does not loop, and non-array payloads can
    // never crash rendering with `reactions.reduce is not a function`.
    const normalizedPropReactions = normalizeMessageReactions(message?.reactions);
    const reactionsKey = JSON.stringify(normalizedPropReactions);
    useEffect(() => {
        setReactions(normalizeMessageReactions(message?.reactions));
    }, [reactionsKey]);
    const status = message?.status || 'sent';
    const longPressTimer = useRef(null);
    const touchMoved = useRef(false);
    const longPressFired = useRef(false);

    const handleTouchStart = (e) => {
        if (isOfficialPlatformSender) return;
        touchMoved.current = false;
        longPressFired.current = false;
        longPressTimer.current = setTimeout(() => {
            if (!touchMoved.current) {
                longPressFired.current = true;
                setShowReactions(true);
                // A long-press must not also start iOS text selection.
                try { window.getSelection()?.removeAllRanges(); } catch { /* unsupported */ }
                if (navigator.vibrate) navigator.vibrate(30);
            }
        }, 400);
    };

    const handleTouchMove = () => {
        touchMoved.current = true;
        if (longPressTimer.current) {
            clearTimeout(longPressTimer.current);
            longPressTimer.current = null;
        }
    };

    const handleTouchEnd = (e) => {
        if (longPressTimer.current) {
            clearTimeout(longPressTimer.current);
            longPressTimer.current = null;
        }
        // Lifting the finger after a long-press would otherwise send a click
        // that the outside-click listener treats as "dismiss".
        if (longPressFired.current && e?.cancelable) e.preventDefault();
    };

    const [rowHovered, setRowHovered] = useState(false);

    useEffect(() => {
        if (!showReactions && !showMenu) return;
        const dismiss = () => { setShowReactions(false); setShowMenu(false); };
        const onKeyDown = (event) => { if (event.key === 'Escape') dismiss(); };
        const t = setTimeout(() => {
            document.addEventListener('click', dismiss);
            document.addEventListener('contextmenu', dismiss);
            document.addEventListener('keydown', onKeyDown);
        }, 50);
        return () => {
            clearTimeout(t);
            document.removeEventListener('click', dismiss);
            document.removeEventListener('contextmenu', dismiss);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [showReactions, showMenu]);

    const handleContextMenu = (e) => {
        if (isOfficialPlatformSender || status === 'sending') return;
        const target = e.target;
        if (target && typeof target.closest === 'function' && target.closest('a, video, input, textarea')) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        setShowReactions(true);
        setShowMenu(true);
    };

    if (!message) return null;

    const handleReaction = async (emoji) => {
        setReactions(prev => toggleMessageReaction(prev, emoji, currentUserId));
        setShowReactions(false);
        if (navigator.vibrate) navigator.vibrate(15);

        if (onReact) {
            await onReact(message.id, emoji);
        }
    };

    const groupedReactions = groupMessageReactions(reactions);

    const rawBubbleContent = message.content || message.text || '';
    const strippedBubbleContent = rawBubbleContent.replace(/^\[REPLY:[^\]]+\]\s*/, '');
    const bubbleMeta = message.media_metadata || message.metadata;
    const isSpecialCard = isInvoice
        || (bubbleMeta?.kind === 'cashout_request' && bubbleMeta?.event_kind === 'hold' && bubbleMeta?.cashout_id)
        || isLiveInvite(strippedBubbleContent)
        || isCallReceipt(strippedBubbleContent);
    const parsedVisualMedia = !message.is_deleted && !isSpecialCard
        ? parseMessageMedia(strippedBubbleContent)
        : null;
    const isVisualMedia = Boolean(parsedVisualMedia && isVisualMediaKind(parsedVisualMedia.kind));
    const mediaDimensions = isVisualMedia ? extractMediaDimensions(bubbleMeta) : null;
    const isMediaAttachment = Boolean(parsedVisualMedia);
    const copyableText = isMediaAttachment
        ? (parsedVisualMedia.caption || '')
        : (!isSpecialCard ? strippedBubbleContent : '');
    const canEditMessage = isOwn
        && !isFinancialDocument
        && !isSpecialCard
        && !isMediaAttachment
        && !message.is_deleted
        && (Date.now() - new Date(message.created_at).getTime()) < 300000;
    const showDesktopActions = status !== 'sending' && !isOfficialPlatformSender && (rowHovered || showReactions || showMenu);

    return (
        <div
            className="sp-message-row"
            data-official-platform-message={isOfficialPlatformSender ? 'true' : undefined}
            style={{
                display: 'flex',
                flexDirection: isOwn ? 'row-reverse' : 'row',
                alignItems: 'flex-end',
                gap: 8,
                marginBottom: isLastInGroup ? 16 : 2,
                paddingLeft: isOwn ? 60 : 12,
                paddingRight: isOwn ? 12 : 60,
                opacity: status === 'sending' ? 0.7 : 1,
                position: 'relative',
                WebkitTouchCallout: isOfficialPlatformSender ? 'default' : 'none',
                userSelect: isOfficialPlatformSender ? 'text' : undefined,
                WebkitUserSelect: isOfficialPlatformSender ? 'text' : undefined,
            }}
            onPointerEnter={(e) => { if (e.pointerType !== 'touch') setRowHovered(true); }}
            onPointerLeave={() => setRowHovered(false)}
            onContextMenu={handleContextMenu}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
        >
            {!isOwn && (
                showAvatar ? (
                    <Avatar key="sender-avatar" src={sender?.avatar_url} name={sender?.username} size={28} showOnline={false} theme={C} />
                ) : (
                    <div key="sender-spacer" style={{ width: 28 }} />
                )
            )}

            <div key="bubble-column" style={{ position: 'relative', maxWidth: isVisualMedia ? 'min(400px, 78%)' : (isOfficialPlatformSender ? '88%' : '70%'), minWidth: 0, ...(isHighlighted ? { outline: `2px solid ${C.blue}`, outlineOffset: 3, borderRadius: 20 } : {}) }}>
                {showReactions && status !== 'sending' && (
                    <div key="reaction-picker" style={{
                        position: 'absolute',
                        bottom: '100%',
                        left: isOwn ? 'auto' : 0,
                        right: isOwn ? 0 : 'auto',
                        marginBottom: 6,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                        background: C.card,
                        borderRadius: 24,
                        padding: '6px 8px',
                        boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
                        zIndex: 50,
                        // Phones: stay on screen and scroll sideways instead of
                        // pushing the More button out of reach.
                        maxWidth: 'calc(100vw - 60px)',
                        overflowX: 'auto',
                        WebkitOverflowScrolling: 'touch',
                        animation: 'reactionPopIn 0.18s ease-out',
                    }}>
                        {REACTION_EMOJIS.map(emoji => (
                            <button
                                key={emoji}
                                onClick={(e) => { e.stopPropagation(); handleReaction(emoji); }}
                                style={{
                                    border: 'none',
                                    background: 'transparent',
                                    cursor: 'pointer',
                                    fontSize: 22,
                                    padding: '4px 5px',
                                    borderRadius: 8,
                                    transition: 'transform 0.15s, background 0.15s',
                                    lineHeight: 1,
                                }}
                                onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.35)'; e.currentTarget.style.background = C.hoverBg; }}
                                onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.background = 'transparent'; }}
                            >{emoji}</button>
                        ))}
                        <>
                            <div style={{ width: 1, height: 24, background: C.border, margin: '0 2px' }} />
                            <button
                                onClick={(e) => { e.stopPropagation(); setShowMenu(!showMenu); }}
                                aria-label="More Message Actions"
                                style={{
                                    border: 'none',
                                    background: C.card,
                                    cursor: 'pointer',
                                    fontSize: 16,
                                    padding: '4px 6px',
                                    minWidth: 36,
                                    minHeight: 36,
                                    color: C.textSec,
                                    borderRadius: 8,
                                    position: 'sticky',
                                    right: 0,
                                    flexShrink: 0,
                                }}
                            >⋯</button>
                        </>
                    </div>
                )}

                {showMenu && (
                    <div key="context-menu" style={{
                        position: 'absolute',
                        // Anchored to the bubble's own edge so it opens on screen.
                        [isOwn ? 'right' : 'left']: 0,
                        top: '100%',
                        marginTop: 4,
                        background: C.card,
                        borderRadius: 8,
                        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                        overflow: 'hidden',
                        zIndex: 60,
                        minWidth: 180,
                    }}>
                        {onSave && !message.is_deleted && !String(message.id).startsWith('temp-') && (
                            <button type="button" aria-label={isSaved ? 'Remove Saved Message' : 'Save Message'} disabled={saving}
                                onClick={() => { onSave(message, !isSaved); setShowMenu(false); }}
                                style={{ display: 'block', width: '100%', padding: '10px 16px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', color: C.blue, fontSize: 14 }}>
                                {isSaved ? 'Remove Saved Message' : 'Save Message'}
                            </button>
                        )}
                        {!message.is_deleted && copyableText && (
                            <button
                                onClick={() => {
                                    navigator.clipboard?.writeText(copyableText).then(() => {
                                        if (navigator.vibrate) navigator.vibrate(10);
                                    }).catch(e => console.warn('[App] Handled exception:', e?.message || e));
                                    setShowMenu(false);
                                }}
                                style={{
                                    display: 'block',
                                    width: '100%',
                                    padding: '10px 16px',
                                    border: 'none',
                                    background: 'transparent',
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    color: C.text,
                                    fontSize: 14,
                                }}
                                onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                            >Copy Text</button>
                        )}
                        <button
                            onClick={() => {
                                onDelete(message.id, 'for_me');
                                setShowMenu(false);
                            }}
                            style={{
                                display: 'block',
                                width: '100%',
                                padding: '10px 16px',
                                border: 'none',
                                background: 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                color: C.text,
                                fontSize: 14,
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >Delete For Me</button>
                        {canEditMessage && (
                            <button
                                onClick={() => {
                                    onEdit?.(message);
                                    setShowMenu(false);
                                }}
                                style={{
                                    display: 'block',
                                    width: '100%',
                                    padding: '10px 16px',
                                    border: 'none',
                                    background: 'transparent',
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    color: C.text,
                                    fontSize: 14,
                                }}
                                onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                            >Edit Message</button>
                        )}
                        {!message.is_deleted && (
                            <button
                                onClick={() => {
                                    onForward?.(message);
                                    setShowMenu(false);
                                }}
                                style={{
                                    display: 'block',
                                    width: '100%',
                                    padding: '10px 16px',
                                    border: 'none',
                                    background: 'transparent',
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    color: C.blue,
                                    fontSize: 14,
                                }}
                                onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                            >Forward</button>
                        )}
                        {!message.is_deleted && (
                        <button
                            onClick={() => {
                                onReply?.(message);
                                setShowMenu(false);
                            }}
                            style={{
                                display: 'block',
                                width: '100%',
                                padding: '10px 16px',
                                border: 'none',
                                background: 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                color: C.textSec,
                                fontSize: 14,
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >Reply</button>
                        )}
                        {isOwn && !isFinancialDocument && !message.is_deleted && (Date.now() - new Date(message.created_at).getTime()) < 120000 && (
                        <button
                            onClick={() => {
                                onUnsend?.(message.id);
                                setShowMenu(false);
                            }}
                            style={{
                                display: 'block',
                                width: '100%',
                                padding: '10px 16px',
                                border: 'none',
                                background: 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                color: '#FF6B00',
                                fontSize: 14,
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >Unsend</button>
                        )}
                        {isOwn && !isFinancialDocument && (
                        <button
                            onClick={() => {
                                onDelete(message.id, 'for_everyone');
                                setShowMenu(false);
                            }}
                            style={{
                                display: 'block',
                                width: '100%',
                                padding: '10px 16px',
                                border: 'none',
                                background: 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                color: C.red,
                                fontSize: 14,
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >Delete For Everyone</button>
                        )}
                    </div>
                )}

                <div
                    data-user-content
                    data-media-frame={isVisualMedia ? parsedVisualMedia.kind : undefined}
                    style={{
                        padding: isInvoice || isVipOffer || isVisualMedia ? 0 : '8px 12px',
                        borderRadius: isVisualMedia ? 14 : 18,
                        background: isInvoice || isVipOffer || isVisualMedia
                            ? 'transparent'
                            : isOwn
                                ? C.ownBubble
                                : (senderIsVip ? 'linear-gradient(135deg, rgba(0, 132, 255, 0.08), rgba(0, 132, 255, 0.03))' : C.otherBubble),
                        border: isVisualMedia ? `1px solid ${C.border}` : undefined,
                        color: isOwn ? 'white' : C.text,
                        fontSize: 15,
                        lineHeight: 1.4,
                        borderBottomRightRadius: isOwn && !isLastInGroup ? 4 : (isVisualMedia ? 14 : 18),
                        borderBottomLeftRadius: !isOwn && !isLastInGroup ? 4 : (isVisualMedia ? 14 : 18),
                        wordBreak: 'break-word',
                        overflow: 'hidden',
                        ...(senderIsVip && !isOwn && !isVisualMedia ? {
                            borderLeft: '3px solid #0084FF',
                            boxShadow: '0 0 6px rgba(0, 132, 255, 0.15)',
                        } : {}),
                    }}
                >
                    {(() => {
                        const content = message.content || message.text || '';
                        const replyMatch = content.match(/^\[REPLY:([^\]]+)\]/);
                        if (replyMatch) {
                            const replyText = replyMatch[1];
                            return (
                                <div key="reply-quote" style={isVisualMedia ? {
                                    padding: '8px 10px',
                                    marginBottom: 0,
                                    borderLeft: `3px solid ${C.blue}`,
                                    borderBottom: `1px solid ${C.border}`,
                                    background: C.bg,
                                    fontSize: 12,
                                    lineHeight: 1.3,
                                    color: C.textSec,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    maxWidth: '100%',
                                } : {
                                    padding: '6px 10px',
                                    marginBottom: 6,
                                    borderLeft: `3px solid ${isOwn ? 'rgba(255,255,255,0.5)' : C.blue}`,
                                    borderRadius: '0 8px 8px 0',
                                    background: isOwn ? 'rgba(255,255,255,0.12)' : 'rgba(0,132,255,0.08)',
                                    fontSize: 12,
                                    lineHeight: 1.3,
                                    color: isOwn ? 'rgba(255,255,255,0.8)' : C.textSec,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    maxWidth: 250,
                                }}>
                                    {replyText.length > 60 ? replyText.slice(0, 60) + '...' : replyText}
                                </div>
                            );
                        }
                        return null;
                    })()}
                    {(() => {
                        let content = message.content || message.text || '';
                        content = content.replace(/^\[REPLY:[^\]]+\]\s*/, '');

                        // Union weekly square-up, delivered into the club inbox.
                        const meta = message.media_metadata || message.metadata;
                        if (message.message_type === 'invoice' && meta?.kind === 'accounting_invoice' &&
                            (meta?.accounting_verified === true || isUnverifiedCorrectionPlaceholder(meta))) {
                            return <AccountingInvoiceCard renderPaymentStatus={(id, fallback, view) => <InvoicePaymentStatus invoiceId={id} fallback={fallback} theme={C} {...view} />} meta={meta} content={content} theme={C} currentUserId={currentUserId}
                                renderRequestedPayout={(cashoutId) => <CashoutRequestActions cashoutId={cashoutId} currentUserId={currentUserId} theme={C} />} key="accounting-invoice" />;
                        }
                        if (isVipOffer) return <VipOfferCard key="vip-offer" message={message} />;
                        // 48 hour nudge and 5 day flag for unpaid invoices.
                        const reminderMeta = invoiceReminderMessageMeta(message);
                        if (reminderMeta) return <InvoiceReminderCard meta={reminderMeta} theme={C} key="invoice-reminder" />;
                        // Weekly agent statement, sent with the Monday invoice. The
                        // card reads the live statement through the authorized reader.
                        if (meta?.kind === 'agent_weekly_statement') {
                            return <AgentStatementCard meta={meta} content={content} theme={C} key="agent-statement" />;
                        }
                        // Auto-sent cashout request from the player to their agent.
                        // The card reads the live request; Accept / Cancel are
                        // authorized server-side by the cashier transitions.
                        if (meta?.kind === 'cashout_request' && meta?.event_kind === 'hold' && meta?.cashout_id) {
                            return <div key="cashout-request" style={{ background: C.card, color: C.text, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, width: 'min(320px, 65vw)', maxWidth: '100%', boxSizing: 'border-box' }}>
                                <div style={{ fontSize: 12, color: C.textSec }}>Requested Payout</div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', fontSize: 15, fontWeight: 700 }}>
                                    <span>Amount</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatChips(meta.amount)} Chips</span>
                                </div>
                                <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.5 }}>{content}</div>
                                {!isOwn && <CashoutRequestActions cashoutId={meta.cashout_id} currentUserId={currentUserId} theme={C} showDetails={false} />}
                            </div>;
                        }
                        if (message.message_type === 'invoice' && meta?.accounting_verified && meta?.kind === 'union_invoice') {
                            return <ClubStatementCard meta={meta} isOwn={isOwn} theme={C} key="club-statement" />;
                        }

                        // 2026-08-15 audit: render live co-host invites as a
                        // tappable Join card instead of raw "[LIVE_INVITE]room=…"
                        // text, so acceptance works from the message thread (not
                        // only the transient realtime toast).
                        if (isLiveInvite(content)) {
                            const joinHref = liveInviteHref(content);
                            return (
                                <div key="live-invite" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0' }}>
                                    <span style={{ fontSize: 24 }}>🎥</span>
                                    <div style={{ flex: 1 }}>
                                        <div style={{ fontWeight: 600 }}>Live CO-Host Invite</div>
                                        <div style={{ fontSize: 12, opacity: 0.8 }}>Tap To Join The Live Stream</div>
                                    </div>
                                    {!isOwn && (
                                        <a
                                            href={joinHref}
                                            onClick={(e) => { e.stopPropagation(); }}
                                            style={{
                                                marginLeft: 'auto', textDecoration: 'none',
                                                background: C.blue, color: 'white', borderRadius: 16,
                                                padding: '6px 14px', fontSize: 12, fontWeight: 600,
                                            }}
                                        >Join Live</a>
                                    )}
                                </div>
                            );
                        }

                        if (isCallReceipt(content)) {
                            const receipt = parseCallReceipt(content);
                            const legacyStr = receipt.legacy;
                            const callData = receipt.legacy ? {} : receipt;
                            const callType = callData.type || 'voice';
                            const callDuration = callData.duration || 0;
                            const callStatus = callData.status || 'completed';

                            const durationStr = callDuration > 0
                                ? (callDuration >= 60
                                    ? ` • ${Math.floor(callDuration / 60)}m ${callDuration % 60}s`
                                    : ` • ${callDuration}s`)
                                : '';

                            const icon = callStatus === 'missed' || callStatus === 'declined' || (!isOwn && callStatus === 'cancelled')
                                ? <PhoneMissed size={22} aria-hidden="true" />
                                : callType === 'video' ? <Video size={22} aria-hidden="true" /> : <Phone size={22} aria-hidden="true" />;
                            const title = callType === 'video' ? 'Video Call' : 'Voice Call';
                            // The caller writes the receipt. To the person who was called,
                            // an unanswered call the caller gave up on is a missed call.
                            const missedForMe = !isOwn && (callStatus === 'missed' || callStatus === 'cancelled');
                            const statusText = callStatus === 'completed'
                                ? 'Call Ended'
                                : missedForMe || callStatus === 'missed'
                                    ? (isOwn ? 'No Answer' : 'Missed Call')
                                    : callStatus === 'declined'
                                        ? 'Declined Call'
                                        : 'Cancelled Call';

                            return (
                                <div key="call-receipt" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0' }}>
                                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36, borderRadius: '50%', background: 'rgba(127,127,127,0.18)', flexShrink: 0 }}>{icon}</span>
                                    <div>
                                        <div style={{ fontWeight: 600 }}>{legacyStr || title}</div>
                                        <div style={{ fontSize: 12, opacity: 0.8 }}>{legacyStr ? '' : statusText}{durationStr}</div>
                                    </div>
                                    {missedForMe && onCallBack && (
                                        <button
                                            onClick={(e) => { e.stopPropagation(); onCallBack(callType); }}
                                            style={{
                                                marginLeft: 'auto',
                                                border: 'none',
                                                background: isOwn ? 'rgba(255,255,255,0.2)' : C.blue,
                                                color: isOwn ? 'white' : 'white',
                                                borderRadius: 16,
                                                padding: '6px 12px',
                                                fontSize: 12,
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                                whiteSpace: 'nowrap',
                                                flexShrink: 0,
                                            }}
                                        >Call Back</button>
                                    )}
                                </div>
                            );
                        }

                        // A removed message never renders its attachment.
                        if (message.is_deleted) {
                            return (
                                <span key="unsent-message" style={{ fontStyle: 'italic', opacity: 0.7 }}>
                                    {isOwn ? 'You unsent a message' : 'This message was unsent'}
                                </span>
                            );
                        }

                        const agentSummary = meta?.kind === 'weekly_agent_transaction_summary';
                        if (agentSummary || (meta?.kind === 'weekly_settlement_summary' && message.message_type === 'system'
                            && message.sender_id === RELIABILITY_PLATFORM_SENDER_ID)) {
                            return <WeeklySummary key="weekly-summary" content={content} agent={agentSummary} />;
                        }

                        // Photos, videos, GIFs and voice notes — current and
                        // retired payloads alike — go through the one dialect.
                        const media = parseMessageMedia(content);
                        if (media) return <MediaAttachment key="media-attachment" media={media} dimensions={mediaDimensions} isOwn={isOwn} theme={C} />;

                        // A Reliability Controller body is a list of lines. Only
                        // a message entitled to the controls keeps its breaks.
                        // Its first line is the heading, shown with the time it
                        // was sent. Actions precede the body; Delete follows it.
                        const incidentControls = reliabilityIncidentControls(message);
                        if (incidentControls) {
                            const parts = reliabilityMessageParts(content);
                            const bodyLines = parts.body ? parts.body.split('\n') : [];
                            const autoCollapsedResolved = hydrated && incidentBadge?.state === 'resolved' && !expandedIncident;
                            const longOpenClamp = hydrated && !autoCollapsedResolved && !expandedIncident && bodyLines.length > 16;
                            const visibleIncidentBody = longOpenClamp ? bodyLines.slice(0, 16).join('\n') : parts.body;
                            const earlierList = Array.isArray(earlierOccurrences) ? earlierOccurrences : [];
                            return <div key="reliability-incident-message" data-testid="reliability-incident-message" style={{ userSelect: 'text', WebkitUserSelect: 'text' }}>
                                <ReliabilityMessageHeader label={parts.label} sentAt={message.created_at || message.timestamp}
                                    statusBadge={incidentBadge} occurrenceCount={occurrenceCount} theme={C} />
                                <ReliabilityIncidentControls incidentId={incidentControls.incidentId} href={incidentControls.href}
                                    content={message.content || message.text || ''}
                                    conversationId={message.conversation_id}
                                    messageId={message.id}
                                    triageState={incidentBadge?.state || null}
                                    onTriageIncident={typeof onTriageIncident === 'function'
                                        ? async ({ incidentId: targetIncidentId, triageState }) => {
                                            const ok = await onTriageIncident({
                                                messageId: message.id,
                                                incidentId: targetIncidentId,
                                                triageState,
                                            });
                                            if (ok) {
                                                const nextBadge = triageState === 'resolved'
                                                    ? { state: 'resolved', label: 'Resolved', resolvedAt: new Date().toISOString() }
                                                    : { state: 'claimed', label: 'Claimed', resolvedAt: null };
                                                setIncidentBadge(nextBadge);
                                                onOfficialStatusChange?.(message.id, nextBadge.state);
                                            }
                                            return ok;
                                        }
                                        : null}
                                    onIncidentLoaded={(res) => {
                                        const badge = reliabilityIncidentBadge(res, message.media_metadata);
                                        setIncidentBadge(badge);
                                        if (badge) onOfficialStatusChange?.(message.id, badge.state);
                                    }}
                                    theme={C} />
                                {autoCollapsedResolved ? (
                                    <button type="button" data-testid="toggle-resolved-incident"
                                        onClick={(e) => { e.stopPropagation(); setExpandedIncident(true); }}
                                        style={{
                                            width: '100%', minHeight: 40, padding: '8px 12px', borderRadius: 10,
                                            border: `1px solid ${C.border}`, background: C.card, color: C.textSec,
                                            fontSize: 13, fontWeight: 700, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
                                        }}>
                                        Resolved Incident · Show Full Details
                                    </button>
                                ) : (
                                    <>
                                        {visibleIncidentBody && <div data-testid="reliability-incident-text" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word', userSelect: 'text', WebkitUserSelect: 'text' }}>
                                            <MessageContent content={visibleIncidentBody} isOwn={isOwn} theme={C} />
                                        </div>}
                                        {hydrated && (bodyLines.length > 16 || incidentBadge?.state === 'resolved') && (
                                            <button type="button" data-testid="toggle-incident-body"
                                                onClick={(e) => { e.stopPropagation(); setExpandedIncident(prev => !prev); }}
                                                style={{
                                                    marginTop: 8, minHeight: 38, padding: '6px 12px', borderRadius: 8,
                                                    border: `1px solid ${C.border}`, background: C.card, color: C.blue,
                                                    fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                                                }}>
                                                {expandedIncident ? 'Collapse Report' : `Show Full Report (${bodyLines.length} Lines)`}
                                            </button>
                                        )}
                                    </>
                                )}
                                {earlierList.length > 0 && (
                                    <div data-testid="incident-storm-group" style={{ marginTop: 10, paddingTop: 8, borderTop: `1px solid ${C.border}` }}>
                                        <button type="button" data-testid="toggle-earlier-incident-updates"
                                            onClick={(e) => { e.stopPropagation(); setShowEarlierUpdates(prev => !prev); }}
                                            style={{
                                                minHeight: 38, padding: '6px 10px', borderRadius: 8,
                                                border: `1px solid ${C.border}`, background: C.card, color: C.textSec,
                                                fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                                            }}>
                                            {showEarlierUpdates
                                                ? `Hide ${earlierList.length} Earlier ${earlierList.length === 1 ? 'Update' : 'Updates'}`
                                                : `${earlierList.length} Earlier ${earlierList.length === 1 ? 'Update' : 'Updates'} For This Incident`}
                                        </button>
                                        {showEarlierUpdates && (
                                            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                {earlierList.map((oldMsg) => (
                                                    <div key={oldMsg.id} style={{
                                                        padding: '8px 10px', borderRadius: 8, border: `1px solid ${C.border}`,
                                                        background: C.card, fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
                                                    }}>
                                                        <div style={{ fontWeight: 700, color: C.textSec, marginBottom: 4 }}>
                                                            {new Date(oldMsg.created_at).toLocaleString()}
                                                        </div>
                                                        <div>{(oldMsg.content || '').slice(0, 400)}</div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>;
                        }
                        const bugControls = officialBugReportControls(message);
                        if (bugControls) {
                            const parts = reliabilityMessageParts(content);
                            const parsedBug = parseOfficialBugReport(message);
                            const isResolvedBug = Boolean(bugResolvedLocal || parsedBug?.resolved);
                            const descriptionText = parsedBug ? (parsedBug.description || parts.body) : parts.body;
                            const descLines = descriptionText ? descriptionText.split('\n') : [];
                            const clampBug = hydrated && !expandedBugBody && descLines.length > 16;
                            const visibleBugDesc = clampBug ? descLines.slice(0, 16).join('\n') : descriptionText;
                            const actionControlStyle = {
                                flex: '1 1 128px', minHeight: 44, boxSizing: 'border-box', display: 'inline-flex',
                                alignItems: 'center', justifyContent: 'center', padding: '8px 12px', borderRadius: 10,
                                border: `1px solid ${C.border}`, background: C.card, color: C.blue, fontSize: 14,
                                fontWeight: 700, lineHeight: 1.2, textAlign: 'center', textDecoration: 'none',
                                cursor: 'pointer', fontFamily: 'inherit',
                            };
                            const extraBugActions = (
                                <>
                                    {parsedBug?.reporterUserId && parsedBug.reporterUserId !== currentUserId && (
                                        <a href={`/hub/messenger?compose=true&uid=${encodeURIComponent(parsedBug.reporterUserId)}`}
                                            data-testid="message-bug-reporter"
                                            onClick={(e) => e.stopPropagation()}
                                            style={actionControlStyle}>
                                            Message Reporter
                                        </a>
                                    )}
                                    {typeof onResolveBugReport === 'function' && parsedBug?.sourceTable && parsedBug?.sourceId && !isResolvedBug && (
                                        <>
                                            <button type="button" data-testid="resolve-bug-ticket"
                                                disabled={resolvingBug}
                                                onClick={async (e) => {
                                                    e.stopPropagation();
                                                    if (resolvingBug) return;
                                                    setResolvingBug(true);
                                                    try {
                                                        const ok = await onResolveBugReport({
                                                            messageId: message.id,
                                                            sourceTable: parsedBug.sourceTable,
                                                            sourceId: parsedBug.sourceId,
                                                            notifyReporter: false,
                                                        });
                                                        if (ok) {
                                                            setBugResolvedLocal(true);
                                                            onOfficialStatusChange?.(message.id, 'resolved');
                                                        }
                                                    } finally {
                                                        setResolvingBug(false);
                                                    }
                                                }}
                                                style={{ ...actionControlStyle, color: '#38bdf8', opacity: resolvingBug ? 0.65 : 1 }}>
                                                {resolvingBug ? 'Resolving...' : 'Resolve Ticket'}
                                            </button>
                                            {parsedBug.reporterUserId && parsedBug.reporterUserId !== currentUserId && (
                                                <button type="button" data-testid="resolve-notify-bug-ticket"
                                                    disabled={resolvingBug}
                                                    onClick={async (e) => {
                                                        e.stopPropagation();
                                                        if (resolvingBug) return;
                                                        setResolvingBug(true);
                                                        try {
                                                            const ok = await onResolveBugReport({
                                                                messageId: message.id,
                                                                sourceTable: parsedBug.sourceTable,
                                                                sourceId: parsedBug.sourceId,
                                                                notifyReporter: true,
                                                            });
                                                            if (ok) {
                                                                setBugResolvedLocal(true);
                                                                onOfficialStatusChange?.(message.id, 'resolved');
                                                            }
                                                        } finally {
                                                            setResolvingBug(false);
                                                        }
                                                    }}
                                                    style={{ ...actionControlStyle, color: '#38bdf8', opacity: resolvingBug ? 0.65 : 1 }}>
                                                    {resolvingBug ? 'Resolving...' : 'Resolve & Notify'}
                                                </button>
                                            )}
                                        </>
                                    )}
                                </>
                            );
                            const earlierBugs = Array.isArray(earlierOccurrences) ? earlierOccurrences : [];
                            return <div key="official-bug-report-message" data-testid="official-bug-report-message" style={{ userSelect: 'text', WebkitUserSelect: 'text' }}>
                                <ReliabilityMessageHeader label={parts.label} sentAt={message.created_at || message.timestamp}
                                    statusBadge={isResolvedBug ? { state: 'resolved', label: 'Resolved' } : { state: 'open', label: 'Open' }}
                                    occurrenceCount={occurrenceCount}
                                    theme={C} />
                                {parsedBug && (
                                    <div data-testid="official-bug-structured-summary" style={{ marginBottom: 10 }}>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                                            {parsedBug.priority && (
                                                <span style={{
                                                    padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 800,
                                                    textTransform: 'uppercase',
                                                    background: /high|critical/i.test(parsedBug.priority) ? 'rgba(239,68,68,0.16)' : 'rgba(0, 132, 255, 0.16)',
                                                    color: /high|critical/i.test(parsedBug.priority) ? '#ef4444' : '#0084FF',
                                                }}>{parsedBug.priority}</span>
                                            )}
                                            {parsedBug.reference && (
                                                <span style={{
                                                    padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700,
                                                    border: `1px solid ${C.border}`, background: C.card, color: C.textSec,
                                                }}>{parsedBug.reference}</span>
                                            )}
                                            {parsedBug.page && (
                                                <span style={{
                                                    padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600,
                                                    border: `1px solid ${C.border}`, background: C.card, color: C.textSec,
                                                    maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                                }}>{parsedBug.page}</span>
                                            )}
                                        </div>
                                        {parsedBug.subject && parsedBug.subject !== 'No Subject' && (
                                            <div data-testid="official-bug-subject" style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.35, marginBottom: 4 }}>
                                                {parsedBug.subject}
                                            </div>
                                        )}
                                        {parsedBug.reporter && (
                                            <div style={{ fontSize: 12, color: C.textSec, fontWeight: 600 }}>
                                                {`Reporter: ${parsedBug.reporter}`}
                                            </div>
                                        )}
                                    </div>
                                )}
                                <OfficialBugReportControls queueHref={bugControls.queueHref}
                                    content={message.content || message.text || ''}
                                    getHandoffText={() => formatBugReportHandoff(message)}
                                    extraActions={extraBugActions}
                                    theme={C} />
                                {visibleBugDesc && <div data-testid="official-bug-report-text" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word', userSelect: 'text', WebkitUserSelect: 'text', padding: '10px 12px', borderRadius: 10, background: C.card, border: `1px solid ${C.border}` }}>
                                    <MessageContent content={visibleBugDesc} isOwn={isOwn} theme={C} />
                                </div>}
                                {hydrated && descLines.length > 16 && (
                                    <button type="button" data-testid="toggle-bug-report-body"
                                        onClick={(e) => { e.stopPropagation(); setExpandedBugBody(prev => !prev); }}
                                        style={{
                                            marginTop: 8, minHeight: 38, padding: '6px 12px', borderRadius: 8,
                                            border: `1px solid ${C.border}`, background: C.card, color: C.blue,
                                            fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                                        }}>
                                        {expandedBugBody ? 'Collapse Report' : `Show Full Report (${descLines.length} Lines)`}
                                    </button>
                                )}
                                {parsedBug?.screenshotUrl && (
                                    <BugReportScreenshot url={parsedBug.screenshotUrl} borderColor={C.border} />
                                )}
                                {parsedBug && (parsedBug.sourceTable || parsedBug.viewport || parsedBug.buildSha || parsedBug.breadcrumbs || parsedBug.profileUrl) && (
                                    <details data-testid="official-bug-technical-details" style={{ marginTop: 10, fontSize: 12, color: C.textSec }}>
                                        <summary style={{ cursor: 'pointer', fontWeight: 700, padding: '4px 0', userSelect: 'none' }}>
                                            Technical Details
                                        </summary>
                                        <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 3, overflowWrap: 'anywhere' }}>
                                            {parsedBug.sourceTable && parsedBug.sourceId && (
                                                <div>{`Record: ${parsedBug.sourceTable} ${parsedBug.sourceId}`}</div>
                                            )}
                                            {parsedBug.reportedLabel && <div>{`Reported: ${parsedBug.reportedLabel}`}</div>}
                                            {parsedBug.buildSha && <div>{`Build: ${parsedBug.buildSha}`}</div>}
                                            {parsedBug.viewport && <div>{`Viewport: ${parsedBug.viewport}`}</div>}
                                            {parsedBug.breadcrumbs && <div>{`Breadcrumbs: ${parsedBug.breadcrumbs}`}</div>}
                                            {parsedBug.profileUrl && (
                                                <div>
                                                    <a href={parsedBug.profileUrl} onClick={(e) => e.stopPropagation()} style={{ color: C.blue, fontWeight: 600 }}>
                                                        Open Reporter Profile
                                                    </a>
                                                </div>
                                            )}
                                        </div>
                                    </details>
                                )}
                                {earlierBugs.length > 0 && (
                                    <div data-testid="bug-burst-group" style={{ marginTop: 10, paddingTop: 8, borderTop: `1px solid ${C.border}` }}>
                                        <button type="button" data-testid="toggle-earlier-bug-burst"
                                            onClick={(e) => { e.stopPropagation(); setShowEarlierBugBurst(prev => !prev); }}
                                            style={{
                                                minHeight: 38, padding: '6px 10px', borderRadius: 8,
                                                border: `1px solid ${C.border}`, background: C.card, color: C.textSec,
                                                fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                                            }}>
                                            {showEarlierBugBurst
                                                ? `Hide ${earlierBugs.length} Earlier ${earlierBugs.length === 1 ? 'Report' : 'Reports'} On This Page`
                                                : `${earlierBugs.length} Earlier ${earlierBugs.length === 1 ? 'Report' : 'Reports'} On This Page`}
                                        </button>
                                        {showEarlierBugBurst && (
                                            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                {earlierBugs.map((oldMsg) => {
                                                    const oldParsed = parseOfficialBugReport(oldMsg);
                                                    return (
                                                        <div key={oldMsg.id} style={{
                                                            padding: '8px 10px', borderRadius: 8, border: `1px solid ${C.border}`,
                                                            background: C.card, fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
                                                        }}>
                                                            <div style={{ fontWeight: 700, color: C.text, marginBottom: 2 }}>
                                                                {oldParsed?.subject || 'Bug Report'}
                                                                {oldParsed?.reference ? ` · ${oldParsed.reference}` : ''}
                                                            </div>
                                                            <div style={{ fontSize: 11, color: C.textSec, marginBottom: 4 }}>
                                                                {new Date(oldMsg.created_at).toLocaleString()}
                                                            </div>
                                                            <div>{(oldParsed?.description || oldMsg.content || '').slice(0, 360)}</div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                )}
                                <ReliabilityMessageDelete
                                    key="official-bug-report-delete"
                                    onDelete={typeof onDelete === 'function' && !String(message.id).startsWith('temp-')
                                        ? () => onDelete(message.id, 'for_me') : null}
                                    theme={C} />
                            </div>;
                        }
                        if (!isOwn && rewardCard) return rewardCard;
                        return <MessageContent key="message-content" content={content} isOwn={isOwn} theme={C} />;
                    })()}
                    {(() => {
                        let content = message.content || message.text || '';
                        content = content.replace(/^\[REPLY:[^\]]+\]\s*/, '');
                        const isOfficialPlatformMessage = typeof message.sender_id === 'string' &&
                            message.sender_id.toLowerCase() === RELIABILITY_PLATFORM_SENDER_ID;
                        if (isOfficialPlatformMessage || rewardCard || message.is_deleted || isMediaMessage(content) || isCallReceipt(content) || isLiveInvite(content)) {
                            return null;
                        }
                        const urls = content.match(URL_REGEX);
                        if (urls && urls.length > 0) {
                            return <LinkPreviewCard key="link-preview" url={urls[0]} isOwn={isOwn} theme={C} />;
                        }
                        return null;
                    })()}
                    {(() => {
                        // These official alerts are plain messages, not incident cards.
                        // Hiding one must never decide the review or resolve the alert.
                        const critical = receivedCriticalAlert(message, isOwn);
                        const controls = reliabilityIncidentControls(message);
                        if (!controls && !critical) return null;
                        return <ReliabilityMessageDelete
                            key="reliability-delete"
                            onDelete={typeof onDelete === 'function' && !String(message.id).startsWith('temp-')
                                ? () => onDelete(message.id, 'for_me') : null}
                            theme={C} />;
                    })()}
                </div>

                {status !== 'sending' && (
                    <div
                        key="desktop-actions"
                        data-message-actions
                        className="sp-message-actions"
                        style={{
                            position: 'absolute',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            [isOwn ? 'right' : 'left']: 'calc(100% + 6px)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 2,
                            padding: '2px 4px',
                            borderRadius: 16,
                            background: C.card,
                            border: `1px solid ${C.border}`,
                            boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
                            zIndex: 15,
                            opacity: showDesktopActions ? 1 : 0,
                            pointerEvents: showDesktopActions ? 'auto' : 'none',
                            transition: 'opacity 0.14s ease',
                        }}
                        onFocus={() => setRowHovered(true)}
                        onBlur={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget)) setRowHovered(false);
                        }}
                    >
                        <button
                            type="button"
                            aria-label="React To Message"
                            aria-expanded={showReactions}
                            title="React"
                            onClick={(e) => {
                                e.stopPropagation();
                                setShowMenu(false);
                                setShowReactions(prev => !prev);
                            }}
                            style={{
                                width: 28,
                                height: 28,
                                borderRadius: '50%',
                                border: 'none',
                                background: showReactions ? C.hoverBg : 'transparent',
                                color: C.textSec,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 15,
                                padding: 0,
                            }}
                        >☺</button>
                        {!message.is_deleted && onReply && (
                            <button
                                type="button"
                                aria-label="Reply To Message"
                                title="Reply"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setShowReactions(false);
                                    setShowMenu(false);
                                    onReply(message);
                                }}
                                style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: '50%',
                                    border: 'none',
                                    background: 'transparent',
                                    color: C.textSec,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: 15,
                                    padding: 0,
                                }}
                            >↩</button>
                        )}
                        <button
                            type="button"
                            aria-label="More Message Actions"
                            aria-expanded={showMenu}
                            title="More"
                            onClick={(e) => {
                                e.stopPropagation();
                                setShowReactions(false);
                                setShowMenu(prev => !prev);
                            }}
                            style={{
                                width: 28,
                                height: 28,
                                borderRadius: '50%',
                                border: 'none',
                                background: showMenu ? C.hoverBg : 'transparent',
                                color: C.textSec,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 15,
                                padding: 0,
                            }}
                        >⋯</button>
                    </div>
                )}

                {reactions.length > 0 && (
                    <div key="reactions-bar" style={{
                        position: 'absolute',
                        bottom: -12,
                        [isOwn ? 'left' : 'right']: 10,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        zIndex: 2,
                    }}>
                        {Object.entries(groupedReactions || {}).map(([emoji, count]) => {
                            const reacted = hasUserReacted(reactions, emoji, currentUserId);
                            return (
                                <button
                                    key={emoji}
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleReaction(emoji);
                                    }}
                                    aria-pressed={reacted}
                                    aria-label={reacted ? `Remove ${emoji} Reaction` : `Add ${emoji} Reaction`}
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 3,
                                        background: reacted ? 'rgba(0, 132, 255, 0.16)' : C.card,
                                        border: `1px solid ${reacted ? C.blue : C.border}`,
                                        borderRadius: 12,
                                        padding: '2px 6px',
                                        boxShadow: '0 1px 4px rgba(0,0,0,0.12)',
                                        fontSize: 12,
                                        lineHeight: 1.2,
                                        color: reacted ? C.blue : C.text,
                                        cursor: 'pointer',
                                    }}
                                >
                                    <span>{emoji}</span>
                                    {count > 1 && (
                                        <span style={{ fontSize: 10, fontWeight: reacted ? 700 : 500, color: reacted ? C.blue : C.textSec }}>
                                            {count}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {showTime && (
                <span key="time-footer" style={{
                    fontSize: 11,
                    color: C.textSec,
                    whiteSpace: 'nowrap',
                    alignSelf: 'center',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                }}>
                    {message.is_edited && !message.is_deleted && <span key="edited-marker" style={{ fontStyle: 'italic', opacity: 0.7 }}>Edited · </span>}
                    <span key="message-time">{formatMessageTime(message.created_at || message.timestamp)}</span>
                    <MessageStatusIcon isOwn={isOwn} status={status} message={message} onRetry={onRetry} />
                </span>
            )}
        </div>
    );
}

MessageBubble.displayName = 'MessageBubble';
