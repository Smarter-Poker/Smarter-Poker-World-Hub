/**
 * GET   /api/notifications/push-types  -> { types, groups, prefs, pushEnabled, muteAll }
 * PATCH /api/notifications/push-types  -> single  { key, enabled }
 *                                      -> bulk    { push_type_prefs: { key: false } }
 *                                      -> master  { push_enabled } | { mute_all }
 *
 * DEFAULT-ON STORAGE: only explicit `false` entries are persisted. Enabling a
 * type DELETES its key rather than storing `true`, so the jsonb stays small and
 * a type added to PUSH_TYPES later is automatically on for everyone. The
 * exception is OPT_IN_PUSH_TYPES: those are off until `true` is stored.
 *
 * Saves instantly -- there is no Save button on the categories list.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { PUSH_TYPES, PUSH_GROUPS, PUSH_TYPE_KEYS, OPT_IN_PUSH_TYPES, LEGACY_PREF_COLUMN, OPS_PREF_KEY_RE, DEFAULT_QUIET_HOURS, choseQuietHours } from '../../../src/lib/push/push-prefs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) _supabase = createClient();
    return _supabase;
}

export default async function handler(req, res) {
    try {
    if (!['GET', 'PATCH'].includes(req.method)) {
        res.setHeader('Allow', 'GET, PATCH');
        return res.status(405).json({ error: 'Method not allowed' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    if (!applyRateLimit(req, res, { max: 60, windowMs: 60_000, scope: 'push-types' })) return;

    const supabase = getSupabase();
    const { user } = await getServerUserWithFallback(req, supabase);
    if (!user?.id) return res.status(401).json({ error: 'Not authenticated' });

    if (req.method === 'GET') {
        const { data, error: loadErr } = await supabase
            .from('notification_preferences')
            .select('push_enabled, mute_all, push_type_prefs, quiet_hours_start, quiet_hours_end, quiet_hours_tz, daily_push_cap, preferences')
            .eq('user_id', user.id)
            .maybeSingle();
        if (loadErr) {
            console.warn('[push-types] GET failed:', loadErr.message);
            return res.status(503).json({ error: 'Could not load notification preferences' });
        }

        return res.status(200).json({
            joinChannels: joinChannels(data?.preferences?.club_join),
            types: PUSH_TYPES,
            groups: PUSH_GROUPS,
            prefs: data?.push_type_prefs || {},
            // No row means default-on, which is `true` here on purpose.
            pushEnabled: data ? data.push_enabled !== false : true,
            muteAll: data?.mute_all === true,
            quietHours: {
                // What is really in force: the default until a player chooses.
                start: choseQuietHours(data) ? data.quiet_hours_start : DEFAULT_QUIET_HOURS.quiet_hours_start,
                end: choseQuietHours(data) ? data.quiet_hours_end : DEFAULT_QUIET_HOURS.quiet_hours_end,
                tz: data?.quiet_hours_tz || (choseQuietHours(data) ? null : DEFAULT_QUIET_HOURS.quiet_hours_tz),
                isDefault: !choseQuietHours(data),
            },
            dailyCap: Number(data?.daily_push_cap || 0),
        });
    }

    // ---- PATCH -------------------------------------------------------------
    const body = typeof req.body === 'string' ? safeParse(req.body) : (req.body || {});

    // Independent channel consent for confirmed joins. Never merge a stale
    // preference blob or let a generic type patch enable email.
    if (body && Object.hasOwn(body, 'joinChannel')) {
        const { joinChannel, enabled } = body;
        if (!['feed', 'sound', 'push', 'email'].includes(joinChannel)
            || typeof enabled !== 'boolean' || Object.keys(body).length !== 2) {
            return res.status(400).json({ error: 'Invalid join channel' });
        }
        const { data, error } = await supabase.rpc('set_club_join_channel', {
            p_user_id: user.id, p_channel: joinChannel, p_enabled: enabled,
        });
        if (error || data?.[joinChannel] !== enabled) {
            return res.status(503).json({ error: 'Could not confirm join setting' });
        }
        return res.status(200).json({ ok: true, joinChannels: joinChannels(data) });
    }

    // TYPE TOGGLES go through set_push_type_pref, which merges inside Postgres
    // (`||` to set, `-` to clear) against the CURRENT row. The previous
    // read-modify-write here discarded the read error, so a transient failure
    // made `next` start empty and the write then wiped every prior opt-out;
    // and because the UI saves instantly per toggle, two quick taps raced and
    // the second write silently discarded the first.
    const patch = { user_id: user.id, updated_at: new Date().toISOString() };
    const typeUpdates = [];

    if (typeof body.key === 'string') {
        if (!isSwitchableKey(body.key)) {
            return res.status(400).json({ error: `Unknown push type: ${body.key}` });
        }
        typeUpdates.push([body.key, body.enabled !== false]);
    }

    if (body.push_type_prefs && typeof body.push_type_prefs === 'object') {
        // The single-key form above 400s on an unknown key. This form used to
        // `continue` past one and still answer 200 {ok:true}, so a client that
        // sent a typo, or a key from a newer build, was told its preference
        // saved when nothing had been written. Silent success is the worst of
        // the three possible answers: a 400 is fixable and a saved preference
        // is correct, but "saved" over a no-op is a setting the user believes
        // they hold and does not.
        const unknown = Object.keys(body.push_type_prefs).filter((k) => !isSwitchableKey(k));
        if (unknown.length) {
            return res.status(400).json({
                error: `Unknown push type${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}`,
                unknownKeys: unknown,
            });
        }
        for (const [k, v] of Object.entries(body.push_type_prefs)) {
            typeUpdates.push([k, v !== false]);
        }
    }

    if (typeof body.push_enabled === 'boolean') patch.push_enabled = body.push_enabled;
    if (typeof body.mute_all === 'boolean') patch.mute_all = body.mute_all;

    // ---- quiet hours (validate ALL fields before mutating any DB state) ----
    // null returns to the default window; 0 to 0 turns quiet hours off. Anything outside 0-23 is rejected rather than
    // silently clamped, so a broken client cannot quietly mute someone forever.
    if ('quiet_hours_start' in body || 'quiet_hours_end' in body) {
        const norm = (v) => {
            if (v === null || v === '' || typeof v === 'undefined') return null;
            const n = Number(v);
            if (!Number.isInteger(n) || n < 0 || n > 23) return NaN;
            return n;
        };
        if ('quiet_hours_start' in body) {
            const qs = norm(body.quiet_hours_start);
            if (Number.isNaN(qs)) {
                return res.status(400).json({ error: 'quiet_hours_start and quiet_hours_end must be whole hours 0-23, or null' });
            }
            patch.quiet_hours_start = qs;
        }
        if ('quiet_hours_end' in body) {
            const qe = norm(body.quiet_hours_end);
            if (Number.isNaN(qe)) {
                return res.status(400).json({ error: 'quiet_hours_start and quiet_hours_end must be whole hours 0-23, or null' });
            }
            patch.quiet_hours_end = qe;
        }
    }
    if (typeof body.quiet_hours_tz === 'string' || body.quiet_hours_tz === null) {
        const tz = body.quiet_hours_tz;
        if (tz) {
            // Validate against ICU so an unusable zone never reaches the gate.
            try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); }
            catch { return res.status(400).json({ error: `Unknown timezone: ${tz}` }); }
        }
        patch.quiet_hours_tz = tz || null;
    }

    // ---- daily cap ---------------------------------------------------------
    if ('daily_push_cap' in body) {
        const cap = Number(body.daily_push_cap);
        if (!Number.isInteger(cap) || cap < 0 || cap > 500) {
            return res.status(400).json({ error: 'daily_push_cap must be a whole number between 0 and 500 (0 = unlimited)' });
        }
        patch.daily_push_cap = cap;
    }

    // patch always carries user_id + updated_at; anything more is a real change.
    const hasScalarPatch = Object.keys(patch).length > 2;

    if (!hasScalarPatch && typeUpdates.length === 0) {
        return res.status(400).json({ error: 'Nothing to update' });
    }

    let mergedPrefs = null;
    const legacyUnblockCols = new Set();
    for (const [k, enabled] of typeUpdates) {
        // p_user_id is REQUIRED here. This route uses the service-role client,
        // so auth.uid() inside the function is NULL and it cannot infer the
        // caller. Without this the RPC raised 'Authentication required' on every
        // call and no user could turn a category off. `user.id` is the
        // JWT-verified identity from getServerUserWithFallback -- never the body.
        const { data: merged, error: mergeErr } = await supabase.rpc('set_push_type_pref', {
            p_key: k,
            p_enabled: enabled,
            p_user_id: user.id,
        });
        if (mergeErr) {
            console.warn('[push-types] merge failed:', mergeErr.message);
            return res.status(500).json({ error: 'Could not save that preference' });
        }
        mergedPrefs = merged;
        if (enabled && OPT_IN_PUSH_TYPES.has(k)) {
            mergedPrefs = await storeOptIn(supabase, user.id, k, merged || {});
            if (!mergedPrefs) return res.status(500).json({ error: 'Could not save that preference' });
        }
        if (enabled && LEGACY_PREF_COLUMN[k]) {
            legacyUnblockCols.add(LEGACY_PREF_COLUMN[k]);
            if (k === 'daily_challenge') legacyUnblockCols.add('daily_challenges');
        }
    }

    // Re-enabling a type via push_type_prefs must also clear a conflicting `false`
    // in user_notification_preferences so users are never trapped by the split-table gate.
    if (legacyUnblockCols.size > 0) {
        const legacyPatch = {};
        for (const col of legacyUnblockCols) legacyPatch[col] = true;
        const { error: legacyErr } = await supabase
            .from('user_notification_preferences')
            .update(legacyPatch)
            .eq('user_id', user.id);
        if (legacyErr) {
            console.warn('[push-types] legacy sync failed:', legacyErr.message);
        }
    }

    if (hasScalarPatch) {
        const { error } = await supabase
            .from('notification_preferences')
            .upsert(patch, { onConflict: 'user_id' });
        // Log the Postgres detail server-side; return a generic message.
        if (error) {
            console.warn('[push-types] upsert failed:', error.message);
            return res.status(500).json({ error: 'Could not save your notification settings' });
        }
    }

    // Prefer the merged value the RPC returned. Only re-read when nothing
    // touched the type map.
    let prefs = mergedPrefs;
    if (prefs === null) {
        const { data: current, error: readErr } = await supabase
            .from('notification_preferences')
            .select('push_type_prefs')
            .eq('user_id', user.id)
            .maybeSingle();
        if (readErr) {
            console.warn('[push-types] post-patch read failed:', readErr.message);
            return res.status(503).json({ error: 'Could not confirm notification preferences' });
        }
        prefs = current?.push_type_prefs || {};
    }

    return res.status(200).json({ ok: true, prefs });
    } catch (err) {
        console.warn('[push-types] unexpected error:', err?.message || err);
        if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
    }
}

// A key this route may switch: a registered push type, or an owner operations
// alert kind (ops_<kind>, Club Arena 20261218051241; the kind is
// ^[a-z0-9_]{1,40}$, so set_push_type_pref's 64-character key limit holds).
// Snoozes and phone:<key> switches are not set here: Club Arena calls
// set_notification_snooze / set_notification_phone_pref with the player's JWT.
function isSwitchableKey(key) {
    return PUSH_TYPE_KEYS.has(key) || OPS_PREF_KEY_RE.test(key);
}

/**
 * set_push_type_pref turns a type on by deleting its key, which for an opt-in type means off. This
 * stores `true`, only over the value it read, so a switch tapped at the same moment is never lost.
 */
async function storeOptIn(supabase, userId, key, merged) {
    let current = merged;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const { data, error } = await supabase
            .from('notification_preferences')
            .update({ push_type_prefs: { ...current, [key]: true }, updated_at: new Date().toISOString() })
            .eq('user_id', userId)
            .eq('push_type_prefs', JSON.stringify(current))
            .select('push_type_prefs')
            .maybeSingle();
        if (error) { console.warn('[push-types] opt-in failed:', error.message); return null; }
        if (data) return data.push_type_prefs;
        const { data: row, error: readErr } = await supabase
            .from('notification_preferences').select('push_type_prefs').eq('user_id', userId).maybeSingle();
        if (readErr || !row) { console.warn('[push-types] opt-in re-read failed:', readErr?.message || 'no row'); return null; }
        current = row.push_type_prefs || {};
    }
    return null;
}

function safeParse(s) {
    try { return JSON.parse(s); } catch { return {}; }
}

function joinChannels(value) {
    return {
        feed: value?.feed !== false, push: value?.push !== false,
        sound: value?.sound !== false, email: value?.email === true,
    };
}
