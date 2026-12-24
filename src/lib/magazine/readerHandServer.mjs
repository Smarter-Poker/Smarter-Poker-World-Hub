/**
 * Server side of the reader hands (Dan, 2026-12-23). The print hook and the
 * read-time check, both with the service role. A read that fails leaves the
 * reader hand out: a failure can only ever stop a hand from printing.
 */
import { isValidIssuePeriod, normalizeManifestReaderHand } from './magazineSchema.mjs';
import { buildReaderHandStory } from './readerHands.mjs';

const HAND_FIELDS = 'id, user_id, screen_name, game, stakes, hand_text, replay_token, permission_to_print, status, picked_for_period';

/** THE PRINT HOOK: the hand picked for `period`, built for print, or null. */
export async function loadPickedReaderHand(client, period) {
    if (!client || typeof client.from !== 'function' || !isValidIssuePeriod(period)) return null;
    try {
        const { data, error } = await client
            .from('magazine_reader_hands')
            .select(HAND_FIELDS)
            .eq('picked_for_period', period)
            .eq('status', 'picked')
            .eq('permission_to_print', true)
            .limit(2);
        if (error) {
            console.warn('[magazine] reader hands unreadable, printing none:', error.message);
            return null;
        }
        const rows = Array.isArray(data) ? data : [];
        // The database allows one picked hand per month; two means something is wrong, so none prints.
        if (rows.length !== 1) return null;
        return buildReaderHandStory(rows[0]);
    } catch (err) {
        console.warn('[magazine] reader hands unreadable, printing none:', err?.message || err);
        return null;
    }
}

/**
 * THE READ-TIME CHECK. An admin can decline or unpick a hand after the issue
 * compiled, so every server path that hands a stored manifest to a reader, the
 * print proof, the PDF or the publish step runs it through this: a reader hand
 * whose row is no longer picked for the issue's own month is removed. A failed
 * read removes it. Returns the same manifest object when nothing changed.
 */
export async function keepStillPickedReaderHand(client, manifest) {
    const hand = normalizeManifestReaderHand(manifest?.readerHand);
    if (!manifest || !manifest.readerHand) return manifest;
    const strip = () => ({ ...manifest, readerHand: null, meta: { ...(manifest.meta || {}), readerHandPrinted: false } });
    if (!hand || !client || typeof client.from !== 'function') return strip();
    try {
        const { data, error } = await client
            .from('magazine_reader_hands')
            .select('id, status, permission_to_print, picked_for_period')
            .eq('id', hand.handId)
            .limit(1);
        if (error) return strip();
        const row = Array.isArray(data) ? data[0] : null;
        const period = String(manifest.issuePeriod || '');
        if (!row || row.status !== 'picked' || row.permission_to_print !== true || row.picked_for_period !== period) return strip();
        return manifest;
    } catch {
        return strip();
    }
}
