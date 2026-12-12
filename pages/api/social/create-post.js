/**
 * Create Social Post API
 * POST /api/social/create-post
 *
 * Allows authenticated users to create a social post on their Smarter.Poker feed.
 * Used by tournament public page "Post to My Page" button.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireAuth } from '../../../src/lib/auth-middleware';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { deriveSocialPostTopics } from '../../../src/lib/socialTopics';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('social/create-post');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
      if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      // Authenticate user via Bearer token
      const user = await requireAuth(req, res);
      if (!user) return;

      if (!applyRateLimit(req, res, LIMITS.write)) return;

      try {
          const {
              content, content_type = 'text', visibility = 'public', metadata, media_urls, thumbnail_url,
              topic, topics,
          } = req.body;

          const hasContent = content && content.trim().length > 0;
          const hasMedia = Array.isArray(media_urls) && media_urls.length > 0;
          // Media-only posts send no `content`; normalise once so the RPC and the
          // fallback insert never call .trim() on undefined (was a 500 on every
          // caption-less photo/video post).
          const contentText = (content || '').trim();

          if (!hasContent && !hasMedia) {
              return res.status(400).json({ success: false, error: 'Content or media required' });
          }
          if (hasContent && content.length > 10000) {
              return res.status(400).json({ success: false, error: 'Content exceeds maximum length of 10,000 characters' });
          }
          if (hasMedia && media_urls.length > 10) {
              return res.status(400).json({ success: false, error: 'Maximum 10 media attachments allowed' });
          }
          // media_urls is a list of addresses and nothing else (2026-12-10).
          // It was stored exactly as sent, whatever it held. Whose object an
          // address names is NOT decided here, because a shared post carries
          // its original author's media: the two routes that remove storage
          // on delete (posts/delete.js, social/pages/posts.js) remove only
          // objects in the post author's own folder.
          if (media_urls !== undefined && media_urls !== null && !Array.isArray(media_urls)) {
              return res.status(400).json({ success: false, error: 'Media must be a list' });
          }
          if (hasMedia && media_urls.some((url) => typeof url !== 'string' || !url.trim() || url.length > 2048)) {
              return res.status(400).json({ success: false, error: 'Each media attachment must be an address' });
          }

          // Topics are derived, never authored: the caller may say what it
          // knows (topic, topics) and the one shared rule computes the pair
          // the database trigger would compute, so a card post is
          // { poker, [poker, hand] } from its first write.
          const derivedTopics = deriveSocialPostTopics({
              topic,
              topics,
              content: contentText,
              contentType: content_type,
              metadata: metadata || null,
          });

          // Try RPC first (handles RLS), fallback to direct insert
          let post = null;
          const { data: rpcResult, error: rpcError } = await getSupabase()
              .rpc('fn_create_social_post', {
                  p_author_id: user.id,
                  p_content: contentText,
                  p_content_type: content_type,
                  p_media_urls: media_urls || [],
                  p_visibility: visibility,
                  // jsonb param — supabase-js serialises objects natively;
                  // JSON.stringify double-encoded it into a JSON *string*.
                  p_achievement_data: metadata || null,
                  p_thumbnail_url: thumbnail_url || null,
              });

          // The RPC traps its own exceptions and returns {success:false,
          // error} with NO Supabase-level error — treat that as a failure and
          // fall through to the direct insert (2026-08-15 audit fix; mirrors
          // SocialService.createPost).
          const rpcFailed = rpcError || !(rpcResult?.success === true && rpcResult?.id) && !rpcResult?.id;

          if (rpcFailed) {
              // Fallback: direct insert with service role key.
              // IMPORTANT: keep this column list in sync with fn_create_social_post —
              // dropping a field here silently loses data when the RPC fails. Bug
              // history: thumbnail_url was missing here for ~6 weeks, so any post
              // created via the fallback path lost its thumbnail.
              const { data: directPost, error: directError } = await getSupabase()
                  .from('social_posts')
                  .insert({
                      author_id: user.id,
                      content: contentText,
                      content_type,
                      media_urls: media_urls || [],
                      visibility,
                      metadata: metadata || null,
                      thumbnail_url: thumbnail_url || null,
                      topic: derivedTopics.topic,
                      topics: derivedTopics.topics,
                      created_at: new Date().toISOString()
                  })
                  .select('id')
                  .maybeSingle();

              if (directError || !directPost) {
                  console.warn('Create post error:', directError);
                  return res.status(500).json({ success: false, error: 'Failed to create post' });
              }
              post = directPost;
          } else {
              post = { id: rpcResult.id };
              // fn_create_social_post has no metadata, topic or topics
              // parameter — persist them directly so page-attributed posts
              // render correctly in the feed (it reads metadata.page_name /
              // metadata.page_avatar_url) and the Hands tab sees the post.
              const patch = { topic: derivedTopics.topic, topics: derivedTopics.topics };
              if (metadata) patch.metadata = metadata;
              const { error: metaErr } = await getSupabase()
                  .from('social_posts')
                  .update(patch)
                  .eq('id', rpcResult.id);
              if (metaErr) console.warn('Create post: metadata/topics persist failed:', metaErr.message);
          }

          return res.status(200).json({
              success: true,
              data: { post_id: post.id }
          });
      } catch (err) {
          if (sendServiceKeyMissing(res, err)) return;
          console.warn('Create post error:', err);
          return res.status(500).json({ success: false, error: 'Internal server error' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
