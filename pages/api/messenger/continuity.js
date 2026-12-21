import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { CONTINUITY_LIMITS } from '../../../src/lib/messenger/continuityBudget.mjs';
import { readMessengerContinuity, writeMessengerContinuity, writeMessengerContinuityCombined } from '../../../src/lib/messengerContinuityServer.mjs';

let client;
function getSupabase() {
    if (!client) {
        if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Service Unavailable');
        client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co', process.env.SUPABASE_SERVICE_ROLE_KEY);
    }
    return client;
}

const failure = status => ({ success: false, error: status === 400 ? 'Invalid Messenger State' : status === 403 || status === 404 ? 'Messenger State Unavailable' : 'Messenger State Could Not Be Loaded Or Saved' });

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    const body = req.body || {};
    if (!['read', 'write'].includes(body.action)) return res.status(400).json({ success: false, error: 'Invalid Messenger Action' });
    // Sized from the composer's own save delays, not the generic write cap:
    // see src/lib/messenger/continuityBudget.mjs (2026-12-20 root cause).
    if (!applyRateLimit(req, res, body.action === 'write' ? CONTINUITY_LIMITS.write : CONTINUITY_LIMITS.read)) return;
    // A combined save (draft and reading position in one request) is charged
    // once per field, so the cap still counts saves, not requests.
    const combined = body.action === 'write' && Array.isArray(body.writes);
    if (combined) for (let extra = 1; extra < Math.min(body.writes.length, 2); extra++) if (!applyRateLimit(req, res, CONTINUITY_LIMITS.write)) return;
    if (!req.headers.authorization?.startsWith('Bearer ')) return res.status(401).json({ success: false, error: 'Sign In Required' });
    try {
        const db = getSupabase();
        const { user, error } = await getServerUserWithFallback(req, db);
        if (error || !user) return res.status(401).json({ success: false, error: 'Sign In Required' });
        if (combined) {
            // Each field's answer is what it would have been as its own request.
            const { results } = await writeMessengerContinuityCombined(db, user.id, body);
            return res.status(200).json({ success: true, results: results.map(item => item.body ? item : { ...item, body: failure(item.status) }) });
        }
        const result = body.action === 'write' ? await writeMessengerContinuity(db, user.id, body) : await readMessengerContinuity(db, user.id, body);
        return res.status(result.success ? 200 : 409).json(result);
    } catch (error) {
        const status = [400, 403, 404, 503].includes(error.status) ? error.status : 503;
        return res.status(status).json(failure(status));
    }
}

export const config = { api: { bodyParser: { sizeLimit: '16kb' } } };
