import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { FEED_VISIBLE_TYPE_OR_FILTER } from '../../../src/lib/notificationVisibility.mjs';
import { loadTurnedOffKeys, withTurnedOffFilters } from '../../../src/lib/notifications/turnedOff.mjs';
import { validSettings } from '../../../src/lib/notifications/center.mjs';

export const config = { api:{bodyParser:{sizeLimit:'32kb'}} };

// The client never chooses which rows can be marked by this service operation.
// Read through the same restrictive policies and disabled switches as the feed.
async function unreadIds(req,db,userId) {
    const hidden = await loadTurnedOffKeys(db,userId);
    const ids = [];
    const caller = callerSupabase(req);
    while (ids.length<=10000) {
        const query = withTurnedOffFilters(caller.from('personal_notifications').select('id')
            .eq('user_id',userId).not('read','is',true).not('is_read','is',true),
            FEED_VISIBLE_TYPE_OR_FILTER,hidden);
        if (ids.length) query.gt('id',ids.at(-1));
        const {data,error} = await query.order('id',{ascending:true}).limit(500);
        if (error || !data) throw new Error('Notification Lookup Failed');
        if (!data.length) return ids;
        for (const row of data) ids.push(row.id);
        if (data.length<500 && ids.length<=10000) return ids;
    }
    throw new Error('Too Many Unread Notifications');
}

export default async function handler(req,res) {
    res.setHeader('Cache-Control','private, no-store');
    if (!['GET','POST'].includes(req.method)) {
        res.setHeader('Allow','GET, POST');
        return res.status(405).json({error:'Method Not Allowed'});
    }
    const read = req.method==='GET';
    if (!applyRateLimit(req,res,{max:read?120:30,windowMs:60000,scope:'notification-center'})) return;
    try {
        const db = createClient();
        const {user} = await getServerUserWithFallback(req,db);
        if (!user?.id) return res.status(401).json({error:'Not Authenticated'});
        const {command,revision,settings} = read ? {command:'get',revision:0} : (req.body || {});
        if (!read && (!['save','mark','undo'].includes(command) || !Number.isSafeInteger(revision) ||
            revision<0 || (command==='save' && !validSettings(settings)))) {
            return res.status(400).json({error:'Invalid Notification Change'});
        }
        const payload = command==='save' ? settings : command==='mark' ? await unreadIds(req,db,user.id) : null;
        const {data,error} = await db.rpc('notification_center_change',{
            p_user:user.id,p_command:command,p_revision:revision,p_payload:payload,
        });
        if (error || !data) throw new Error('Notification Changes Unavailable');
        return res.status(data.conflict ? 409 : 200).json(data);
    } catch {
        return res.status(503).json({error:'Notification Center Unavailable'});
    }
}
