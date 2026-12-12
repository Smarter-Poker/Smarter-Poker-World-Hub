/**
 * Social Pages Reviews API
 * GET  /api/social/pages/reviews?page_id=UUID - Get reviews for a social page
 * POST /api/social/pages/reviews - Submit a new review (auth required)
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { requireAuth } from '../../../../src/lib/auth-middleware';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';

import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('social/pages/reviews');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

      try {
          if (req.method === 'GET') {
              const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
              const page_id = safeQ(req.query.page_id);
              const limit = safeQ(req.query.limit) || 20;
              const offset = safeQ(req.query.offset) || 0;
              const sort = safeQ(req.query.sort) || 'recent';

              if (!page_id) {
                  return res.status(400).json({ success: false, error: 'page_id required' });
              }

              let query = getSupabase()
                  .from('social_page_reviews')
                  .select('id, page_id, reviewer_id, overall_rating, title, content, helpful_count, created_at', { count: 'exact' })
                  .eq('page_id', page_id)
                  .eq('is_published', true)
                      .limit(100);

              if (sort === 'helpful') {
                  query = query.order('helpful_count', { ascending: false })
                      .limit(100);
              } else if (sort === 'rating_high') {
                  query = query.order('overall_rating', { ascending: false })
                      .limit(100);
              } else if (sort === 'rating_low') {
                  query = query.order('overall_rating', { ascending: true })
                      .limit(100);
              } else {
                  query = query.order('created_at', { ascending: false })
                      .limit(100);
              }

              const { data: reviews, error, count } = await query
                  .range(parseInt(offset), parseInt(offset) + parseInt(limit) - 1);

              if (error) throw error;

              // Enrich with reviewer profiles (batched — single query)
              const reviewerIds = [...new Set((reviews || []).map(r => r.reviewer_id))];
              let profileMap = {};
              if (reviewerIds.length > 0) {
                  const { data: profileData } = await getSupabase()
                      .from('profiles')
                      .select('id, display_name, username, avatar_url')
                      .in('id', reviewerIds)
                      .limit(100);
                  (profileData || []).forEach(p => { profileMap[p.id] = p; });
              }
              const enriched = (reviews || []).map(r => {
                  const profile = profileMap[r.reviewer_id];
                  return {
                      ...r,
                      reviewer: profile ? {
                          id: r.reviewer_id,
                          display_name: profile.display_name || profile.username || 'Anonymous',
                          avatar_url: profile.avatar_url
                      } : { id: r.reviewer_id, display_name: 'Anonymous', avatar_url: null }
                  };
              });

              return res.status(200).json({
                  success: true,
                  data: { reviews: enriched, total: count || 0, limit: parseInt(limit), offset: parseInt(offset) }
              });

          } else if (req.method === 'POST') {
              // Require JWT auth
              const authUser = await requireAuth(req, res);
              if (!authUser) return;

              const { page_id, overall_rating, title, content } = req.body;
              const reviewer_id = authUser.id;

              if (!page_id || !overall_rating) {
                  return res.status(400).json({ success: false, error: 'page_id and overall_rating are required' });
              }

              if (overall_rating < 1 || overall_rating > 5) {
                  return res.status(400).json({ success: false, error: 'overall_rating must be between 1 and 5' });
              }

              // Check if user already reviewed this page
              const { data: existing } = await getSupabase()
                  .from('social_page_reviews')
                  .select('id')
                  .eq('page_id', page_id)
                  .eq('reviewer_id', reviewer_id)
                  .maybeSingle();

              if (existing) {
                  // Update existing review
                  const { data: updated, error } = await getSupabase()
                      .from('social_page_reviews')
                      .update({
                          overall_rating,
                          title: title || null,
                          content: content || null,
                          updated_at: new Date().toISOString()
                      })
                      .eq('id', existing.id)
                      .select()
                      .maybeSingle();

                  if (error) throw error;
                  return res.status(200).json({ success: true, data: updated, updated: true });
              }

              // Insert new review
              const { data: review, error } = await getSupabase()
                  .from('social_page_reviews')
                  .insert({
                      page_id,
                      reviewer_id,
                      overall_rating,
                      title: title || null,
                      content: content || null
                  })
                  .select()
                  .maybeSingle();

              if (error) throw error;
              return res.status(201).json({ success: true, data: review });

          } else {
              return res.status(405).json({ success: false, error: 'Method not allowed' });
          }
      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          console.warn('Social pages reviews API error:', error);
          return res.status(500).json({
              success: false,
              error: 'Internal server error'
          });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
