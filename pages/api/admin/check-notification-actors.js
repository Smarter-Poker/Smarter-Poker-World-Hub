// Check notification actors for avatar URLs
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

async function handler(req, res) {
  try {
    // BUG #167 FIX: Block in production
    if (process.env.NODE_ENV === "production") {
      return res.status(404).json({ error: "Not found" });
    }
      const sb = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.SUPABASE_SERVICE_ROLE_KEY
      );

      // Get the user's most recent notifications with actor data
      const { data: authData } = await sb.auth.getUser();
      const user = authData?.user;

      // Find Dan's profile using email
      const { data: danProfile } = await sb
          .from('profiles')
          .select('id')
          .ilike('email', '%bekavac%')
          .maybeSingle();

      // HARDENED: March 7 — removed hardcoded UUID and query param fallback (IDOR risk)
      const userId = danProfile?.id;
      if (!userId) return res.status(404).json({ error: 'Profile not found' });

      // Get notifications
      const { data: notifications, error } = await sb
          .from('notifications')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(10);

      // Get unique actor IDs
      const actorIds = [...new Set((notifications || []).map(n => n.actor_id).filter(Boolean))];

      // Get the profiles for those actors
      let profiles = [];
      if (actorIds.length > 0) {
          const { data: p } = await sb.from('profiles')
              .select('id, username, full_name, avatar_url')
              .in('id', actorIds);
          profiles = p || [];
      }

      // Build enriched notification data
      const enriched = (notifications || []).map(n => {
          const profile = profiles.find(p => p.id === n.actor_id);
          return {
              id: n.id,
              type: n.type,
              title: n.title,
              message: n.message,
              actor_id: n.actor_id,
              actor_profile: profile || null,
              has_avatar: !!profile?.avatar_url
          };
      });

      res.json({
          userId,
          totalNotifications: notifications?.length || 0,
          actorIds,
          profiles,
          enriched,
          error: error?.message
      });

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: err.message || 'Internal server error' });
  }
}

export default withAdminSecondFactor(handler, { adminSession: 'always' });
