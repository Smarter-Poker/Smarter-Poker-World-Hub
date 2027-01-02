/**
 * 🔒 EXTERNAL LINK MODAL — Global Containment System
 * src/components/ui/ExternalLinkModal.jsx
 * 
 * NEVER navigate away from smarter.poker. All external links open in this modal.
 */

import React, { useState, useEffect } from 'react';
export { ExternalLinkProvider, useExternalLink } from './ExternalLinkContext';

// ═══════════════════════════════════════════════════════════════════════════
// 📺 EXTERNAL LINK MODAL COMPONENT
// Iframe first, if blocked show internal message with Copy Link - NO external popups
// ═══════════════════════════════════════════════════════════════════════════

function ExternalLinkModal({ url, title, onClose }) {
    const [loading, setLoading] = useState(true);
    const [blocked, setBlocked] = useState(false);
    const [copied, setCopied] = useState(false);

    // Detect YouTube URLs and extract video ID
    const youtubeVideoId = (() => {
        if (!url) return null;
        try {
            const shortsMatch = url.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]+)/);
            if (shortsMatch) return shortsMatch[1];
            const watchMatch = url.match(/youtube\.com\/watch\?v=([a-zA-Z0-9_-]+)/);
            if (watchMatch) return watchMatch[1];
            const shortMatch = url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/);
            if (shortMatch) return shortMatch[1];
            const embedMatch = url.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]+)/);
            if (embedMatch) return embedMatch[1];
        } catch (e) { console.warn('[App] Handled exception:', e); }
        return null;
    })();

    const isYouTube = !!youtubeVideoId;

    // The 3-second auto-blocked timer was needed when we iframed external URLs directly
    // (they silently reject with X-Frame-Options and the iframe never fires onLoad).
    // Now that all non-YouTube content goes through /api/proxy which always returns HTTP 200,
    // the iframe WILL fire onLoad — the timer is no longer needed and would prematurely
    // show "blocked" for valid articles. onLoad/onError on the iframe drive state now.
    // Keep a 15-second safety-net for proxy timeouts (proxy has a 7s upstream timeout
    // + retries, so total server time can reach ~15s before responding).
    useEffect(() => {
        if (isYouTube) return;
        const safetyNet = setTimeout(() => {
            setLoading(false);
            setBlocked(true);
        }, 15000); // 15s — matches proxy server-side timeout window
        return () => clearTimeout(safetyNet);
    }, [url, isYouTube]);

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (err) { console.warn('[App] Handled exception:', err?.message || err); }
    };

    return (
        <div style={styles.overlay} onClick={onClose}>
            <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
                {/* Header */}
                <div style={styles.header}>
                    <div style={styles.headerLeft}>
                        <span style={styles.lockIcon}>{isYouTube ? '▶' : '🔒'}</span>
                        <div style={styles.headerInfo}>
                            <span style={styles.title}>{title}</span>
                            <span style={styles.url}>{isYouTube ? 'YouTube' : url}</span>
                        </div>
                    </div>
                    <div style={styles.headerActions}>
                        {!isYouTube && (
                            <button onClick={copyLink} style={styles.copyBtn}>
                                {copied ? '✓ Copied!' : '📋 Copy Link'}
                            </button>
                        )}
                        <button onClick={onClose} style={styles.closeBtn} aria-label="Close" className="sp-icon-btn">✕</button>
                    </div>
                </div>

                {/* Content */}
                <div style={{
                    ...styles.content,
                    background: isYouTube ? '#000' : '#fff',
                }}>
                    {/* Loading state */}
                    {loading && (
                        <div style={{
                            ...styles.loader,
                            color: isYouTube ? '#fff' : '#0a1628',
                        }}>
                            <div style={styles.spinner} />
                            <span>{isYouTube ? 'Loading video...' : 'Loading content...'}</span>
                        </div>
                    )}

                    {/* Blocked state - only for non-YouTube */}
                    {blocked && !isYouTube && (
                        <div style={styles.blockedState}>
                            <span style={styles.blockedIcon}>🔐</span>
                            <h3 style={styles.blockedTitle}>Content Preview Unavailable</h3>
                            <p style={styles.blockedText}>
                                This Website Doesn't Allow Embedding.
                                <br />
                                Copy The Link To View It In Your Browser.
                            </p>
                            <button onClick={copyLink} style={styles.openBtn}>
                                {copied ? '✓ Link Copied!' : '📋 Copy Link to Clipboard'}
                            </button>
                            <div style={styles.urlDisplay}>
                                <code style={styles.urlCode}>{url}</code>
                            </div>
                        </div>
                    )}

                    {/* YouTube Embed — uses official YouTube embed, always works */}
                    {isYouTube ? (
                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: '100%',
                            height: '100%',
                        }}>
                            <iframe
                                src={`https://www.youtube.com/embed/${youtubeVideoId}?autoplay=1&rel=0&modestbranding=1`}
                                style={{
                                    width: '100%',
                                    height: '100%',
                                    border: 'none',
                                    opacity: loading ? 0 : 1,
                                    transition: 'opacity 0.3s ease',
                                }}
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                allowFullScreen
                                onLoad={() => setLoading(false)}
                                onError={() => {
                                    setLoading(false);
                                    setBlocked(true);
                                }}
                                title={title}
                            />
                        </div>
                    ) : (
                        /* Regular article iframe — served through our proxy (same as ArticleReaderModal)
                           so blocked news/sports domains (ESPN, PokerNews, SI, etc.) load correctly. */
                        !blocked && (
                            <iframe
                                src={`/api/proxy?url=${encodeURIComponent(url)}`}
                                style={{
                                    ...styles.iframe,
                                    opacity: loading ? 0 : 1
                                }}
                                referrerPolicy="origin-when-cross-origin"
                                title={title}
                                onLoad={() => setLoading(false)}
                                onError={() => {
                                    setLoading(false);
                                    setBlocked(true);
                                }}
                            />
                        )
                    )}
                </div>

                {/* Footer */}
                <div style={styles.footer}>
                    <span style={styles.footerText}>
                        🛡️ You're Still On Smarter.Poker - You Never Left!
                    </span>
                </div>
            </div>

            <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
        </div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// 🎨 STYLES
// ═══════════════════════════════════════════════════════════════════════════

const styles = {
    overlay: {
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0, 0, 0, 0.85)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 999999,
        animation: 'fadeIn 0.2s ease-out',
    },
    modal: {
        width: '100vw',
        height: '100dvh',
        maxWidth: 'none',
        background: '#0a1628',
        borderRadius: 0,
        border: 'none',
        boxShadow: 'none',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
    },
    header: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '12px 16px',
        // Below the status bar so the X is reachable on a phone (mobile phase 0b).
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)',
        background: 'rgba(0, 212, 255, 0.1)',
        borderBottom: '1px solid rgba(0, 212, 255, 0.2)',
    },
    headerLeft: {
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flex: 1,
        minWidth: 0,
    },
    lockIcon: {
        fontSize: 20,
    },
    headerInfo: {
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        minWidth: 0,
    },
    title: {
        color: '#fff',
        fontWeight: 600,
        fontSize: 14,
    },
    url: {
        color: 'rgba(255, 255, 255, 0.5)',
        fontSize: 11,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: 400,
    },
    headerActions: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
    },
    newTabBtn: {
        padding: '6px 12px',
        background: 'rgba(0, 212, 255, 0.2)',
        border: '1px solid rgba(0, 212, 255, 0.3)',
        borderRadius: 6,
        color: '#00D4FF',
        fontSize: 12,
        fontWeight: 500,
        cursor: 'pointer',
    },
    copyBtn: {
        padding: '6px 12px',
        background: 'rgba(116, 223, 255, 0.2)',
        border: '1px solid rgba(116, 223, 255, 0.3)',
        borderRadius: 6,
        color: '#74dfff',
        fontSize: 12,
        fontWeight: 500,
        cursor: 'pointer',
    },
    closeBtn: {
        width: 44,
        height: 44,
        minWidth: 44,
        minHeight: 44,
        touchAction: 'manipulation',
        WebkitTapHighlightColor: 'transparent',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(255, 71, 87, 0.2)',
        border: '1px solid rgba(255, 71, 87, 0.3)',
        borderRadius: 6,
        color: '#ff4757',
        fontSize: 16,
        cursor: 'pointer',
    },
    content: {
        flex: 1,
        position: 'relative',
        background: '#fff',
    },
    iframe: {
        width: '100%',
        height: '100%',
        border: 'none',
        transition: 'opacity 0.3s ease',
    },
    loader: {
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 16,
        color: '#0a1628',
    },
    spinner: {
        width: 40,
        height: 40,
        border: '3px solid rgba(0, 212, 255, 0.2)',
        borderTopColor: '#00D4FF',
        borderRadius: '50%',
        animation: 'spin 1s linear infinite',
    },
    loaderHint: {
        fontSize: 12,
        opacity: 0.6,
        marginTop: -8,
    },
    errorState: {
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        textAlign: 'center',
        color: '#0a1628',
        padding: 40,
    },
    blockedState: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        color: '#0a1628',
        padding: 40,
        background: '#fff',
        zIndex: 10,
    },
    blockedIcon: {
        fontSize: 48,
        display: 'block',
        marginBottom: 16,
    },
    blockedTitle: {
        margin: '0 0 8px 0',
        fontSize: 20,
        fontWeight: 600,
    },
    blockedText: {
        margin: '0 0 20px 0',
        opacity: 0.7,
    },
    openBtn: {
        padding: '14px 28px',
        background: '#00D4FF',
        border: 'none',
        borderRadius: 8,
        color: '#0a1628',
        fontSize: 16,
        fontWeight: 600,
        cursor: 'pointer',
    },
    urlDisplay: {
        marginTop: 20,
        padding: 12,
        background: 'rgba(0, 0, 0, 0.1)',
        borderRadius: 8,
        maxWidth: 500,
        wordBreak: 'break-all',
    },
    urlCode: {
        fontSize: 11,
        color: '#666',
        fontFamily: 'monospace',
    },
    errorIcon: {
        fontSize: 48,
    },
    errorBtn: {
        marginTop: 16,
        padding: '12px 24px',
        background: '#00D4FF',
        border: 'none',
        borderRadius: 8,
        color: '#0a1628',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    footer: {
        padding: '8px 16px',
        background: 'rgba(116, 223, 255, 0.1)',
        borderTop: '1px solid rgba(116, 223, 255, 0.2)',
        textAlign: 'center',
    },
    footerText: {
        color: '#74dfff',
        fontSize: 12,
        fontWeight: 500,
    },
};

export default ExternalLinkModal;
