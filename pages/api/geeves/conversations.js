import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/* ═══════════════════════════════════════════════════════════════════════════
   GET GEEVES CONVERSATIONS — Fetch user's conversation history
   ═══════════════════════════════════════════════════════════════════════════ */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('geeves/conversations');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  try {
      if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
      }

      try {
          const authHeader = req.headers.authorization;
          if (!authHeader?.startsWith('Bearer ')) {
              return res.status(401).json({ error: 'Unauthorized' });
          }

          const token = authHeader.replace('Bearer ', '');
          const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
          const user = authData?.user;

          if (authErr || !user) {
              return res.status(401).json({ error: 'Invalid token' });
          }

          // [2026-12-10] Bounded: the caller's number used to go to the
          // database as sent, so one request could ask for every row.
          const requestedLimit = Number.parseInt(String(Array.isArray(req.query.limit) ? req.query.limit[0] : (req.query.limit ?? '10')), 10);
          const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 50) : 10;

          // Fetch conversations (left join — don't crash if no messages)
          const { data: conversations, error } = await callerSupabase(req)
              .from('geeves_conversations')
              .select(`
                  id,
                  title,
                  created_at,
                  updated_at
              `)
              .eq('user_id', user.id)
              .order('updated_at', { ascending: false })
              .limit(limit);

          if (error) {
              console.warn('[Geeves Conversations] Query error:', error);
              // Return empty array instead of crashing
              return res.status(200).json({ conversations: [] });
          }

          // Format response
          const formattedConversations = conversations?.map(conv => ({
              id: conv.id,
              title: conv.title,
              createdAt: conv.created_at,
              updatedAt: conv.updated_at,
              messageCount: 0 // Count loaded separately if needed
          })) || [];

          return res.status(200).json({
              conversations: formattedConversations
          });

      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          console.warn('[Geeves Conversations] Error:', error);
          return res.status(500).json({ error: 'Failed to fetch conversations' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
