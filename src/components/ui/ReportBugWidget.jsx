import React, { useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getAccessToken } from '../../lib/authUtils';

const FOCUSABLE = 'a[href], button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex="-1"])';

// ─── Priority config ───────────────────────────────────────────────────────
const PRIORITIES = [
    { key: 'low',    label: 'Low',    color: '#00d4ff', bg: 'rgba(0,212,255,0.12)',    border: 'rgba(0,212,255,0.3)',   desc: 'Minor Issue, Cosmetic' },
    { key: 'medium', label: 'Medium', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)',   border: 'rgba(59,130,246,0.3)',  desc: 'Feature Broken But Workaround Exists' },
    { key: 'high',   label: 'High',   color: '#e5e7eb', bg: 'rgba(229,231,235,0.12)',    border: 'rgba(229,231,235,0.3)',   desc: 'Blocking - Can\'t Use The App' },
];

// ─── Category quick-picks ──────────────────────────────────────────────────
const CATEGORIES = [
    'Login / Auth',
    'Messenger',
    'Live Streaming',
    'Diamonds / Payments',
    'Poker Training',
    'Club Commander',
    'Notifications',
    'UI / Display',
    'Performance',
    'Other',
];

// Global counter for unique per-instance button IDs (SSR-safe — only incremented on client)
let _widgetCounter = 0;

export default function ReportBugWidget({ contextPath, theme = 'dark', instanceId, onOpenChange }) {
    const isLight = theme === 'light';
    // Unique button ID per instance — eliminates duplicate DOM ID when
    // both HamburgerMenu and GlobalReportBugButton render on the same page.
    const idRef = useRef(null);
    if (!idRef.current) {
        idRef.current = instanceId
            ? `report-bug-btn-${instanceId}`
            : `report-bug-btn-${++_widgetCounter}`;
    }
    const btnId = idRef.current;

    const [open, setOpen]               = useState(false);
    const [subject, setSubject]         = useState('');
    const [category, setCategory]       = useState('');
    const [priority, setPriority]       = useState('medium');
    const [description, setDescription] = useState('');
    const [screenshotDataUrl, setScreenshotDataUrl] = useState('');
    const [screenshotName, setScreenshotName] = useState('');
    const [screenshotError, setScreenshotError] = useState('');
    const [submitting, setSubmitting]   = useState(false);
    const [result, setResult]           = useState(null); // { success, ticketId } | null
    const [portalReady, setPortalReady] = useState(false);
    const triggerRef = useRef(null);
    const dialogRef = useRef(null);
    const closeRef = useRef(null);
    const fileInputRef = useRef(null);

    useEffect(() => setPortalReady(true), []);

    useEffect(() => {
        onOpenChange?.(open);
        return () => {
            if (open) onOpenChange?.(false);
        };
    }, [open, onOpenChange]);

    const currentPage = contextPath || (typeof window !== 'undefined' ? window.location.pathname : 'unknown');

    const reset = useCallback(() => {
        setSubject('');
        setCategory('');
        setPriority('medium');
        setDescription('');
        setScreenshotDataUrl('');
        setScreenshotName('');
        setScreenshotError('');
        setResult(null);
    }, []);

    const handleClose = useCallback(() => {
        onOpenChange?.(false);
        setOpen(false);
        setTimeout(reset, 300);
    }, [onOpenChange, reset]);

    useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined;
        const previousFocus = document.activeElement;
        const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 0);
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                handleClose();
                return;
            }
            if (event.key !== 'Tab' || !dialogRef.current) return;
            const controls = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE))
                .filter((element) => element.offsetParent !== null);
            if (!controls.length) return;
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown, true);
        return () => {
            window.clearTimeout(focusTimer);
            document.removeEventListener('keydown', onKeyDown, true);
            // Parent drawer inertness is controlled by a React state update.
            // Wait through the next commit before returning focus to its trigger.
            window.requestAnimationFrame(() => {
                window.requestAnimationFrame(() => {
                    const target = triggerRef.current?.isConnected ? triggerRef.current : previousFocus;
                    target?.focus?.();
                });
            });
        };
    }, [open, handleClose]);

    // Listen for openBugReport() dispatch — open ONLY if this instance is visible.
    // This correctly skips the hidden widget inside a closed HamburgerMenu drawer.
    useEffect(() => {
        const handler = () => {
            const el = document.getElementById(btnId);
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const cs = window.getComputedStyle(el);
            const visible = rect.width > 0 && rect.height > 0
                && cs.visibility !== 'hidden' && cs.display !== 'none';
            if (visible) setOpen(true);
        };
        window.addEventListener('smarter:open-bug-report', handler);
        return () => window.removeEventListener('smarter:open-bug-report', handler);
    }, [btnId]);

    const handleCategoryPick = (cat) => {
        setCategory(cat);
        // Pre-fill subject if empty
        if (!subject) setSubject(cat.replace(/^[^ ]+ /, '') + ' Issue');
    };

    const handleScreenshotPick = (event) => {
        const picked = event.target?.files?.[0];
        if (event.target) event.target.value = '';
        if (!picked) return;
        if (!/^image\/(?:png|jpeg|jpg|webp|heic|heif)$/i.test(picked.type || '') && !/\.(?:png|jpe?g|webp)$/i.test(picked.name || '')) {
            setScreenshotError('Select A PNG, JPEG, Or WebP Screenshot.');
            return;
        }
        setScreenshotError('');
        const objectUrl = URL.createObjectURL(picked);
        const img = new Image();
        img.onload = () => {
            try {
                const maxDim = 960;
                const scale = Math.max(img.naturalWidth, img.naturalHeight) > maxDim
                    ? maxDim / Math.max(img.naturalWidth, img.naturalHeight)
                    : 1;
                const w = Math.max(1, Math.round(img.naturalWidth * scale));
                const h = Math.max(1, Math.round(img.naturalHeight * scale));
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('Canvas Unavailable');
                ctx.drawImage(img, 0, 0, w, h);
                const encoded = canvas.toDataURL('image/jpeg', 0.78);
                canvas.width = 0;
                canvas.height = 0;
                if (encoded.length > 340000) {
                    setScreenshotError('Screenshot Is Too Large. Try Cropping It.');
                    return;
                }
                setScreenshotDataUrl(encoded);
                setScreenshotName(picked.name || 'screenshot.jpg');
            } catch {
                setScreenshotError('Could Not Prepare Screenshot.');
            } finally {
                URL.revokeObjectURL(objectUrl);
            }
        };
        img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            setScreenshotError('Could Not Read Screenshot Image.');
        };
        img.src = objectUrl;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!subject.trim() || !description.trim()) return;
        setSubmitting(true);
        try {
            const token = typeof getAccessToken === 'function' ? getAccessToken() : null;
            const viewport = typeof window !== 'undefined'
                ? `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio || 1}x`
                : '';
            const buildSha = (process.env.BUILD_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || '').slice(0, 12);
            const fullRoute = typeof window !== 'undefined'
                ? `${window.location.pathname}${window.location.search || ''}`
                : currentPage;
            const resp = await fetch('/api/live-help/report-bug', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    subject:     `${category ? category + ' - ' : ''}${subject.trim()}`,
                    description: description.trim(),
                    priority,
                    currentPage: contextPath || fullRoute,
                    userAgent:   typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
                    ...(viewport ? { viewport } : {}),
                    ...(buildSha ? { buildSha } : {}),
                    ...(screenshotDataUrl ? { screenshotDataUrl } : {}),
                }),
            });
            const data = await resp.json();
            setResult({ success: data.success, ticketId: data.ticketId });
        } catch (err) {
            setResult({ success: false });
        } finally {
            setSubmitting(false);
        }
    };

    const selectedPriority = PRIORITIES.find(p => p.key === priority) || PRIORITIES[1];

    return (
        <>
            {/* Trigger Button */}
            <button
                ref={triggerRef}
                type="button"
                id={btnId}
                onClick={() => setOpen(true)}
                style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    width: '100%', minHeight: 44, padding: '11px 16px', borderRadius: 10,
                    background: isLight ? 'transparent' : 'rgba(255,255,255,0.08)',
                    border: isLight ? '1px solid rgba(0,132,255,0.35)' : '1px solid rgba(255,255,255,0.25)',
                    color: isLight ? '#0084FF' : '#e5e7eb',
                    fontSize: 14, fontWeight: 600, cursor: 'pointer',
                    transition: 'all 0.2s', fontFamily: 'inherit',
                }}
                onMouseEnter={e => {
                    if (isLight) {
                        e.currentTarget.style.background = 'rgba(0,132,255,0.08)';
                        e.currentTarget.style.borderColor = 'rgba(0,132,255,0.6)';
                    } else {
                        e.currentTarget.style.background = 'rgba(255,255,255,0.15)';
                        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.45)';
                    }
                }}
                onMouseLeave={e => {
                    if (isLight) {
                        e.currentTarget.style.background = 'transparent';
                        e.currentTarget.style.borderColor = 'rgba(0,132,255,0.35)';
                    } else {
                        e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.25)';
                    }
                }}
            >
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                Report A Bug
            </button>

            {/* Modal Overlay */}
            {open && portalReady && createPortal((
                <div
                    data-world-command-child-overlay="true"
                    onClick={handleClose}
                    style={{
                        position: 'fixed', inset: 0, zIndex: 99999,
                        background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        padding: 'max(16px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) max(16px, env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px))',
                        animation: 'rbw-fadeIn 0.15s ease-out', overflowY: 'auto',
                    }}
                >
                    <div
                        ref={dialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={`${btnId}-title`}
                        data-world-command-child-dialog="true"
                        onClick={e => e.stopPropagation()}
                        style={{
                            background: 'linear-gradient(160deg, #181c2a 0%, #0d1117 100%)',
                            border: '1px solid rgba(255,255,255,0.2)',
                            borderRadius: 18, padding: 0,
                            maxWidth: 420, width: '100%',
                            maxHeight: 'calc(100dvh - 32px)',
                            boxShadow: '0 24px 80px rgba(0,0,0,0.6)',
                            animation: 'rbw-slideUp 0.2s ease-out',
                            overflowX: 'hidden', overflowY: 'auto', overscrollBehavior: 'contain',
                        }}
                    >
                        {/* ── Header ── */}
                        <div style={{
                            padding: '18px 20px 16px',
                            borderBottom: '1px solid rgba(255,255,255,0.06)',
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <div style={{
                                    width: 34, height: 34, borderRadius: 10,
                                    background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                }}>
                                    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#e5e7eb" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                                    </svg>
                                </div>
                                <div>
                                    <div id={`${btnId}-title`} style={{ fontWeight: 700, fontSize: 15, color: '#fff' }}>Report A Bug</div>
                                    <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 1 }}>Goes Directly To Support</div>
                                </div>
                            </div>
                            <button
                                ref={closeRef}
                                type="button"
                                aria-label="Close Bug Report"
                                onClick={handleClose}
                                style={{ width: 44, height: 44, background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.35)', fontSize: 22, lineHeight: 1, padding: 0, borderRadius: 6, fontFamily: 'inherit' }}
                                onMouseEnter={e => e.currentTarget.style.color = 'rgba(255,255,255,0.7)'}
                                onMouseLeave={e => e.currentTarget.style.color = 'rgba(255,255,255,0.35)'}
                            >×</button>
                        </div>

                        {/* ── Success State ── */}
                        {result?.success ? (
                            <div style={{ padding: '36px 24px', textAlign: 'center' }}>
                                <div style={{ fontWeight: 700, fontSize: 17, color: '#fff', marginBottom: 8 }}>Report Sent!</div>
                                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.55)', lineHeight: 1.6, marginBottom: 4 }}>
                                    Our Team Has Been Notified And Will Look Into It.
                                </div>
                                {result.ticketId && (
                                    <div style={{
                                        display: 'inline-block', marginTop: 12,
                                        background: 'rgba(0,212,255,0.08)', border: '1px solid rgba(0,212,255,0.2)',
                                        borderRadius: 8, padding: '6px 14px',
                                        fontSize: 12, color: '#00d4ff', fontFamily: 'monospace',
                                    }}>
                                        Ticket #{`BUG-${result.ticketId.substring(0, 8).toUpperCase()}`}
                                    </div>
                                )}
                                <button
                                    type="button"
                                    onClick={handleClose}
                                    style={{
                                        marginTop: 24, width: '100%', minHeight: 44, padding: '11px',
                                        borderRadius: 10, border: 'none', background: 'rgba(255,255,255,0.08)',
                                        color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                                    }}
                                >
                                    Close
                                </button>
                            </div>
                        ) : result?.success === false ? (
                            /* ── Error State ── */
                            <div style={{ padding: '36px 24px', textAlign: 'center' }}>
                                <div style={{ fontWeight: 700, fontSize: 17, color: '#fff', marginBottom: 8 }}>Submission Failed</div>
                                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.55)', lineHeight: 1.6 }}>
                                    Please Email <a href="mailto:support@smarter.poker" style={{ color: '#3b82f6' }}>Support@Smarter.Poker</a> Directly.
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setResult(null)}
                                    style={{
                                        marginTop: 20, minHeight: 44, padding: '10px 24px',
                                        borderRadius: 10, border: 'none', background: 'rgba(255,255,255,0.15)',
                                        color: '#e5e7eb', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                                    }}
                                >
                                    Try Again
                                </button>
                            </div>
                        ) : (
                            /* ── Form ── */
                            <form onSubmit={handleSubmit} style={{ padding: '18px 20px 20px' }}>

                                {/* Category Quick-Picks */}
                                <div style={{ marginBottom: 16 }}>
                                    <div style={{ fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 8 }}>
                                        Category
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                        {CATEGORIES.map(cat => (
                                            <button
                                                key={cat}
                                                type="button"
                                                onClick={() => handleCategoryPick(cat)}
                                                style={{
                                                    minHeight: 44, padding: '8px 12px', borderRadius: 20, fontSize: 12, fontWeight: 500,
                                                    cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s',
                                                    background: category === cat ? 'rgba(0,212,255,0.2)' : 'rgba(255,255,255,0.05)',
                                                    border: category === cat ? '1px solid rgba(0,212,255,0.5)' : '1px solid rgba(255,255,255,0.08)',
                                                    color: category === cat ? '#00d4ff' : 'rgba(255,255,255,0.55)',
                                                }}
                                            >
                                                {cat}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Subject */}
                                <div style={{ marginBottom: 14 }}>
                                    <div style={{ fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 6 }}>
                                        Subject <span style={{ color: '#00d4ff' }}>*</span>
                                    </div>
                                    <input
                                        type="text"
                                        value={subject}
                                        onChange={e => setSubject(e.target.value)}
                                        placeholder="Brief Description Of The Issue..."
                                        maxLength={120}
                                        required
                                        aria-label="Bug Report Subject"
                                        style={{
                                            width: '100%', minHeight: 44, padding: '10px 12px', borderRadius: 10, fontSize: 16,
                                            background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
                                            color: '#fff', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box',
                                            transition: 'border-color 0.2s',
                                        }}
                                        onFocus={e => e.target.style.borderColor = 'rgba(0,212,255,0.5)'}
                                        onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,0.1)'}
                                    />
                                </div>

                                {/* Priority */}
                                <div style={{ marginBottom: 14 }}>
                                    <div style={{ fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 8 }}>
                                        Priority
                                    </div>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        {PRIORITIES.map(p => (
                                            <button
                                                key={p.key}
                                                type="button"
                                                onClick={() => setPriority(p.key)}
                                                aria-pressed={priority === p.key}
                                                style={{
                                                    flex: 1, minHeight: 44, padding: '8px 6px', borderRadius: 10, fontSize: 13,
                                                    fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                                                    transition: 'all 0.15s', textAlign: 'center',
                                                    background: priority === p.key ? p.bg : 'rgba(255,255,255,0.04)',
                                                    border: `1px solid ${priority === p.key ? p.border : 'rgba(255,255,255,0.08)'}`,
                                                    color: priority === p.key ? p.color : 'rgba(255,255,255,0.4)',
                                                }}
                                            >
                                                {p.label}
                                            </button>
                                        ))}
                                    </div>
                                    <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.3)', marginTop: 5 }}>
                                        {selectedPriority.desc}
                                    </div>
                                </div>

                                {/* Description */}
                                <div style={{ marginBottom: 16 }}>
                                    <div style={{ fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 6 }}>
                                        What Happened? <span style={{ color: '#00d4ff' }}>*</span>
                                    </div>
                                    <textarea
                                        value={description}
                                        onChange={e => setDescription(e.target.value)}
                                        placeholder="Describe The Bug. What Were You Doing When It Happened? What Did You Expect Vs What Occurred?"
                                        required
                                        rows={4}
                                        maxLength={2000}
                                        aria-label="What Happened"
                                        style={{
                                            width: '100%', padding: '10px 12px', borderRadius: 10, fontSize: 16,
                                            background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
                                            color: '#fff', outline: 'none', fontFamily: 'inherit', resize: 'vertical',
                                            lineHeight: 1.6, boxSizing: 'border-box', minHeight: 96,
                                            transition: 'border-color 0.2s',
                                        }}
                                        onFocus={e => e.target.style.borderColor = 'rgba(0,212,255,0.5)'}
                                        onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,0.1)'}
                                    />
                                    <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.2)', textAlign: 'right', marginTop: 3 }}>
                                        {description.length}/2000
                                    </div>
                                </div>

                                {/* Optional Screenshot Attachment */}
                                <div style={{ marginBottom: 14 }}>
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp"
                                        hidden
                                        onChange={handleScreenshotPick}
                                    />
                                    {screenshotDataUrl ? (
                                        <div style={{
                                            display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px',
                                            borderRadius: 10, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)',
                                        }}>
                                            <img src={screenshotDataUrl} alt="Attached Screenshot" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 6 }} />
                                            <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: '#e5e7eb', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {screenshotName || 'Screenshot Attached'}
                                            </div>
                                            <button type="button" onClick={() => { setScreenshotDataUrl(''); setScreenshotName(''); }}
                                                style={{ minHeight: 36, padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.4)', background: 'transparent', color: '#fca5a5', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                                                Remove
                                            </button>
                                        </div>
                                    ) : (
                                        <button type="button" onClick={() => fileInputRef.current?.click()}
                                            style={{
                                                width: '100%', minHeight: 42, padding: '8px 12px', borderRadius: 10,
                                                border: '1px dashed rgba(255,255,255,0.22)', background: 'rgba(255,255,255,0.03)',
                                                color: '#cbd5e1', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                                            }}>
                                            Attach Screenshot (Optional)
                                        </button>
                                    )}
                                    {screenshotError && (
                                        <div role="alert" style={{ fontSize: 12, color: '#fca5a5', marginTop: 4 }}>{screenshotError}</div>
                                    )}
                                </div>

                                {/* Auto-captured context notice */}
                                <div style={{
                                    display: 'flex', alignItems: 'center', gap: 6, marginBottom: 16,
                                    padding: '8px 12px', borderRadius: 8,
                                    background: 'rgba(0,212,255,0.05)', border: '1px solid rgba(0,212,255,0.1)',
                                }}>
                                    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#00d4ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                                    </svg>
                                    <span style={{ fontSize: 12, color: 'rgba(0,212,255,0.7)' }}>
                                        Page URL And Device Info Will Be Included Automatically
                                    </span>
                                </div>

                                {/* Submit */}
                                <button
                                    type="submit"
                                    disabled={submitting || !subject.trim() || !description.trim()}
                                    style={{
                                        width: '100%', minHeight: 44, padding: '12px',
                                        borderRadius: 12, border: 'none',
                                        background: (submitting || !subject.trim() || !description.trim())
                                            ? 'rgba(255,255,255,0.08)'
                                            : 'linear-gradient(135deg, #00d4ff 0%, #3b82f6 100%)',
                                        color: (submitting || !subject.trim() || !description.trim())
                                            ? 'rgba(255,255,255,0.3)'
                                            : '#fff',
                                        fontSize: 15, fontWeight: 700, cursor: (submitting || !subject.trim() || !description.trim()) ? 'not-allowed' : 'pointer',
                                        fontFamily: 'inherit', transition: 'all 0.2s',
                                        boxShadow: (submitting || !subject.trim() || !description.trim()) ? 'none' : '0 4px 20px rgba(0,212,255,0.35)',
                                    }}
                                >
                                    {submitting ? (
                                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ animation: 'rbw-spin 0.8s linear infinite' }}>
                                                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                                            </svg>
                                            Sending…
                                        </span>
                                    ) : 'Send Bug Report'}
                                </button>
                            </form>
                        )}
                    </div>
                </div>
            ), document.body)}

            <style dangerouslySetInnerHTML={{ __html: `
                @keyframes rbw-fadeIn  { from { opacity: 0 } to { opacity: 1 } }
                @keyframes rbw-slideUp { from { opacity: 0; transform: translateY(20px) scale(0.97) } to { opacity: 1; transform: translateY(0) scale(1) } }
                @keyframes rbw-spin    { to { transform: rotate(360deg) } }
                @media (prefers-reduced-motion: reduce) {
                    [data-world-command-child-overlay="true"],
                    [data-world-command-child-dialog="true"],
                    [data-world-command-child-dialog="true"] * {
                        animation: none !important;
                        transition: none !important;
                    }
                }
            ` }} />
        </>
    );
}

// ─── Public API — dispatches a custom event so the VISIBLE instance opens ───
// Safe regardless of how many ReportBugWidget instances are mounted.
// The visibility check in each useEffect handler ensures only the visible
// floating button responds (not the hidden one inside a closed HamburgerMenu).
export function openBugMessenger() {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smarter:open-bug-report'));
    }
}
export { openBugMessenger as openBugReport };
