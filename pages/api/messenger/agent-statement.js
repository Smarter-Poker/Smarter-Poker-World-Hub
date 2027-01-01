import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { statementForWire, validStatementRequest } from '../../../src/lib/statementDisplay.mjs';

// Weekly agent statement for any closed week. Read-only: every figure comes
// from the Monday run's stored book and invoice; the database decides who may
// see it (the agent, their upline, club managers and the union owner).
let client;
export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    try {
        if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Service unavailable');
        client ||= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
        const { user } = await getServerUserWithFallback(req, client);
        if (!user) return res.status(401).json({ success: false, error: 'Sign in required' });
        const { clubId, agentId, weekStart, membersOf = null, full = false, linesFrom = null } = req.body || {};
        if (!validStatementRequest({ clubId, agentId, weekStart, membersOf, full, linesFrom })) return res.status(400).json({ success: false, error: 'Invalid statement request' });
        const { data, error } = await client.rpc('fn_agent_weekly_statement', {
            p_user: user.id, p_agent: agentId, p_club: clubId, p_week_start: new Date(weekStart).toISOString(),
        });
        if (error) {
            const status = error.code === '42501' ? 403 : error.code === '22023' ? 400 : 503;
            return res.status(status).json({ success: false, error: status === 403 ? 'This statement is not available to you' : status === 400 ? 'Invalid statement request' : 'Statement service unavailable. Please retry.' });
        }
        if (data?.success !== true) throw new Error('Invalid statement response');
        // A big downline is hundreds of people. The card gets the sub agent rows
        // and loads one branch when it is opened; a download asks for everyone.
        return res.status(200).json(statementForWire(data, { membersOf, full, linesFrom }));
    } catch (e) {
        console.warn('[messenger/agent-statement]', e.message);
        return res.status(503).json({ success: false, error: 'Statement service unavailable. Please retry.' });
    }
}
