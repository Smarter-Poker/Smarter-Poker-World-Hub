/**
 * ╔═══════════════════════════════════════════════════════════════════════════╗
 * ║  🚨 PROTECTED FILE - DO NOT MODIFY WITHOUT READING SKILL FILE 🚨          ║
 * ╠═══════════════════════════════════════════════════════════════════════════╣
 * ║  SKILL: .agent/skills/in-app-article-reader/SKILL.md                     ║
 * ║  TEST:  node scripts/test-article-reader.js                              ║
 * ║  WORKFLOW: /social-feed-protection                                       ║
 * ╠═══════════════════════════════════════════════════════════════════════════╣
 * ║  ArticleReaderModal - In-app article viewer                              ║
 * ║  Opens articles inside smarter.poker using proxied iframe.               ║
 * ║                                                                           ║
 * ║  CRITICAL: The iframe src MUST use /api/proxy?url=                       ║
 * ║  If you change this, articles won't display inside the app.              ║
 * ╚═══════════════════════════════════════════════════════════════════════════╝
 */

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useYouTubeErrorManager, YouTubeErrorOverlay } from '../../hooks/useYouTubeErrorManager';
import { getYouTubeVideoId } from '../../lib/socialHelpers';
import { useModalHistory } from '../../hooks/useModalHistory';

const C = {
    bg: '#000000',
    card: '#FFFFFF',
    text: '#FFFFFF',
    textSec: '#A0A0A0',
};

const barButton = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
    padding: '0 12px',
    background: 'rgba(255,255,255,0.1)',
    border: 'none',
    borderRadius: 8,
    color: '#FFF',
    fontSize: 14,
    fontWeight: 600,
    textDecoration: 'none',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    touchAction: 'manipulation',
};

/**
 * `url`, `title` and `onClose` are all a caller needs. A news surface can add:
 *   onShare, onSave + isSaved, onNext + nextTitle, signupHref (signed-out visitors),
 *   summaryHref (our own page about the story: summary, related stories, follows).
 */
export default function ArticleReaderModal({
    url, title, onClose, onShare, onSave, isSaved = false, onNext, nextTitle = '', signupHref = '', summaryHref = '',
}) {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    // The phone's Back gesture closes the story instead of leaving the page.
    useModalHistory(true, onClose);

    // "Next Story" swaps the url in place, so the loading state starts over with it.
    useEffect(() => {
        setLoading(true);
        setError(false);
    }, [url]);

    // Detect YouTube URLs and extract video ID (must be above useEffects that reference isYouTube)
    const youtubeVideoId = getYouTubeVideoId(url);

    const isYouTube = !!youtubeVideoId;

    // Extract domain for display
    const domain = (() => {
        try {
            return new URL(url).hostname.replace('www.', '');
        } catch {
            return 'Article';
        }
    })();

    // Handle escape key to close
    useEffect(() => {
        const handleEscape = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleEscape);
        return () => window.removeEventListener('keydown', handleEscape);
    }, [onClose]);

    // Centralized YouTube error management
    const { ytError, thumbnailUrl } = useYouTubeErrorManager({
        active: isYouTube,
        videoId: youtubeVideoId,
        surface: 'ArticleReaderModal',
        autoActionDelay: 3000,
        onError: () => onClose?.(),
    });

    return (
        <AnimatePresence>
            <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Article Reader"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    background: 'rgba(0,0,0,0.95)',
                    // Full-screen readers share the maintained overlay layer so
                    // global navigation cannot sit above and intercept Back.
                    zIndex: 99999,
                    display: 'flex',
                    flexDirection: 'column',
                }}
            >
                {/* Header Bar. Padded below the status bar so the Back control
                    is never under the clock on a phone (mobile phase 0b). */}
                <div style={{
                    position: 'relative',
                    zIndex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)',
                    background: 'rgba(0,0,0,0.8)',
                    borderBottom: '1px solid rgba(255,255,255,0.1)',
                }}>
                    {/* Close Button */}
                    <button
                        onClick={onClose}
                        aria-label="Close"
                        style={{
                            background: 'rgba(255,255,255,0.1)',
                            border: 'none',
                            borderRadius: 8,
                            padding: '8px 16px',
                            minWidth: 44,
                            minHeight: 44,
                            touchAction: 'manipulation',
                            WebkitTapHighlightColor: 'transparent',
                            color: '#FFF',
                            cursor: 'pointer',
                            fontSize: 14,
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                        }}
                    >
                        ← Back
                    </button>

                    {/* Title / Domain */}
                    <div style={{
                        flex: 1,
                        textAlign: 'center',
                        color: C.textSec,
                        fontSize: 13,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        padding: '0 16px',
                    }}>
                        {title || domain}
                    </div>
                    {(onSave || onShare || summaryHref) && (
                        <div style={{ display: 'flex', gap: 8 }}>
                            {summaryHref && <a href={summaryHref} style={barButton}>About</a>}
                            {onSave && (
                                <button type="button" onClick={onSave} aria-pressed={isSaved} style={{ ...barButton, color: isSaved ? '#60a5fa' : '#FFF' }}>
                                    {isSaved ? 'Saved' : 'Save'}
                                </button>
                            )}
                            {onShare && (
                                <button type="button" onClick={onShare} style={barButton}>Share</button>
                            )}
                        </div>
                    )}
                </div>

                {signupHref && (
                    <a
                        href={signupHref}
                        rel="nofollow"
                        data-testid="reader-signup"
                        style={{ ...barButton, position: 'relative', zIndex: 1, borderRadius: 0, background: '#1877F2', fontWeight: 700 }}
                    >
                        Sign Up Free + 500 Diamonds
                    </a>
                )}

                {/* Loading State — animated progress bar + shimmer skeleton */}
                {loading && (
                    <div
                        aria-hidden="true"
                        data-reader-loading-overlay="true"
                        style={{
                            position: 'absolute',
                            inset: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            overflow: 'hidden',
                            pointerEvents: 'none',
                        }}
                    >
                        {/* Progress bar */}
                        <style>{`
                            @keyframes sp-progress {
                                0%   { width: 0%; opacity: 1; }
                                80%  { width: 85%; opacity: 1; }
                                100% { width: 85%; opacity: 0.7; }
                            }
                            @keyframes sp-shimmer {
                                0%   { background-position: -800px 0; }
                                100% { background-position: 800px 0; }
                            }
                        `}</style>
                        <div style={{ width: '100%', height: 3, background: 'rgba(255,255,255,0.08)', flexShrink: 0 }}>
                            <div style={{
                                height: '100%',
                                background: 'linear-gradient(90deg, #1877F2, #60a5fa)',
                                borderRadius: 2,
                                animation: 'sp-progress 3s ease-out forwards',
                            }} />
                        </div>
                        {/* Shimmer skeleton content */}
                        <div style={{ flex: 1, padding: '32px 24px', maxWidth: 760, margin: '0 auto', width: '100%' }}>
                            {[1, 0.6, 0.8, 0.5, 0.9, 0.65, 0.75, 0.4].map((w, i) => (
                                <div key={i} style={{
                                    height: i === 0 ? 32 : 16,
                                    width: `${w * 100}%`,
                                    marginBottom: i === 0 ? 20 : 12,
                                    borderRadius: 6,
                                    backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.1) 50%, rgba(255,255,255,0.04) 100%)',
                                    backgroundSize: '800px 100%',
                                    animation: `sp-shimmer 1.4s ease-in-out infinite`,
                                    animationDelay: `${i * 0.07}s`,
                                }} />
                            ))}
                        </div>
                        {/* Domain hint */}
                        <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: 12, paddingBottom: 24 }}>
                            {isYouTube ? 'Loading video...' : `Opening ${domain}…`}
                        </div>
                    </div>
                )}

                {/* Error State */}
                {error && (
                    <div style={{
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        color: C.text,
                        textAlign: 'center',
                        padding: 24,
                    }}>
                        <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 12 }}>
                            This Story Did Not Load Here
                        </div>
                        <div style={{ fontSize: 14, color: C.textSec, marginBottom: 20 }}>
                            Read It On The Publisher's Own Site Instead.
                        </div>
                        <button
                            onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
                            style={{
                                background: '#1877F2',
                                border: 'none',
                                borderRadius: 8,
                                padding: '12px 24px',
                                color: '#FFF',
                                cursor: 'pointer',
                                fontSize: 16,
                                fontWeight: 600,
                            }}
                        >
                            Open In New Tab ↗
                        </button>
                    </div>
                )}

                {/* YouTube Embed - uses official YouTube embed which always works */}
                {isYouTube ? (
                    <div style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '16px',
                    }}>
                        <iframe
                            title={`YouTube Video Player - ${title || domain}`}
                            src={`https://www.youtube.com/embed/${youtubeVideoId}?autoplay=1&rel=0&modestbranding=1&enablejsapi=1&origin=${typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker'}`}
                            style={{
                                width: '100%',
                                maxWidth: '960px',
                                aspectRatio: '16/9',
                                border: 'none',
                                borderRadius: 12,
                                opacity: loading ? 0 : 1,
                                transition: 'opacity 0.3s',
                            }}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            allowFullScreen
                            onLoad={() => setLoading(false)}
                            onError={() => {
                                setLoading(false);
                                setError(true);
                            }}
                        />
                        {/* YouTube Error Overlay */}
                        {ytError && (
                            <YouTubeErrorOverlay
                                errorCode={ytError}
                                videoId={youtubeVideoId}
                                videoUrl={url}
                                thumbnailUrl={thumbnailUrl}
                                actionLabel="Closing in 3 seconds..."
                                style={{ borderRadius: 12 }}
                            />
                        )}
                    </div>
                ) : (
                    /* Article iframe - Served through our proxy to bypass X-Frame-Options */
                    <iframe
                        // A new frame per story. Changing src on a live frame adds a history entry of
                        // its own, so Back would rewind the frame instead of closing the reader.
                        key={url}
                        title={`Article content from ${domain}`}
                        src={`/api/proxy?url=${encodeURIComponent(url)}`}
                        style={{
                            flex: 1,
                            width: '100%',
                            border: 'none',
                            background: '#FFF',
                            opacity: loading ? 0 : 1,
                            transition: 'opacity 0.3s',
                        }}
                        onLoad={() => setLoading(false)}
                        onError={() => {
                            setLoading(false);
                            setError(true);
                        }}
                        // Proxied third-party markup must never inherit the smarter.poker
                        // origin. Scripts remain available for article rendering, but the
                        // omitted allow-same-origin token gives the document an opaque origin.
                        sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
                        referrerPolicy="no-referrer"
                    />
                )}

                {/* Bottom bar: credit and link the publisher, then the way on */}
                <div style={{
                    position: 'relative',
                    zIndex: 1,
                    padding: '6px 16px',
                    paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 6px)',
                    background: 'rgba(0,0,0,0.8)',
                    borderTop: '1px solid rgba(255,255,255,0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: onNext ? 'space-between' : 'center',
                    gap: 8,
                }}>
                    <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ ...barButton, background: 'none', padding: 0, color: '#60a5fa', fontSize: 13, overflow: 'hidden' }}
                    >
                        Source: {isYouTube ? 'YouTube' : domain}
                    </a>
                    {onNext && (
                        <button type="button" onClick={onNext} aria-label={nextTitle ? `Next Story: ${nextTitle}` : 'Next Story'} style={barButton}>
                            Next Story
                        </button>
                    )}
                </div>
            </motion.div>
        </AnimatePresence>
    );
}
