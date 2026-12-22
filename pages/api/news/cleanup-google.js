/**
 * Cleanup Google-sourced news articles.
 *
 * Default: deletes only rows whose source_url points at news.google.com
 * (the junk this route was named for). Pass ?all=true to wipe the entire
 * poker_news table (the old behavior) — explicit opt-in only.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { refuseIfDecoy } from '../../../src/lib/security/decoyCredentials.mjs';
import { invalidatePokerNewsCache } from '../../../src/lib/news/pokerNewsCache.mjs';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('news/cleanup-google');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Admin/maintenance guard: CRON_SECRET bearer (cron jobs) or x-admin-key
// (operators). Credentials are required in EVERY environment — this fronts a
// destructive delete, so there is deliberately no NODE_ENV escape hatch.
function isAuthorized(req) {
    const cronSecret = process.env.CRON_SECRET;
    if (authorizedAlert(req, cronSecret)) return true;
    const adminKey = process.env.ADMIN_API_KEY;
    if (authorizedAlert(req, adminKey, 'x-admin-key')) return true;
    return false;
}

export default async function handler(req, res) {
  // A planted decoy credential gets the normal 401 and is recorded (src/lib/security/decoyCredentials.mjs).
  if (await refuseIfDecoy(req, res, '/api/news/cleanup-google')) return;
  // GET is kept because scheduled cron invocations issue GET with the
  // CRON_SECRET bearer header; auth below is what actually gates the delete.
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
      return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!isAuthorized(req)) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
  }
  try {
      const deleteAll = String(req.query.all) === 'true';

      let query = getSupabase().from('poker_news').delete();

      if (deleteAll) {
          // Explicit full wipe (old behavior, now opt-in via ?all=true)
          query = query.neq('id', '00000000-0000-0000-0000-000000000000');
      } else {
          // Default: only Google News redirect junk
          query = query.ilike('source_url', '%news.google.com%');
      }

      const { data, error } = await query.select('id');

      if (error) {
          console.warn('[Cleanup Google] Delete failed:', error.message);
          return res.status(500).json({ success: false, error: 'Internal server error' });
      }
      invalidatePokerNewsCache();

      return res.status(200).json({
          success: true,
          mode: deleteAll ? 'all' : 'google-only',
          deleted: data?.length || 0,
          message: deleteAll
              ? 'Deleted ALL articles. Run /api/cron/news-scraper to repopulate.'
              : 'Deleted Google-sourced articles. Pass ?all=true to wipe the entire table.'
      });

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
