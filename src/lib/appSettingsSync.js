// App Settings Sync — DB-persisted user settings (profiles.app_settings JSONB).
import { supabase } from './supabase';
import { getAuthUser } from './authUtils';

const TRANSIENT_SEARCH_SETTING_KEYS = new Set(['search','searchQuery','searchInput','searchTerm','searchText','filterText','filterQuery','query','q','keyword','keywords','venueSearch','clubShopSearch','playerSearch','memberSearch','tableSearch','tournamentSearch','gameSearch','articleSearch','videoSearch','friendSearch']);

export function sanitizePersistedFilterObject(raw, depth = 0) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || depth > 4) return raw;
    const next = { ...raw };
    for (const key of Object.keys(next)) {
        const val = next[key];
        if (TRANSIENT_SEARCH_SETTING_KEYS.has(key) && typeof val === 'string' && val !== '') next[key] = '';
        else if (val && typeof val === 'object' && !Array.isArray(val)) next[key] = sanitizePersistedFilterObject(val, depth + 1);
    }
    return next;
}

function sanitizeSettingValue(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? sanitizePersistedFilterObject(value) : value;
}

const _pendingValues = {};
let _flushTimer = null;

async function _flushPendingSettings() {
    _flushTimer = null;
    const toSave = { ..._pendingValues };
    for (const k of Object.keys(toSave || {})) delete _pendingValues[k];
    if (Object.keys(toSave || {}).length === 0) return;
    try {
        const user = getAuthUser();
        if (!user?.id) return;
        const { data: profile, error: readError } = await supabase
            .from('profiles')
            .select('app_settings')
            .eq('id', user.id)
            .maybeSingle();
        if (readError) {
            console.warn('[AppSettings] Flush aborted - SELECT failed:', readError.message);
            Object.assign(_pendingValues, toSave);
            if (!_flushTimer) _flushTimer = setTimeout(_flushPendingSettings, 2000);
            return;
        }
        const merged = { ...(profile?.app_settings || {}), ...toSave };
        const { error } = await supabase.from('profiles').update({ app_settings: merged }).eq('id', user.id);
        if (error) console.warn('[AppSettings] Flush DB error:', error.message, 'Keys:', Object.keys(toSave || {}));
    } catch (err) {
        console.warn('[AppSettings] Flush failed:', err, 'Keys:', Object.keys(toSave || {}));
    }
}

export function saveAppSetting(key, value, localStorageKey) {
    const safeValue = sanitizeSettingValue(value);
    if (localStorageKey && typeof window !== 'undefined') {
        try { localStorage.setItem(localStorageKey, typeof safeValue === 'object' ? JSON.stringify(safeValue) : String(safeValue)); } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
    }
    _pendingValues[key] = safeValue;
    if (_flushTimer) clearTimeout(_flushTimer);
    _flushTimer = setTimeout(_flushPendingSettings, 500);
}

export async function saveAppSettingsBatch(settingsMap) {
    try {
        const user = getAuthUser();
        if (!user?.id) return;
        const { data: profile, error: readError } = await supabase
            .from('profiles')
            .select('app_settings')
            .eq('id', user.id)
            .maybeSingle();
        if (readError) {
            console.warn('[AppSettings] Batch aborted - SELECT failed:', readError.message);
            return;
        }
        const current = profile?.app_settings || {};
        const sanitizedMap = {};
        for (const [k, v] of Object.entries(settingsMap || {})) {
            sanitizedMap[k] = sanitizeSettingValue(v);
        }
        const merged = { ...current, ...sanitizedMap };

        const { error } = await supabase.from('profiles').update({ app_settings: merged }).eq('id', user.id);
        if (error) console.warn('[AppSettings] Batch DB error:', error.message);
    } catch (err) {
        console.warn('[AppSettings] Batch save failed:', err);
    }
}

/**
 * Load all app_settings from the DB (call once on page load).
 * Returns the app_settings object or empty object.
 *
 * @param {string} [userId] - User ID. If not provided, attempts to get from auth.
 * @returns {Promise<Object>} app_settings JSONB
 */
export async function loadAppSettings(userId) {
    try {
        const uid = userId || getAuthUser()?.id;
        if (!uid) return {};

        const { data: profile } = await supabase
            .from('profiles')
            .select('app_settings')
            .eq('id', uid)
            .maybeSingle();

        const rawLoaded = profile?.app_settings || {};
        const loaded = {};
        for (const [k, v] of Object.entries(rawLoaded)) {
            loaded[k] = sanitizeSettingValue(v);
        }
        // Overlay any coalesced writes still awaiting their 500ms flush so a
        // fast reopen (e.g. saving a PokerCardPicker preset and reopening the
        // picker within 500ms) never regresses to stale DB state.
        if (uid === getAuthUser()?.id && Object.keys(_pendingValues).length > 0) {
            return { ...loaded, ..._pendingValues };
        }
        return loaded;
    } catch (err) {
        console.warn('[AppSettings] Load failed:', err);
        return {};
    }
}

/**
 * DB key → localStorage key mapping.
 * When seeding from DB, we write each DB setting to its localStorage key.
 */
const DB_TO_LS_MAP = {
    // Theme & display
    theme: 'smarter-poker-theme',
    // Poker table
    poker_sound_pack: 'poker-sound-pack',
    poker_auto_muck: 'poker-auto-muck',
    poker_felt_color: 'poker-felt-color',
    poker_seat_prefs: 'poker-seat-prefs',
    poker_bet_presets: 'smarter-poker-bet-presets',
    // Reels
    reels_sound_enabled: 'reels-sound-enabled',
    // Geeves
    geeves_language: 'geeves-language',
    jarvis_theme: 'jarvis-theme',
    jarvis_compact_mode: 'jarvis-compact-mode',
    // Sandbox
    sandbox_coach_mode: 'sandbox-coach-mode',
    sandbox_felt: 'sandbox-felt',
    // Poker Near Me
    sp_favorites: 'sp-favorites',
    followed_series: 'followed-series',
    followed_tours: 'followed-tours',
    followed_venues: 'followed-venues',
    poker_near_me_search_filters: 'poker-near-me-search-filters',
};

/**
 * Seed localStorage from DB on login.
 * Call once during auth session start (_app.js).
 * This is what makes cross-device settings persistence actually work:
 * on a new device, the user gets all their preferences restored.
 *
 * @param {string} [userId] - Optional user ID override
 */
export async function seedLocalStorageFromDB(userId) {
    if (typeof window === 'undefined') return;
    try {
        const settings = await loadAppSettings(userId);
        if (!settings || Object.keys(settings || {}).length === 0) return;

        for (const [dbKey, lsKey] of Object.entries(DB_TO_LS_MAP || {})) {
            if (settings[dbKey] !== undefined && settings[dbKey] !== null) {
                const val = sanitizeSettingValue(settings[dbKey]);
                const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
                try { localStorage.setItem(lsKey, str); } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
            }
        }
        console.debug('[AppSettings] ✅ Seeded localStorage from DB -', Object.keys(settings || {}).length, 'keys');
    } catch (err) {
        console.warn('[AppSettings] Seed failed:', err);
    }
}
