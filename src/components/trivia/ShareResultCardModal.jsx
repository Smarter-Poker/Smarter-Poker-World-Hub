import { useEffect, useMemo, useRef, useState } from 'react';
import TriviaConsoleDialog from './console/TriviaConsoleDialog';
import { TriviaGlassAction } from './console/TriviaConsole';
import {
    buildWordleShareText,
    isValidTriviaUuid,
    normalizeGridString,
} from '../../lib/trivia/socialGrowthHelpers.mjs';

export default function ShareResultCardModal({
    open,
    onClose,
    mode = 'daily',
    score = 0,
    total = 10,
    diamonds = 0,
    streak = 0,
    player = 'Smarter.Poker Player',
    grid = '',
    shareUrl = 'https://smarter.poker/hub/trivia',
    sessionId = null,
    matchId = null,
}) {
    const [copyState, setCopyState] = useState('idle');
    const [linkCopyState, setLinkCopyState] = useState('idle');
    const [shareState, setShareState] = useState('idle');
    const [downloadState, setDownloadState] = useState('idle');
    const resetTimersRef = useRef(new Map());

    useEffect(() => () => {
        for (const timerId of resetTimersRef.current.values()) {
            clearTimeout(timerId);
        }
        resetTimersRef.current.clear();
    }, []);

    const verifiedMatchId = isValidTriviaUuid(matchId) ? matchId.trim() : null;
    const verifiedSessionId = !verifiedMatchId && isValidTriviaUuid(sessionId) ? sessionId.trim() : null;
    const isVerifiedCard = Boolean(verifiedMatchId || verifiedSessionId);

    const normalizedGrid = useMemo(
        () => normalizeGridString(grid, score, total),
        [grid, score, total],
    );

    const cardUrl = useMemo(() => {
        if (verifiedMatchId) {
            return `/api/trivia/og-result-card?matchId=${encodeURIComponent(verifiedMatchId)}`;
        }
        if (verifiedSessionId) {
            return `/api/trivia/og-result-card?sessionId=${encodeURIComponent(verifiedSessionId)}`;
        }
        const params = new URLSearchParams({
            mode: String(mode || 'daily'),
            score: String(Math.max(0, Math.trunc(Number(score) || 0))),
            total: String(Math.max(0, Math.trunc(Number(total) || 0))),
            diamonds: String(Math.max(0, Math.trunc(Number(diamonds) || 0))),
            streak: String(Math.max(0, Math.trunc(Number(streak) || 0))),
            player: String(player || 'Smarter.Poker Player').slice(0, 36),
        });
        if (normalizedGrid) params.set('grid', normalizedGrid);
        return `/api/trivia/og-result-card?${params.toString()}`;
    }, [diamonds, mode, normalizedGrid, player, score, streak, total, verifiedMatchId, verifiedSessionId]);

    const absoluteCardUrl = useMemo(() => {
        if (typeof window !== 'undefined' && window.location?.origin) {
            return `${window.location.origin}${cardUrl}`;
        }
        return `https://smarter.poker${cardUrl}`;
    }, [cardUrl]);

    const shareText = useMemo(
        () => buildWordleShareText({
            mode,
            score,
            total,
            diamonds,
            streak,
            grid: normalizedGrid,
            url: isVerifiedCard ? absoluteCardUrl : shareUrl,
        }),
        [absoluteCardUrl, diamonds, isVerifiedCard, mode, normalizedGrid, score, shareUrl, streak, total],
    );

    const scheduleReset = (key, setter) => {
        const existing = resetTimersRef.current.get(key);
        if (existing) clearTimeout(existing);
        const timerId = setTimeout(() => {
            resetTimersRef.current.delete(key);
            setter('idle');
        }, 2200);
        resetTimersRef.current.set(key, timerId);
    };

    const handleCopyGrid = async () => {
        if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
            setCopyState('unavailable');
            scheduleReset('copy', setCopyState);
            return;
        }
        try {
            await navigator.clipboard.writeText(shareText);
            setCopyState('copied');
            scheduleReset('copy', setCopyState);
        } catch {
            setCopyState('failed');
            scheduleReset('copy', setCopyState);
        }
    };

    const handleCopyCardLink = async () => {
        if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
            setLinkCopyState('unavailable');
            scheduleReset('link', setLinkCopyState);
            return;
        }
        try {
            await navigator.clipboard.writeText(absoluteCardUrl);
            setLinkCopyState('copied');
            scheduleReset('link', setLinkCopyState);
        } catch {
            setLinkCopyState('failed');
            scheduleReset('link', setLinkCopyState);
        }
    };

    const handleNativeShare = async () => {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                await navigator.share({
                    title: 'Smarter.Poker Trivia Result',
                    text: shareText,
                    url: isVerifiedCard ? absoluteCardUrl : shareUrl,
                });
                setShareState('shared');
                scheduleReset('share', setShareState);
                return;
            } catch (err) {
                if (err?.name === 'AbortError') return;
            }
        }
        await handleCopyGrid();
    };

    const rasterizeSvgBlobToPng = (svgBlob) => new Promise((resolve) => {
        if (typeof document === 'undefined' || typeof Image === 'undefined') {
            resolve(null);
            return;
        }
        const svgUrl = URL.createObjectURL(svgBlob);
        const img = new Image();
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || 1200;
                canvas.height = img.naturalHeight || 630;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    URL.revokeObjectURL(svgUrl);
                    resolve(null);
                    return;
                }
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                canvas.toBlob((pngBlob) => {
                    URL.revokeObjectURL(svgUrl);
                    resolve(pngBlob || null);
                }, 'image/png');
            } catch {
                URL.revokeObjectURL(svgUrl);
                resolve(null);
            }
        };
        img.onerror = () => {
            URL.revokeObjectURL(svgUrl);
            resolve(null);
        };
        img.src = svgUrl;
    });

    const handleDownloadPng = async () => {
        setDownloadState('saving');
        try {
            const res = await fetch(cardUrl, { cache: 'no-store' });
            if (!res.ok) throw new Error('download_failed');
            const rawBlob = await res.blob();
            const contentType = String(res.headers.get('content-type') || rawBlob.type || '').toLowerCase();
            const isSvg = contentType.includes('svg');
            let downloadBlob = rawBlob;
            let fileExtension = isSvg ? 'svg' : 'png';
            if (isSvg) {
                const pngBlob = await rasterizeSvgBlobToPng(rawBlob);
                if (pngBlob && pngBlob.type === 'image/png') {
                    downloadBlob = pngBlob;
                    fileExtension = 'png';
                }
            }
            const objectUrl = URL.createObjectURL(downloadBlob);
            const anchor = document.createElement('a');
            anchor.href = objectUrl;
            anchor.download = `smarter-poker-trivia-${String(mode || 'result').replace(/[^a-z0-9_-]/gi, '-')}.${fileExtension}`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
            setDownloadState('saved');
            scheduleReset('download', setDownloadState);
        } catch (_err) {
            if (typeof window !== 'undefined') window.open(cardUrl, '_blank', 'noopener,noreferrer');
            setDownloadState('idle');
        }
    };

    return (
        <TriviaConsoleDialog
            open={open}
            onClose={onClose}
            eyebrow={isVerifiedCard ? 'Verified Result Card' : 'Sample Preview Card'}
            title="Casino Realism Result Card"
            subtitle={isVerifiedCard
                ? 'Server-Verified Settled Result Card Ready To Share'
                : 'Preview Card Only (Unverified Without A Settled Session Record)'}
            pill={copyState === 'copied' || linkCopyState === 'copied'
                ? 'Copied'
                : shareState === 'shared'
                    ? 'Shared'
                    : isVerifiedCard ? 'Verified' : 'Preview'}
            pillInk={copyState === 'copied' || linkCopyState === 'copied' || shareState === 'shared' || isVerifiedCard ? 'green' : 'blue'}
            secondaryAction={{ label: 'Close', onClick: onClose }}
            primaryAction={{
                label: copyState === 'copied' ? 'Score Grid Copied' : 'Copy Score Grid',
                onClick: handleCopyGrid,
            }}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ border: '1px solid #6d747c', background: '#050607', padding: '6px' }}>
                    <img
                        src={cardUrl}
                        alt={isVerifiedCard ? 'Verified Trivia Result Card' : 'Trivia Result Card Sample Preview'}
                        style={{ display: 'block', width: '100%', height: 'auto' }}
                    />
                </div>
                <pre
                    aria-label="Copyable Trivia Score Grid"
                    style={{
                        margin: 0,
                        padding: '10px 12px',
                        background: '#050607',
                        border: '1px solid #6d747c',
                        color: '#e4e7ec',
                        fontSize: '12px',
                        lineHeight: 1.5,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                    }}
                >
                    {shareText}
                </pre>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                    <TriviaGlassAction
                        label={shareState === 'shared' ? 'Shared' : 'Share Via Device'}
                        ink="blue"
                        onClick={handleNativeShare}
                    />
                    <TriviaGlassAction
                        label={linkCopyState === 'copied' ? 'Card Link Copied' : 'Copy Card Link'}
                        ink="green"
                        onClick={handleCopyCardLink}
                    />
                    <button
                        type="button"
                        data-download-card-png="true"
                        onClick={handleDownloadPng}
                        className="tc-word tc-ink--cyan"
                        style={{
                            padding: '10px 14px',
                            minHeight: '44px',
                            borderRadius: '8px',
                            border: '1px solid #86daff',
                            background: '#050607',
                            cursor: 'pointer',
                            fontWeight: 700,
                        }}
                    >
                        {downloadState === 'saving' ? 'Saving PNG...' : downloadState === 'saved' ? 'PNG Saved!' : 'Save Card PNG'}
                    </button>
                    <a
                        href={cardUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tc-word tc-ink--cyan"
                        style={{ padding: '10px 12px', minHeight: '44px', display: 'inline-flex', alignItems: 'center' }}
                    >
                        Open Card Image
                    </a>
                </div>
                {copyState === 'failed' || copyState === 'unavailable' || linkCopyState === 'failed' || linkCopyState === 'unavailable' ? (
                    <p className="trivia-console-copy tc-ink--red" role="status">
                        Clipboard Access Was Unavailable. Copy The Score Grid Above Manually.
                    </p>
                ) : null}
            </div>
        </TriviaConsoleDialog>
    );
}
