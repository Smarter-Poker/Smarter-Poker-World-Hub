/**
 * GET /api/news/image?u=<picture address>&w=<width>
 *
 * A publisher's news picture, fetched by us, resized and cached at the edge.
 * Only for pictures not yet copied to our own storage; newsImageUrl() in
 * src/lib/security/imageHosts.js decides which address a card asks for.
 *
 * A failure is a real 4xx/5xx so the card's own fallback art takes over. It is
 * never an HTML page and never a 200.
 */
import { rateLimit } from '../../../src/lib/apiRateLimit';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey } from '../../../src/lib/server/serviceRoleKey';
import { loadNewsImage, parseNewsImageUrl, pickNewsImageWidth } from '../../../src/lib/news/newsImage.mjs';

// The edge answers repeats, so this counts only pictures nobody has loaded
// yet. One long scroll is a few hundred of them; the article reader's 30 a
// minute is what blanked the feed.
const IMAGE_RATE = { max: 900, windowMs: 60_000, scope: 'news-image' };
const CACHE_OK = 'public, max-age=604800, s-maxage=2592000, stale-while-revalidate=2592000';
const CACHE_GONE = 'public, max-age=600, s-maxage=3600';

/** Whether a published story carries exactly this picture. */
async function isPublishedPicture(url, raw) {
    try {
        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
            requireServiceRoleKey('news/image')
        );
        const { data, error } = await supabase
            .from('poker_news')
            .select('id')
            .in('image_url', [...new Set([raw, url.toString()])])
            .eq('is_published', true)
            .limit(1);
        return !error && Array.isArray(data) && data.length > 0;
    } catch {
        return false; // cannot confirm it, so do not fetch it
    }
}

export default async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    }
    if (!rateLimit(req, IMAGE_RATE).ok) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(429).json({ error: 'RATE_LIMITED' });
    }

    const raw = Array.isArray(req.query.u) ? req.query.u[0] : req.query.u;
    const url = parseNewsImageUrl(raw);
    if (!url) return res.status(400).json({ error: 'INVALID_URL' });

    try {
        const image = await loadNewsImage(url, pickNewsImageWidth(req.query.w), {
            isPublishedPicture: (u) => isPublishedPicture(u, raw),
        });
        res.setHeader('Content-Type', 'image/webp');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', CACHE_OK);
        res.setHeader('Content-Length', String(image.length));
        return req.method === 'HEAD' ? res.status(200).end() : res.status(200).send(image);
    } catch (err) {
        const status = err?.status || 502;
        res.setHeader('Cache-Control', status === 404 ? CACHE_GONE : 'no-store');
        return res.status(status).json({ error: err?.code || 'IMAGE_UNAVAILABLE' });
    }
}
