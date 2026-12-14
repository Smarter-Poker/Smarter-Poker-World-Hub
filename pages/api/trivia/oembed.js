/**
 * GET /api/trivia/oembed
 *
 * Standard oEmbed 1.0 JSON endpoint for Smarter.Poker embeddable poker quizzes
 * and live trivia tournament overlays.
 *
 * Strict origin & path allowlist (complete example URLs):
 *   - https://smarter.poker/embed/trivia-quiz/icm-bubble-basics
 *   - https://smarter.poker/hub/trivia/quiz/icm-bubble-basics
 *   - https://smarter.poker/embed/trivia-live/latest
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getPublicQuizTopic } from '../../../src/lib/trivia/publicQuizTopics.mjs';
import { isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';

const ALLOWED_HOSTS = new Set(['smarter.poker', 'www.smarter.poker']);
const QUIZ_EMBED_RE = /^\/(?:embed\/trivia-quiz|hub\/trivia\/quiz)\/([a-z0-9-]{2,80})\/?$/i;
const LIVE_EMBED_RE = /^\/embed\/trivia-live\/([a-z0-9-]{2,64})\/?$/i;
const LIVE_ALIASES = new Set(['latest', 'matinee', 'nightly']);

function escapeHtmlAttr(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function clampDimension(raw, fallback, min, max) {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.min(max, Math.max(min, parsed));
}

export default async function handler(req, res) {
    res.setHeader('Allow', 'GET');

    try {
        if (req.method !== 'GET') {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(405).json({ error: 'method_not_allowed' });
        }

        if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-oembed' })) {
            return undefined;
        }

        const rawFormat = typeof req.query?.format === 'string' ? req.query.format.trim().toLowerCase() : 'json';
        if (rawFormat && rawFormat !== 'json') {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(501).json({ error: 'unsupported_format' });
        }

        const rawUrl = typeof req.query?.url === 'string' ? req.query.url.trim() : '';
        if (!rawUrl || rawUrl.length > 512) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(400).json({ error: 'missing_or_invalid_url' });
        }

        let parsed;
        try {
            parsed = new URL(rawUrl);
        } catch {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(400).json({ error: 'invalid_url' });
        }

        if (
            parsed.protocol !== 'https:'
            || !ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())
            || parsed.port !== ''
            || parsed.username
            || parsed.password
            || parsed.pathname.includes('..')
        ) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(400).json({ error: 'url_not_allowed' });
        }

        const quizMatch = parsed.pathname.match(QUIZ_EMBED_RE);
        if (quizMatch) {
            const slug = quizMatch[1].toLowerCase();
            const topic = getPublicQuizTopic(slug);
            if (!topic) {
                res.setHeader('Cache-Control', 'no-store');
                return res.status(404).json({ error: 'quiz_not_found' });
            }

            const width = clampDimension(req.query?.maxwidth, 640, 320, 1280);
            const height = clampDimension(req.query?.maxheight, 560, 280, 900);
            const title = `${topic.title} - Smarter.Poker`;
            const embedSrc = `https://smarter.poker/embed/trivia-quiz/${encodeURIComponent(topic.slug)}`;
            const html = `<iframe src="${escapeHtmlAttr(embedSrc)}" width="${width}" height="${height}" title="${escapeHtmlAttr(title)}" frameborder="0" loading="lazy" allowfullscreen style="border:0;border-radius:12px;max-width:100%;"></iframe>`;

            res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            return res.status(200).json({
                version: '1.0',
                type: 'rich',
                provider_name: 'Smarter.Poker',
                provider_url: 'https://smarter.poker',
                title,
                width,
                height,
                html,
            });
        }

        const liveMatch = parsed.pathname.match(LIVE_EMBED_RE);
        if (liveMatch) {
            const liveId = liveMatch[1].toLowerCase();
            if (!LIVE_ALIASES.has(liveId) && !isValidTriviaUuid(liveId)) {
                res.setHeader('Cache-Control', 'no-store');
                return res.status(404).json({ error: 'live_embed_not_found' });
            }

            const width = clampDimension(req.query?.maxwidth, 640, 320, 1280);
            const height = clampDimension(req.query?.maxheight, 360, 240, 900);
            const title = liveId === 'matinee'
                ? 'Smarter.Poker 1 PM Matinee Live Trivia'
                : liveId === 'nightly'
                    ? 'Smarter.Poker 8 PM Nightly Live Trivia'
                    : 'Smarter.Poker Live Trivia Tournament';
            const embedSrc = `https://smarter.poker/embed/trivia-live/${encodeURIComponent(liveId)}`;
            const html = `<iframe src="${escapeHtmlAttr(embedSrc)}" width="${width}" height="${height}" title="${escapeHtmlAttr(title)}" frameborder="0" loading="lazy" allowfullscreen style="border:0;border-radius:12px;max-width:100%;"></iframe>`;

            res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            return res.status(200).json({
                version: '1.0',
                type: 'rich',
                provider_name: 'Smarter.Poker',
                provider_url: 'https://smarter.poker',
                title,
                width,
                height,
                html,
            });
        }

        res.setHeader('Cache-Control', 'no-store');
        return res.status(404).json({ error: 'embed_not_found' });
    } catch {
        if (!res.headersSent) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(500).json({ error: 'internal_error' });
        }
        return undefined;
    }
}
