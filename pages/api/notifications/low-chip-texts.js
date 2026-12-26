/**
 * GET  /api/notifications/low-chip-texts -> { on, phoneVerified, phoneEnding, wording }
 * POST /api/notifications/low-chip-texts  { on, wordingVersion } -> the same
 *
 * The player's own yes or no to low chips texts. Each choice is a new row with
 * its time, wording version and number (fn_set_player_text_choice).
 *
 * `wording` is the exact label and terms with their version, from the one file
 * that holds them. Club Arena shows these and keeps no copy, so what a player
 * reads there and the version recorded for it cannot differ.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { LOW_CHIP_TEXTS_LABEL, LOW_CHIP_TEXTS_TERMS, LOW_CHIP_TEXTS_VERSION } from '../../../src/config/lowChipTexts.mjs';

const wording = { version: LOW_CHIP_TEXTS_VERSION, label: LOW_CHIP_TEXTS_LABEL, terms: LOW_CHIP_TEXTS_TERMS };

export default async function handler(req, res) {
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ error: 'Method Not Allowed' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    if (!applyRateLimit(req, res, { max: 30, windowMs: 60_000, scope: 'low-chip-texts' })) return undefined;
    try {
        const sb = createClient();
        const { user } = await getServerUserWithFallback(req, sb);
        if (!user?.id) return res.status(401).json({ error: 'Sign In To Change This' });

        let call;
        if (req.method === 'GET') {
            call = sb.rpc('fn_player_text_choice', { p_user: user.id, p_topic: 'low_chips' });
        } else {
            const { on, wordingVersion } = req.body || {};
            if (typeof on !== 'boolean') return res.status(400).json({ error: 'Choose Yes Or No' });
            // A yes to words the player was not shown is not a yes.
            if (on && wordingVersion !== LOW_CHIP_TEXTS_VERSION) return res.status(409).json({ error: 'These Terms Changed. Refresh The Page And Read Them Again.' });
            call = sb.rpc('fn_set_player_text_choice', { p_user: user.id, p_topic: 'low_chips', p_on: on, p_wording_version: LOW_CHIP_TEXTS_VERSION });
        }
        const { data, error } = await call;
        if (error || !data) {
            console.warn('[low-chip-texts]', error?.message || 'no answer');
            return res.status(503).json({ error: 'Could Not Reach Your Settings. Try Again.' });
        }
        if (data.error === 'verify_phone') return res.status(409).json({ error: 'Verify Your Phone Number First' });
        return res.status(200).json({ on: data.opted_in === true, phoneVerified: data.phone_verified === true, phoneEnding: data.phone_ending || null, wording });
    } catch (err) {
        console.warn('[low-chip-texts]', err?.message || err);
        return res.status(500).json({ error: 'Could Not Reach Your Settings. Try Again.' });
    }
}
