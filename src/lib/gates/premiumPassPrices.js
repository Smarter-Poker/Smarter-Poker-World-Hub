/**
 * WHAT A PREMIUM PASS COSTS, AS THE DATABASE SAYS IT (2026-12-23)
 *
 * `fn_premium_pass_catalog` is the one place a pass price is written, and
 * `fn_purchase_premium_pass` charges from it. A price shown to a player comes
 * from here, so the number on the button is the number that is charged.
 */

const ALL_ACCESS = 'daily_unlock_all';
const ALL_ACCESS_WEEK = 'weekly_unlock_all';

function toPass(rows, key) {
    const row = rows.find((r) => r?.feature_key === key);
    if (!row || !Number.isInteger(row.diamond_cost) || row.diamond_cost <= 0) return null;
    return { cost: row.diamond_cost, durationHours: row.duration_hours };
}

/**
 * @param {object} supabase service-role client
 * @param {string} featureKey the pass this screen sells
 * @returns {Promise<{feature: object|null, allAccess: object|null, allAccessWeek: object|null}|null>}
 *   null when the prices could not be read; a pass is null when the catalog does not sell it
 */
export async function readPassPrices(supabase, featureKey) {
    try {
        const { data, error } = await supabase.rpc('fn_premium_pass_catalog');
        if (error || !Array.isArray(data)) {
            console.warn('[premiumPassPrices] read failed:', error?.message || 'no rows');
            return null;
        }
        return { feature: toPass(data, featureKey), allAccess: toPass(data, ALL_ACCESS), allAccessWeek: toPass(data, ALL_ACCESS_WEEK) };
    } catch (e) {
        console.warn('[premiumPassPrices] read failed:', e?.message || e);
        return null;
    }
}

/**
 * Every pass in `featureKeys` with what it costs, for the VIP wall.
 * @returns {Promise<Record<string, number|null>|null>} a key is null when that
 *   pass is not sold; the whole answer is null when the prices could not be read
 */
export async function readPassCosts(supabase, featureKeys) {
    try {
        const { data, error } = await supabase.rpc('fn_premium_pass_catalog');
        if (error || !Array.isArray(data) || data.length === 0) {
            console.warn('[premiumPassPrices] read failed:', error?.message || 'no rows');
            return null;
        }
        return Object.fromEntries(featureKeys.map((key) => [key, toPass(data, key)?.cost ?? null]));
    } catch (e) {
        console.warn('[premiumPassPrices] read failed:', e?.message || e);
        return null;
    }
}
