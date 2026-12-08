import { isValidTriviaUuid, normalizeGridString } from './socialGrowthHelpers.mjs';

const DEFAULT_WIDTH = 1200;
const DEFAULT_HEIGHT = 630;

/**
 * Build the canonical /api/trivia/og-result-card URL for either a settled
 * server-verified record (matchId or sessionId) or a preview payload.
 * Never passes an unsettled or non-UUID sessionId/matchId so the card endpoint
 * never returns HTTP 400 or 404 for valid preview screens.
 */
export function buildTriviaResultCardUrl({
    mode = 'daily',
    score = 0,
    total = 10,
    diamonds = 0,
    streak = 0,
    player = 'Smarter.Poker Player',
    grid = '',
    sessionId = null,
    matchId = null,
    settled = true,
} = {}) {
    const canVerify = settled !== false;
    const verifiedMatchId = canVerify && isValidTriviaUuid(matchId) ? matchId.trim() : null;
    if (verifiedMatchId) {
        return `/api/trivia/og-result-card?matchId=${encodeURIComponent(verifiedMatchId)}`;
    }
    const verifiedSessionId = canVerify && isValidTriviaUuid(sessionId) ? sessionId.trim() : null;
    if (verifiedSessionId) {
        return `/api/trivia/og-result-card?sessionId=${encodeURIComponent(verifiedSessionId)}`;
    }
    const safeScore = Math.max(0, Math.trunc(Number(score) || 0));
    const safeTotal = Math.max(0, Math.trunc(Number(total) || 0));
    const safeDiamonds = Math.max(0, Math.trunc(Number(diamonds) || 0));
    const safeStreak = Math.max(0, Math.trunc(Number(streak) || 0));
    const normalizedGrid = normalizeGridString(grid, safeScore, safeTotal);
    const params = new URLSearchParams({
        mode: String(mode || 'daily'),
        score: String(safeScore),
        total: String(safeTotal),
        diamonds: String(safeDiamonds),
        streak: String(safeStreak),
        player: String(player || 'Smarter.Poker Player').slice(0, 36),
    });
    if (normalizedGrid) params.set('grid', normalizedGrid);
    return `/api/trivia/og-result-card?${params.toString()}`;
}

export function sanitizeCardFilenameBase(mode = 'result') {
    const safeMode = String(mode || 'result')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '') || 'result';
    return `smarter-poker-trivia-${safeMode}`;
}

function triggerBlobDownload(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

/**
 * Rasterize an SVG Blob into a genuine image/png Blob via an offscreen canvas.
 * Resolves to null if the runtime cannot rasterize (e.g., canvas unavailable).
 */
export async function rasterizeSvgBlobToPng(svgBlob, { width = DEFAULT_WIDTH, height = DEFAULT_HEIGHT } = {}) {
    if (typeof window === 'undefined' || typeof document === 'undefined' || typeof Image === 'undefined') {
        return null;
    }
    const svgUrl = URL.createObjectURL(svgBlob);
    try {
        const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.decoding = 'async';
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('svg_image_decode_failed'));
            el.src = svgUrl;
        });
        const targetW = Number(img.naturalWidth) > 0 ? img.naturalWidth : width;
        const targetH = Number(img.naturalHeight) > 0 ? img.naturalHeight : height;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const pngBlob = await new Promise((resolve) => {
            if (typeof canvas.toBlob !== 'function') {
                resolve(null);
                return;
            }
            canvas.toBlob((blob) => resolve(blob || null), 'image/png');
        });
        return pngBlob && pngBlob.type === 'image/png' && pngBlob.size > 0 ? pngBlob : null;
    } catch {
        return null;
    } finally {
        URL.revokeObjectURL(svgUrl);
    }
}

/**
 * Fetch a Trivia result card and download it with an honest MIME/extension match:
 * - Already image/png -> downloads .png directly
 * - image/svg+xml -> rasterizes via offscreen canvas to real image/png (.png)
 * - If canvas rasterization is unavailable -> downloads honest .svg (never writes SVG XML into a .png file)
 */
export async function downloadResultCardAsPng(cardUrl, filenameBase = 'smarter-poker-trivia-result') {
    const res = await fetch(cardUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error('download_failed');
    const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
    const rawBlob = await res.blob();
    const safeBase = String(filenameBase || 'smarter-poker-trivia-result').replace(/\.(png|svg)$/i, '');

    if (contentType.includes('image/png') || rawBlob.type === 'image/png') {
        triggerBlobDownload(rawBlob, `${safeBase}.png`);
        return { ok: true, format: 'png' };
    }

    const svgBlob = rawBlob.type === 'image/svg+xml'
        ? rawBlob
        : new Blob([rawBlob], { type: 'image/svg+xml;charset=utf-8' });
    const pngBlob = await rasterizeSvgBlobToPng(svgBlob);
    if (pngBlob) {
        triggerBlobDownload(pngBlob, `${safeBase}.png`);
        return { ok: true, format: 'png' };
    }

    triggerBlobDownload(svgBlob, `${safeBase}.svg`);
    return { ok: true, format: 'svg' };
}
