/**
 * /api/news/magazine-event: the magazine's own anonymous reader counts.
 *
 * Readers' Favorites ranks on these (src/lib/magazine/magazineReaderCounts.mjs
 * says why they exist). One POST is one event; the row's dedupe_key is unique,
 * so the same reader repeating the same action on the same day is one row.
 *
 * Contract: this endpoint never fails loudly. A count that cannot be stored
 * is dropped, and the reader never sees an error from it.
 */
import { createHash } from 'node:crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { normalizeReaderEvent, readerEventDedupeSource } from '../../../src/lib/magazine/magazineReaderCounts.mjs';

export const config = { api: { bodyParser: { sizeLimit: '2kb' } } };

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) return null;
        _supabase = createClient(url, key);
    }
    return _supabase;
}

function parseBody(req) {
    const body = req.body;
    if (body && typeof body === 'object') return body;
    if (typeof body === 'string' && body.length <= 2048) {
        try {
            return JSON.parse(body);
        } catch {
            return null;
        }
    }
    return null;
}

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ ok: false });
    }
    // A reader flipping through a 48-page issue sends at most one count per page.
    if (!applyRateLimit(req, res, { max: 120, windowMs: 60_000, scope: ':magazine-event' })) return;
    res.setHeader('Cache-Control', 'no-store');
    try {
        const row = normalizeReaderEvent(parseBody(req));
        if (!row) return res.status(200).json({ ok: false, reason: 'invalid' });
        const sb = getSupabase();
        if (!sb) return res.status(200).json({ ok: false, reason: 'unavailable' });
        const dedupe_key = createHash('sha256').update(readerEventDedupeSource(row)).digest('hex');
        const { error } = await sb
            .from('magazine_reader_events')
            .upsert({ ...row, dedupe_key }, { onConflict: 'dedupe_key', ignoreDuplicates: true });
        return res.status(200).json({ ok: !error });
    } catch {
        return res.status(200).json({ ok: false });
    }
}
