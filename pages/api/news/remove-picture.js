/**
 * POST /api/news/remove-picture  { story, reason }   (administrators only)
 *
 * Answers a publisher's or photographer's request to take a picture down.
 * `story` is a story id or its /hub/article link. See removePicture.mjs.
 */
import { createClient } from '../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { renderVanguardFallbackImage } from '../../../src/lib/newsletter/emailImageProxy.mjs';
import { removeNewsPicture, storyIdFrom } from '../../../src/lib/news/removePicture.mjs';
import { invalidatePokerNewsCache } from '../../../src/lib/news/pokerNewsCache.mjs';
import { requireNewsletterAdmin } from './operations';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    res.setHeader('Cache-Control', 'private, no-store');
    try {
        const supabase = createClient();
        const admin = await requireNewsletterAdmin(req, res, supabase);
        if (!admin) return;

        const storyId = storyIdFrom(req.body?.story);
        const reason = String(req.body?.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        if (!storyId) return res.status(400).json({ success: false, error: 'Paste The Story Link Or Its Id' });
        if (reason.length < 3) return res.status(400).json({ success: false, error: 'Say Who Asked And Why' });

        const artwork = await renderVanguardFallbackImage('hero');
        const { status, ...result } = await removeNewsPicture({ supabase, storyId, reason, adminId: admin.id, artwork });
        if (status === 200) {
            invalidatePokerNewsCache();
        }
        console.log('[news/remove-picture]', JSON.stringify({ storyId, adminId: admin.id, status, stories: result.stories, feedPosts: result.feedPosts }));
        return res.status(status).json({ success: status === 200, ...result });
    } catch (error) {
        try { reportApiError(error, req); } catch (_e) { /* reporting must not mask the answer */ }
        return res.status(500).json({ success: false, error: 'The Picture Could Not Be Removed. Nothing Is Half Done: Try Again.' });
    }
}
