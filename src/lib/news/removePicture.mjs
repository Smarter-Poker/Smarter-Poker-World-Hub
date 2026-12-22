/**
 * Takes a publisher's picture down everywhere, for good.
 *
 * Our own artwork is written over the stored copy. That one act is also the
 * block: the copy job looks for a stored copy first and never replaces one, so
 * a later story with the same picture gets the artwork too. The address gains
 * `?removed=1`, which steps past every cached copy of the old picture and tells
 * the nightly repair not to go back to the article for another one.
 * Workers: src/lib/newsImageMirror.ts and src/routes/image-health-sweep.ts.
 */
import { createHash } from 'node:crypto';
import { invalidatePokerNewsCache } from './pokerNewsCache.mjs';

export const NEWS_BUCKET = 'images';
export const NEWS_POSTER_UUID = '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
const STORED = /\/storage\/v1\/object\/public\/images\/(news-mirror\/[a-z0-9.-]+\/[0-9a-f]{32})(?:$|\?)/;

/** The storage path of a story picture's copy, the way the workers name it. */
export function newsPicturePath(imageUrl) {
    const url = typeof imageUrl === 'string' ? imageUrl.trim() : '';
    const stored = url.match(STORED)?.[1];
    if (stored) return stored;
    const absolute = url.startsWith('//') ? `https:${url}` : url;
    let host;
    try {
        const parsed = new URL(absolute);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
        host = parsed.hostname.toLowerCase().replace(/[^a-z0-9.-]/g, '');
    } catch {
        return null;
    }
    return `news-mirror/${host}/${createHash('sha256').update(absolute).digest('hex').slice(0, 32)}`;
}

/** A story id from an id, or from a pasted article link. */
export function storyIdFrom(value) {
    return String(value || '').match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0]?.toLowerCase() || null;
}

export async function removeNewsPicture({ supabase, storyId, reason, adminId, artwork }) {
    const { data: story, error } = await supabase.from('poker_news').select('id, title, image_url').eq('id', storyId).maybeSingle();
    if (error) throw error;
    if (!story) return { status: 404, error: 'Story Not Found' };
    const path = newsPicturePath(story.image_url);
    if (!path) return { status: 409, error: 'This Story Has No Publisher Picture' };

    const bucket = supabase.storage.from(NEWS_BUCKET);
    const publicUrl = bucket.getPublicUrl(path).data.publicUrl;
    const { error: uploadError } = await bucket.upload(path, artwork.buffer, {
        contentType: artwork.contentType,
        cacheControl: '3600',
        upsert: true,
        metadata: { removed: 'true', reason, removed_by: adminId, removed_at: new Date().toISOString() },
    });
    if (uploadError) throw uploadError;

    const next = `${publicUrl}?removed=1`;
    const { data: rows, error: updateError } = await supabase
        .from('poker_news')
        .update({ image_url: next })
        .in('image_url', [...new Set([story.image_url, publicUrl])])
        .select('id, source_url, social_post_id');
    if (updateError) throw updateError;
    invalidatePokerNewsCache();

    const updatedPostIds = new Set();
    const socialPostIds = [...new Set((rows || []).map((r) => r.social_post_id).filter(Boolean))];
    for (let i = 0; i < socialPostIds.length; i += 50) {
        const { data: linkedPosts, error: linkedError } = await supabase
            .from('social_posts')
            .update({ media_urls: [next] })
            .in('id', socialPostIds.slice(i, i + 50))
            .select('id');
        if (linkedError) throw linkedError;
        for (const post of linkedPosts || []) if (post?.id) updatedPostIds.add(post.id);
    }

    const links = (rows || []).map((r) => r.source_url).filter(Boolean);
    for (let i = 0; i < links.length; i += 50) {
        const { data: posts, error: postError } = await supabase
            .from('social_posts')
            .update({ media_urls: [next] })
            .eq('author_id', NEWS_POSTER_UUID)
            .in('metadata->>article_url', links.slice(i, i + 50))
            .select('id');
        if (postError) throw postError;
        for (const post of posts || []) if (post?.id) updatedPostIds.add(post.id);
    }
    return { status: 200, title: story.title, stories: rows?.length || 0, feedPosts: updatedPostIds.size };
}
