import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const valid = value => value && typeof value.focus === 'boolean' && Object.keys(value).length === 4 &&
    ['social','streams','reminders'].every(key => [0,5,30,60].includes(value[key]));

export default async function handler(req,res) {
    res.setHeader('Cache-Control','private, no-store');
    if (!['GET','PATCH','POST'].includes(req.method)) return res.status(405).json({error:'Method not allowed'});
    if (!applyRateLimit(req,res,req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
    try {
        const db = createClient();
        const { user } = await getServerUserWithFallback(req,db);
        if (!user?.id) return res.status(401).json({error:'Sign in required'});
        const body = req.body || {};
        if (req.method === 'GET') {
            const { data, error } = await db.from('notification_preferences').select('preferences').eq('user_id',user.id).maybeSingle();
            const settings = data?.preferences?.attention ?? null;
            if (error || (settings !== null && !valid(settings))) throw new Error('Settings unavailable');
            return res.status(200).json({settings});
        }
        if (req.method === 'POST') {
            if (Object.keys(body).length !== 1 || typeof body.operation !== 'string' || !uuid.test(body.operation))
                return res.status(400).json({error:'Invalid operation'});
            const { data, error } = await db.rpc('run_inbox_delivery_check',{p_user:user.id,p_operation:body.operation});
            if (error || !uuid.test(data)) throw new Error('Inbox check unavailable');
            return res.status(200).json({id:data});
        }
        if (Object.keys(body).length !== 2 || !valid(body.settings) || (body.previous !== null && !valid(body.previous)))
            return res.status(400).json({error:'Invalid preferences'});
        const { data, error } = await db.rpc('set_notification_attention',{
            p_user:user.id,p_settings:body.settings,p_previous:body.previous,
        });
        if (error) throw new Error('Save unavailable');
        if (data?.conflict) return res.status(409).json({error:'Reload changed preferences'});
        if (!valid(data)) throw new Error('Unconfirmed save');
        return res.status(200).json({settings:data});
    } catch {
        return res.status(503).json({error:'Could not confirm notification settings'});
    }
}
