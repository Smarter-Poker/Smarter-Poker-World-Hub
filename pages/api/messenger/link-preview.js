import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * Link Preview API — Server-side OG metadata fetcher
 * ═══════════════════════════════════════════════════════════════════════════
 * Fetches Open Graph meta tags from a URL and returns title, description,
 * image, and favicon. Used by the messenger to show rich link preview cards.
 * 
 * Rate limited to prevent abuse. Results cached in-memory for 1 hour.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { assertPreviewUrl, fetchPreviewPage } from '../../../src/lib/security/linkPreviewFetch.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// In-memory cache (survives across requests in the same serverless instance)
const previewCache = new Map();
const CACHE_TTL = 60 * 60 * 1000; // 1 hour

const FETCH_TIMEOUT_MS = 5000; // one deadline across every hop and the body

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const { url } = req.body || {};

    if (!url || typeof url !== 'string') {
        return res.status(400).json({ success: false, error: 'URL is required' });
    }

    // Validate URL format
    let parsedUrl;
    try {
        parsedUrl = new URL(url);
        if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
            throw new Error('Invalid protocol');
        }
    } catch {
        return res.status(400).json({ success: false, error: 'Invalid URL' });
    }

    // Require auth — link-preview is an outbound HTTP proxy; open access is an SSRF risk
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, error: 'Auth required' });
    const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
    if (authErr || !authData?.user) return res.status(401).json({ success: false, error: 'Invalid token' });

    // SSRF (security review F6.6 follow-up, 2026-12-09). This route used to
    // judge the URL on the TEXT of its host (no DNS, no IPv6, no IPv4-mapped
    // or decimal spellings) and re-checked redirects the same way, so a
    // public name resolving to 10/8 or the metadata address, or a redirect to
    // one, was fetched. It now goes through the same guard as
    // /api/link-preview: shape check, DNS-resolved address check on the first
    // URL and on every redirect hop, a hop limit, one deadline, an HTML-only
    // answer and a byte cap. "Could not tell" is refused.
    const allowed = await assertPreviewUrl(url);
    if (!allowed) {
        return res.status(400).json({ success: false, error: 'This URL is not allowed' });
    }

    // Check cache
    const cached = previewCache.get(url);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        return res.json({ success: true, preview: cached.data });
    }

    try {
        let page;
        try {
            page = await fetchPreviewPage(url, {
                headers: {
                    'User-Agent': 'SmarterPoker-LinkPreview/1.0 (bot; +https://smarter.poker)',
                    'Accept': 'text/html',
                },
                // Body cap: the guard's PREVIEW_MAX_BYTES, as /api/link-preview.
                timeoutMs: FETCH_TIMEOUT_MS,
            });
        } catch (fetchErr) {
            const code = fetchErr?.code;
            if (code === 'BLOCKED_URL' || code === 'BLOCKED_REDIRECT' || code === 'BAD_REDIRECT') {
                return res.status(400).json({ success: false, error: 'This URL is not allowed' });
            }
            if (code === 'TOO_MANY_REDIRECTS') return res.json({ success: false, error: 'Too many redirects' });
            if (code === 'NOT_HTML') return res.json({ success: false, error: 'Not an HTML page' });
            if (code === 'BODY_TOO_LARGE') return res.json({ success: false, error: 'Page too large for preview' });
            throw fetchErr;
        }

        if (!page.ok) {
            return res.json({ success: false, error: `HTTP ${page.status}` });
        }
        const limitedHtml = page.text;

        // Parse OG meta tags
        const preview = parseOGMeta(limitedHtml, parsedUrl);

        // Cache result
        previewCache.set(url, { data: preview, timestamp: Date.now() });

        // Evict old entries (keep cache bounded)
        if (previewCache.size > 500) {
            const oldestKey = previewCache.keys().next().value;
            previewCache.delete(oldestKey);
        }

        return res.json({ success: true, preview });
    } catch (e) {
        try { reportApiError(e, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        if (e.name === 'AbortError') {
            return res.json({ success: false, error: 'Request timeout' });
        }
        return res.json({ success: false, error: 'Failed to fetch preview' });
    }
}

/**
 * Parse Open Graph meta tags from HTML string
 */
function parseOGMeta(html, parsedUrl) {
    const result = {
        title: '',
        description: '',
        image: '',
        siteName: '',
        favicon: '',
        url: parsedUrl.href,
        domain: parsedUrl.hostname.replace('www.', ''),
    };

    // Helper to extract meta content
    const getMeta = (property) => {
        // Match og:property, twitter:property, or name="property"
        const patterns = [
            new RegExp(`<meta[^>]+property=["']og:${property}["'][^>]+content=["']([^"']+)["']`, 'i'),
            new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:${property}["']`, 'i'),
            new RegExp(`<meta[^>]+name=["']twitter:${property}["'][^>]+content=["']([^"']+)["']`, 'i'),
            new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:${property}["']`, 'i'),
        ];
        for (const pattern of patterns) {
            const match = html.match(pattern);
            if (match?.[1]) return match[1].trim();
        }
        return '';
    };

    // OG tags
    result.title = getMeta('title') || '';
    result.description = getMeta('description') || '';
    result.image = getMeta('image') || '';
    result.siteName = getMeta('site_name') || '';

    // Fallback: <title> tag
    if (!result.title) {
        const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
        if (titleMatch?.[1]) result.title = titleMatch[1].trim();
    }

    // Fallback: meta description
    if (!result.description) {
        const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
            || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
        if (descMatch?.[1]) result.description = descMatch[1].trim();
    }

    // Truncate description to 200 chars
    if (result.description.length > 200) {
        result.description = result.description.slice(0, 200) + '...';
    }

    // Resolve relative image URLs
    if (result.image && !result.image.startsWith('http')) {
        try {
            result.image = new URL(result.image, parsedUrl.origin).href;
        } catch { result.image = ''; }
    }

    // Favicon
    const faviconMatch = html.match(/<link[^>]+rel=["'](?:shortcut )?icon["'][^>]+href=["']([^"']+)["']/i)
        || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["'](?:shortcut )?icon["']/i);
    if (faviconMatch?.[1]) {
        result.favicon = faviconMatch[1].startsWith('http')
            ? faviconMatch[1]
            : `${parsedUrl.origin}${faviconMatch[1].startsWith('/') ? '' : '/'}${faviconMatch[1]}`;
    } else {
        result.favicon = `${parsedUrl.origin}/favicon.ico`;
    }

    return result;
}
