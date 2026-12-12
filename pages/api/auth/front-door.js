/* POST /api/auth/front-door  { action, email? }
   The front door every sign-in page knocks on before it talks to Supabase
   Auth: Vercel BotID (invisible), durable per-address and per-device caps,
   and a signup pass for the database hook. Decision and reasons:
   src/lib/security/frontDoorGate.mjs. Signed-out by design.  */
import crypto from 'node:crypto';
import { getSupabaseAdmin } from '../../../lib/supabaseAdmin';
import { durableCallerKey } from '../../../src/lib/apiRateLimit';
import { botVerdictFor } from '../../../src/lib/security/botGate.mjs';
import { decideFrontDoor } from '../../../src/lib/security/frontDoorGate.mjs';

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ error: 'Method Not Allowed' });
    }
    let db = null;
    try {
        db = getSupabaseAdmin();
    } catch {
        db = null;
    }
    const outcome = await decideFrontDoor(req, res, {
        db,
        verdictFor: botVerdictFor,
        addressKey: durableCallerKey,
        crypto,
        secret: process.env.INTERNAL_SSR_TOKEN || process.env.CRON_SECRET || '',
    });
    for (const [name, value] of Object.entries(outcome.headers || {})) res.setHeader(name, value);
    return res.status(outcome.status).json(outcome.body);
}
