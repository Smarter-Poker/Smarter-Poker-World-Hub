/**
 * GET /api/admin/favorite-reminders?days=7
 * Favorite Tournament Reminders for operators: what was sent, what was held,
 * and how many players registered after being told. Platform admins only
 * (withAdminSecondFactor); the report function is service-role only.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { handleFavoriteReminderReport } from '../../../src/lib/admin/favoriteReminderReport.mjs';

async function handler(req, res) {
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    let db;
    try {
        db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/favorite-reminders'));
    } catch (error) {
        return sendServiceKeyMissing(res, error);
    }
    return handleFavoriteReminderReport(req, res, { db });
}

export default withAdminSecondFactor(handler);
