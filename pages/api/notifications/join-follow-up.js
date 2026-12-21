// No player, club, recipient role or operator identity is accepted from the
// browser. Both RPCs derive access from a current receipt for this viewer.
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
export const config = { api: { bodyParser: { sizeLimit: '8kb' } } };

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ error: 'Method Not Allowed' });
    }
    if (!applyRateLimit(req,res,{ windowMs:60_000, max:60, scope:'join-follow-up' })) return;
    try {
        const db = createClient();
        const { user } = await getServerUserWithFallback(req, db);
        if (!user?.id) return res.status(401).json({ error:'Sign In Required' });
        const input = (req.method === 'GET' ? req.query : req.body) || {};
        const { notificationId } = input;
        if (!uuid(notificationId)) return res.status(400).json({ error:'Invalid Notification' });
        const denied = () => res.status(403).json({ error:'Follow-Up Is No Longer Available' });
        if (req.method === 'GET') {
            const { data, error } = await db.rpc('club_join_follow_up_context', {
                p_viewer:user.id, p_notices:[notificationId], p_details:true,
            });
            if (error) throw error;
            const row = data?.[0];
            if (row?.can_manage !== true || row.notification_id !== notificationId || !row.follow_up) return denied();
            return res.status(200).json({ viewerId:user.id, followUp:row.follow_up, staff:row.staff || [], events:row.events || [] });
        }
        const { revision, operationId, assigneeId, status, note } = input;
        if (!Number.isInteger(revision) || revision < 0 || revision > 2147483646 || !uuid(operationId) ||
            (assigneeId !== null && !uuid(assigneeId)) || !['open','handling','closed'].includes(status) ||
            (status === 'handling' && !assigneeId) || (status === 'open' && assigneeId) ||
            typeof note !== 'string' || note.length > 500 || note.includes('\0')) {
            return res.status(400).json({ error:'Invalid Follow-Up' });
        }
        const { data, error } = await db.rpc('save_club_join_follow_up', {
            p_viewer:user.id, p_notice:notificationId, p_revision:revision, p_operation:operationId,
            p_assignee:assigneeId, p_status:status, p_note:note.trim(),
        });
        if (error) throw error;
        if (data === 'forbidden') return denied();
        if (data === 'stale') return res.status(409).json({ error:'Staff Or Follow-Up Changed. Reload To Review.' });
        if (data === 'invalid') return res.status(400).json({ error:'Choose A Change Or Add A Note' });
        if (data !== 'saved') throw new Error('Missing Confirmation');
        return res.status(200).json({ saved:true, viewerId:user.id });
    } catch {
        // Private notes and provider errors must never reach client logs or monitoring.
        return res.status(503).json({ error:'Follow-Up Not Confirmed. Reload To Check History.' });
    }
}
