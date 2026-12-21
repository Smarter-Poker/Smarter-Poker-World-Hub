// Device registrations and confirmed join overrides. Caller identity always
// comes from the signed-in session. Never serialize endpoints or key material.
import { selectInBatches } from '../../../src/lib/inBatches.mjs';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { changePushSubscription } from '../../../src/lib/push/subscription-ownership.mjs';

const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const uuid = id => typeof id === 'string' && UUID.test(id);
const types = ['inviter', 'admin', 'agent', 'super_agent'];
const flags = ['feed', 'push', 'email', 'sound'];

function validChange({ scope, key, value, id }) {
    if (scope === 'device') return key === 'name' && uuid(id) && typeof value === 'string' &&
        value.length <= 40 && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
    if (scope === 'global') {
        if (key === 'volume') return Number.isInteger(value) && value >= 0 && value <= 100;
        if (key === 'primaryDevice') return value === 'auto' || value === 'all' || uuid(value);
        if (key === 'mutedUntil') return [0, 15, 60, 240, 1440, 10080].includes(value);
        return (key === 'reset' && value === true) ||
            (['favoritesOnly', 'daily', 'privatePreview', 'singleDevice', 'failover'].includes(key) && typeof value === 'boolean');
    }
    if (typeof value !== 'boolean') return false;
    if (scope === 'events') return types.includes(id) && flags.includes(key);
    return uuid(id) && ((scope === 'clubs' && (flags.includes(key) || key === 'favorite')) ||
        (scope === 'players' && key === 'favorite'));
}

async function read(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
}

function presentDevices(rows, displays, quality) {
    const samples = new Map(quality.map(row => [row.subscription_id, row]));
    const lastDisplay = new Map(displays.map(row => [row.subscription_id, row.last_displayed]));
    const candidates = new Map();
    // A shared browser signature is a hint. Never disable another real phone
    // based on it. Only matching endpoint/device IDs qualify for send dedup.
    const signature = row => row.user_agent && row.platform + '/' + row.user_agent;
    for (const row of rows) {
        const key = signature(row);
        if (row.is_active && key) candidates.set(key, (candidates.get(key) || 0) + 1);
    }
    return rows.map(row => ({
        id: row.id, deviceId: row.device_id, label: row.device_label || row.platform || 'Device',
        platform: row.platform, transport: row.transport, active: row.is_active,
        enrolled: row.created_at, accepted: row.last_used_at, received: row.last_receipt_at,
        displayed: lastDisplay.get(row.id) || null,
        outcome: samples.get(row.id)?.outcome ?? null,
        attempted: samples.get(row.id)?.last_attempt ?? null,
        elapsed: samples.get(row.id)?.display_ms ?? null,
        duplicate: Boolean(row.is_active && candidates.get(signature(row)) > 1),
    }));
}

async function settings(db, userId) {
    const [prefs, devices, displays, memberships, recent, status] = await Promise.all([
        read(db.from('notification_preferences').select('preferences').eq('user_id', userId).maybeSingle()),
        read(db.from('push_subscriptions')
            .select('id,device_id,device_label,platform,transport,user_agent,is_active,created_at,last_used_at,last_receipt_at')
            .eq('user_id', userId).order('is_active', { ascending: false }).order('created_at', { ascending: false })),
        read(db.rpc('join_device_receipts', { p_user_id: userId })),
        read(db.from('club_members').select('club_id').eq('user_id', userId).in('status', ['active','approved']).limit(100)),
        read(db.from('club_join_deliveries').select('member_user_id').eq('recipient_user_id', userId)
            .eq('state', 'queued').order('created_at', { ascending: false }).limit(100)),
        read(db.rpc('join_device_status', { p_user: userId })),
    ]);
    const options = prefs?.preferences?.club_join || {};
    const clubIds = memberships.map(row => row.club_id);
    const saved = Object.keys(options.players || {}).filter(uuid).slice(0, 100);
    // Scope the picker to actual join receipts even if client metadata is corrupt.
    const earlier = await read(selectInBatches(saved, batch => db.from('club_join_deliveries').select('member_user_id')
        .eq('recipient_user_id', userId).eq('state', 'queued').in('member_user_id', batch).limit(500)));
    const ids = [...new Set([...recent, ...earlier].map(row => row.member_user_id))];
    const [clubs, players] = await Promise.all([
        read(selectInBatches(clubIds, batch => db.from('clubs').select('id,name').in('id', batch))),
        read(selectInBatches(ids, batch => db.from('profiles').select('id,username,display_name').in('id', batch))),
    ]);
    return { userId, options, clubs, changes: status.changes, players: players.map(p => ({ id: p.id, name: p.display_name || p.username || 'Member' })),
        devices: presentDevices(devices, displays, status.quality) };
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (!['GET','POST','PATCH','DELETE'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
        return res.status(405).json({ error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, { max: 60, windowMs: 60_000, scope: req.method === 'POST' ? 'join-foreground' : 'join-settings' })) return;
    try {
        const db = createClient();
        const { user } = await getServerUserWithFallback(req, db);
        if (!user?.id) return res.status(401).json({ error: 'Not authenticated' });
        if (req.method === 'GET') return res.status(200).json(await settings(db, user.id));
        const body = req.body || {};
        if (body.accountId !== undefined && body.accountId !== user.id) {
            return res.status(409).json({ error: 'Account changed. Reload settings.' });
        }
        if (req.method === 'POST') {
            if (!uuid(body.id)) return res.status(400).json({ error: 'Invalid join' });
            const claimed = await read(db.rpc('reserve_join_foreground', {
                p_user: user.id, p_id: body.id, p_device: typeof body.device === 'string' ? body.device.slice(0,64) : null,
            }));
            return res.status(200).json({ claimed: claimed === true });
        }
        if (req.method === 'DELETE' && uuid(body.id)) {
            const device = await read(db.from('push_subscriptions').select('endpoint')
                .eq('user_id', user.id).eq('id', body.id).eq('is_active', true).maybeSingle());
            if (!device) return res.status(404).json({ error: 'Device not found' });
            // Keep a retirement record so background subscription repair
            // cannot silently enroll the removed device on its next visit.
            await changePushSubscription(db, user.id, { endpoint: device.endpoint }, false);
            return res.status(200).json({ ok: true });
        }
        if (req.method !== 'PATCH' || !validChange(body)) {
            return res.status(400).json({ error: 'Invalid preference' });
        }
        const options = await read(db.rpc('set_join_delivery_option', {
            p_user_id: user.id, p_scope: body.scope, p_id: body.scope === 'global' ? '' : body.id,
            p_key: body.key, p_value: body.value,
        }));
        if (!options) throw new Error('Missing save result');
        return res.status(200).json({ ok: true, userId: user.id, options });
    } catch {
        return res.status(503).json({ error: 'Could not confirm notification settings' });
    }
}
