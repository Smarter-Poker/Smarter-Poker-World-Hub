#!/usr/bin/env node
/**
 * MOVE THE OLD PUBLIC MESSENGER ATTACHMENTS AND BANKROLL RECEIPTS INTO THEIR
 * PRIVATE BUCKETS (one-off, 2026-12-11, security swarm finding 3).
 *
 * World Hub #3913 makes NEW Messenger attachments private (messenger_media,
 * conversation-participant rule) and NEW bankroll files private
 * (bankroll-private, owner rule; bucket created by Club Arena migration
 * 20261211141644, PR #13173). The 13 files written before that stay public:
 * 7 Messenger attachments in social-media under messages/<sender>/ and 6
 * bankroll receipts in user-media under <owner>/bankroll/. Anyone holding one
 * of those links can still open it.
 *
 * Same pinned set and same steps as Club Arena PR #13183's
 * scripts/ci/move-old-public-files-private.mjs (reused here, not reinvented),
 * with one addition: bankroll references are searched in every column the
 * Bankroll Manager stores a file address in (bankrollFileUrls), not assumed
 * absent. For each pinned object, in this order:
 *
 *   1. copy the bytes into the private bucket at the path the new code reads:
 *      messenger_media/<conversation id>/<file> (the first folder is what
 *      fn_messenger_media_participant checks) and
 *      bankroll-private/<owner id>/bankroll/<file> (the owner rule's folder);
 *   2. verify: the copy's sha256 equals the source's, read back directly AND
 *      through a short-lived signed URL of the private bucket;
 *   3. point every referencing row at the AUTHENTICATED address the new
 *      readers sign (messengerMediaStoredUrl / bankrollStoredUrl form), each
 *      write conditional on the row still holding what was read;
 *   4. only then delete the public original, and check its public URL is gone.
 *
 * DRY RUN BY DEFAULT: without --apply nothing is written. --apply refuses
 * unless both private buckets exist and are private and World Hub #3913 is
 * merged. Every step is idempotent; a second run reports "already-moved".
 * Logs object ids and step names only, never a file name, URL or content.
 *
 * RUNBOOK: the main session runs this, once Club Arena #13173's migration is
 * installed (bankroll-private exists) and World Hub #3913 is live:
 *   node scripts/security/move-old-public-files-private.mjs            # plan
 *   node scripts/security/move-old-public-files-private.mjs --apply    # move
 * with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from the approved secret
 * store in the environment (never from a .env file). Agents do not run it.
 */
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORLD_HUB_PR = 3913;
export const PRIVATE_BUCKETS = ['messenger_media', 'bankroll-private'];

// storage.objects and social_messages, read-only, 2026-12-11 (matches #13183).
const M = (id, sender, file, conversation, message) =>
    ({ id, kind: 'message', from: ['social-media', `messages/${sender}/${file}`], conversation, message });
const B = (id, owner, file) =>
    ({ id, kind: 'bankroll', from: ['user-media', `${owner}/bankroll/${file}`], owner });
export const PINNED = Object.freeze([
    M('22817d50-a8d0-4384-93f9-b472c1072fcc', '3c13fd58-f130-4ebe-9c70-880da3541835', '1796443248573_62frez_22685.jpg', '3abd9620-149e-4bf3-9c01-5daa47cc48be', '2ba7d435-0b9c-4870-b07a-ca00e4705e91'),
    M('8a4d38e0-edd6-460b-bf23-f3c8e489e3be', '47965354-0e56-43ef-931c-ddaab82af765', '1794200460669_nop2fk_Screenshot_2026-11-08_at_11.00.24_PM.png', 'a2a66bbc-9746-479a-bb55-575dac37c657', '48dc6c5d-b170-4587-8686-553c200e0d94'),
    M('5cea4fdd-ed0c-4ba0-ac33-19869a8fad1a', '47965354-0e56-43ef-931c-ddaab82af765', '1795626101585_zxuis2_IMG_2400.jpeg', 'fa402074-3c38-4a2d-a911-827eeb741c57', 'f415e097-dd1e-4738-b700-fa8ce43019fd'),
    M('a2f40481-cc9c-4da5-a1a5-ab4cd812077a', 'c9b675bc-cd6f-4196-9483-2959ade947b5', '1794202206547_76uoz9_82832.jpg', 'a2a66bbc-9746-479a-bb55-575dac37c657', 'e5e7cab6-124b-4d5c-94a1-2bcc30eae514'),
    M('f4ed4131-e7ea-43c2-a317-f34e42e16dd3', 'ddd3723e-ab59-4fc7-9c7f-1ddba4a429f0', '1796168903816_6a7gb5_IMG_2831.png', '53715d83-aeed-4f58-a6fa-e507f4217b9b', '1eb15c92-4a72-4726-a64a-e117edaf07c3'),
    M('a0ea3512-79a7-4401-879f-8c243eb2e648', 'ddd3723e-ab59-4fc7-9c7f-1ddba4a429f0', '1796168925672_7g8vk6_IMG_2832.png', '53715d83-aeed-4f58-a6fa-e507f4217b9b', '3805ce0d-5bbc-4b1a-9e17-385b65ca30f7'),
    M('70249339-817b-441b-9d5f-1cf8059685c1', 'ddd3723e-ab59-4fc7-9c7f-1ddba4a429f0', '1796168943597_6zmkxe_IMG_2828.png', '53715d83-aeed-4f58-a6fa-e507f4217b9b', '7438ac60-b09d-4e83-b5fe-15262ee217a3'),
    B('6791b1ca-e571-493e-a60b-dd238f9da4e9', '47965354-0e56-43ef-931c-ddaab82af765', '1788883494004_jooyru1bp.jpg'),
    B('c66a12cb-6df0-4125-9683-ac528efa7494', '47965354-0e56-43ef-931c-ddaab82af765', '1788884835952_4gvkj6nal.jpg'),
    B('0950f73d-d7e8-453c-af00-cd541dd0c3de', '47965354-0e56-43ef-931c-ddaab82af765', '1788886291436_0fsmsjcan.jpg'),
    B('39cddbb6-ad16-4bd7-8a99-69dccc618601', '47965354-0e56-43ef-931c-ddaab82af765', '1788886430959_fllygml87.jpg'),
    B('224300e3-c678-440d-bbdc-f0798fcc2065', '9b027798-9532-403f-a5c1-15554ce2959c', '1788888667159_qbd9rviro.jpg'),
    B('3e674fa1-bb0f-49b0-b203-076d1cd86caa', '9b027798-9532-403f-a5c1-15554ce2959c', '1788973921302_agqz5ges3.jpg'),
]);

/** Every column the Bankroll Manager stores a file address in (src/lib/bankroll/bankrollDataIo.mjs). */
export const BANKROLL_REFERENCE_SITES = Object.freeze([
    { table: 'bankroll_ledger', column: 'media_urls', json: true },
    { table: 'bankroll_receipts', column: 'image_url' },
    { table: 'w2g_forms', column: 'file_url' },
    { table: 'dealer_documents', column: 'file_url' },
    { table: 'toke_expenses', column: 'receipt_url' },
    { table: 'player_notes', column: 'photo_url' },
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE = /^[^/?#\\]+$/;

/** [bucket, path] the new code reads the object from. */
export function destinationOf(item) {
    const [bucket, path] = item.from;
    const parts = path.split('/');
    const file = parts.at(-1);
    if (!file || !FILE.test(file) || path.includes('..')) throw new Error(`bad source path for ${item.id}`);
    if (item.kind === 'message') {
        if (bucket !== 'social-media' || parts.length !== 3 || parts[0] !== 'messages'
            || !UUID.test(item.conversation) || !UUID.test(item.message)) throw new Error(`bad message pin ${item.id}`);
        return ['messenger_media', `${item.conversation.toLowerCase()}/${file}`];
    }
    if (item.kind === 'bankroll') {
        if (bucket !== 'user-media' || parts.length !== 3 || parts[1] !== 'bankroll'
            || !UUID.test(parts[0]) || parts[0] !== item.owner) throw new Error(`bad bankroll pin ${item.id}`);
        return ['bankroll-private', path];
    }
    throw new Error(`unknown kind for ${item.id}`);
}

const enc = (s) => encodeURIComponent(s).replace(/%2F/g, '/');
export const publicUrl = (base, bucket, path) => `${base}/storage/v1/object/public/${enc(bucket)}/${enc(path)}`;
export const storedUrl = (base, bucket, path) => `${base}/storage/v1/object/authenticated/${bucket}/${path}`;

/** Every spelling of the old public address a row might hold. */
export function oldForms(base, item) {
    const [bucket, path] = item.from;
    return [...new Set([
        publicUrl(base, bucket, path),
        `${base}/storage/v1/object/public/${bucket}/${path}`,
    ])];
}

/** `value` with every old public address of `item` replaced by its stored private address. */
export function repoint(value, base, item) {
    const [tb, tp] = destinationOf(item);
    let next = value;
    for (const form of oldForms(base, item)) next = next.split(form).join(storedUrl(base, tb, tp));
    return next;
}

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Storage + PostgREST over fetch with the service key. */
export function supabaseRest({ url, key, fetchImpl = fetch }) {
    const base = String(url).replace(/\/+$/, '');
    const auth = { Authorization: `Bearer ${key}`, apikey: key };
    const call = (method, path, { body, headers } = {}) =>
        fetchImpl(`${base}${path}`, { method, headers: { ...auth, ...(headers || {}) }, body });
    const json = { 'Content-Type': 'application/json' };
    return {
        base,
        async bucket(id) {
            const r = await call('GET', `/storage/v1/bucket/${enc(id)}`);
            if (r.status === 400 || r.status === 404) return null;
            if (!r.ok) throw new Error(`bucket read: http ${r.status}`);
            return r.json();
        },
        async get(bucket, path) {
            const r = await call('GET', `/storage/v1/object/authenticated/${enc(bucket)}/${enc(path)}`);
            if (r.status === 400 || r.status === 404) return null;
            if (!r.ok) throw new Error(`object read: http ${r.status}`);
            return { bytes: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') || 'application/octet-stream' };
        },
        async put(bucket, path, bytes, type) {
            const r = await call('POST', `/storage/v1/object/${enc(bucket)}/${enc(path)}`, {
                body: bytes, headers: { 'Content-Type': type, 'x-upsert': 'false', 'Cache-Control': 'max-age=3600' },
            });
            if (!r.ok) throw new Error(`object write: http ${r.status}`);
        },
        async signedRead(bucket, path) {
            const r = await call('POST', `/storage/v1/object/sign/${enc(bucket)}/${enc(path)}`, { body: JSON.stringify({ expiresIn: 60 }), headers: json });
            if (!r.ok) throw new Error(`sign: http ${r.status}`);
            const { signedURL } = await r.json();
            const g = await fetchImpl(`${base}/storage/v1${signedURL}`);
            if (!g.ok) throw new Error(`signed read: http ${g.status}`);
            return Buffer.from(await g.arrayBuffer());
        },
        async publicStatus(bucket, path) {
            const r = await fetchImpl(`${publicUrl(base, bucket, path)}?cb=${Date.now()}`);
            return r.status;
        },
        async remove(bucket, path) {
            const r = await call('DELETE', `/storage/v1/object/${enc(bucket)}`, { body: JSON.stringify({ prefixes: [path] }), headers: json });
            if (!r.ok) throw new Error(`object delete: http ${r.status}`);
        },
        async select(table, columns, filters) {
            const qs = Object.entries(filters).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
            const r = await call('GET', `/rest/v1/${table}?select=${columns}&${qs}`);
            if (!r.ok) throw new Error(`${table} read: http ${r.status}`);
            return r.json();
        },
        /** PATCH one row only if `column` still equals `before`; returns rows written. */
        async patchIfUnchanged(table, id, column, before, after, { json: isJson = false } = {}) {
            const guard = isJson ? `${column}=eq.${encodeURIComponent(JSON.stringify(before))}` : `${column}=eq.${encodeURIComponent(before)}`;
            const r = await call('PATCH', `/rest/v1/${table}?id=eq.${id}&${guard}`, {
                body: JSON.stringify({ [column]: after }), headers: { ...json, Prefer: 'return=representation' },
            });
            if (!r.ok) throw new Error(`${table} update: http ${r.status}`);
            return (await r.json()).length;
        },
    };
}

/** The rows that name `item`'s public address, and what each becomes. */
export async function referencesOf(db, item) {
    const out = [];
    if (item.kind === 'message') {
        const rows = await db.select('social_messages', 'id,conversation_id,content', { id: `eq.${item.message}` });
        const row = rows[0];
        if (!row || row.conversation_id !== item.conversation) throw new Error(`object ${item.id}: its message is gone or moved`);
        const after = repoint(row.content ?? '', db.base, item);
        out.push({ table: 'social_messages', id: row.id, column: 'content', before: row.content, after });
        return out;
    }
    for (const site of BANKROLL_REFERENCE_SITES) {
        const rows = await db.select(site.table, `id,${site.column}`, { user_id: `eq.${item.owner}` });
        for (const row of rows) {
            const value = row[site.column];
            if (value == null) continue;
            if (site.json) {
                const text = JSON.stringify(value);
                const nextText = repoint(text, db.base, item);
                if (nextText !== text) out.push({ table: site.table, id: row.id, column: site.column, before: value, after: JSON.parse(nextText), json: true });
            } else if (typeof value === 'string') {
                const after = repoint(value, db.base, item);
                if (after !== value) out.push({ table: site.table, id: row.id, column: site.column, before: value, after });
            }
        }
    }
    return out;
}

/** One object, start to finish; idempotent. Returns the steps taken (or that would be). */
export async function moveOne(db, item, { apply }) {
    const [fb, fp] = item.from;
    const [tb, tp] = destinationOf(item);
    const steps = [];
    const src = await db.get(fb, fp);
    let dst = await db.get(tb, tp);
    if (!src && !dst) throw new Error(`object ${item.id}: neither the public original nor the private copy exists`);
    if (src && dst && sha256(src.bytes) !== sha256(dst.bytes)) throw new Error(`object ${item.id}: a different file already sits at the private path; refusing`);
    const want = sha256((src || dst).bytes);

    if (!dst) {
        steps.push('copy');
        if (apply) {
            await db.put(tb, tp, src.bytes, src.type);
            dst = await db.get(tb, tp);
            if (!dst || sha256(dst.bytes) !== want) throw new Error(`object ${item.id}: the copy did not read back with the same sha256`);
        }
    }
    if (dst) {
        if (sha256(await db.signedRead(tb, tp)) !== want) throw new Error(`object ${item.id}: the signed read of the copy has a different sha256`);
        steps.push('sha256-verified');
    }

    const refs = await referencesOf(db, item);
    const pending = refs.filter((ref) => JSON.stringify(ref.after) !== JSON.stringify(ref.before));
    if (item.kind === 'message' && !pending.length && !String(refs[0].before).includes(storedUrl(db.base, tb, tp))) {
        throw new Error(`object ${item.id}: its message names neither the old nor the new address`);
    }
    for (const ref of pending) {
        steps.push(`repoint:${ref.table}`);
        if (apply) {
            const n = await db.patchIfUnchanged(ref.table, ref.id, ref.column, ref.before, ref.after, { json: ref.json });
            if (n !== 1) throw new Error(`object ${item.id}: ${ref.table} row changed underneath; nothing deleted`);
        }
    }

    if (src) {
        steps.push('delete-public-original');
        if (apply) {
            // Only after the copy is proven and every row points at it.
            const left = (await referencesOf(db, item)).filter((ref) => JSON.stringify(ref.after) !== JSON.stringify(ref.before));
            if (left.length) throw new Error(`object ${item.id}: a row still names the public address; not deleting`);
            await db.remove(fb, fp);
            if ((await db.publicStatus(fb, fp)) === 200) throw new Error(`object ${item.id}: the public URL still answers after delete`);
            steps.push('public-url-gone');
        }
    }
    if (steps.length === 1 && steps[0] === 'sha256-verified') steps.push('already-moved');
    return steps;
}

export async function preconditions(db, { prMerged }) {
    const problems = [];
    if (prMerged !== true) problems.push(`World Hub #${WORLD_HUB_PR} is ${prMerged === false ? 'not merged' : 'not known to be merged'}; its readers must understand the private addresses first`);
    for (const id of PRIVATE_BUCKETS) {
        const meta = await db.bucket(id);
        if (!meta) problems.push(`bucket ${id} does not exist yet (install Club Arena #13173's migration first)`);
        else if (meta.public !== false) problems.push(`bucket ${id} is not private`);
    }
    return problems;
}

export async function run({ apply = false, db, prMerged, log = console.log, pinned = PINNED }) {
    if (apply) {
        const problems = await preconditions(db, { prMerged });
        if (problems.length) throw new Error(`refusing to apply: ${problems.join('; ')}`);
    }
    const results = [];
    for (const item of pinned) {
        try {
            const steps = await moveOne(db, item, { apply });
            log(`${item.id} ${item.kind} ${apply ? 'did' : 'would'}: ${steps.join(', ')}`);
            results.push({ id: item.id, ok: true, steps });
        } catch (e) {
            log(`${item.id} ${item.kind} FAILED: ${e.message}`);
            results.push({ id: item.id, ok: false, error: e.message });
        }
    }
    return results;
}

export async function worldHubPrMerged(fetchImpl = fetch, token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN) {
    try {
        const r = await fetchImpl(`https://api.github.com/repos/Smarter-Poker/Smarter-Poker-World-Hub/pulls/${WORLD_HUB_PR}`, {
            headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'world-hub-move-old-public-files', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        });
        if (!r.ok) return null;
        return (await r.json()).merged === true;
    } catch {
        return null;
    }
}

async function main(argv) {
    const extra = argv.filter((a) => a !== '--apply');
    if (extra.length) { console.error('usage: move-old-public-files-private.mjs [--apply]'); return 2; }
    const apply = argv.includes('--apply');
    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) { console.error('refusing: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be in the environment'); return 2; }
    const prMerged = await worldHubPrMerged();
    console.log(`${apply ? 'APPLY' : 'DRY RUN (pass --apply to move)'}; World Hub #${WORLD_HUB_PR} merged: ${prMerged ?? 'unknown'}`);
    let results;
    try {
        results = await run({ apply, db: supabaseRest({ url, key }), prMerged });
    } catch (e) {
        console.error(e.message);
        return 1;
    }
    const failed = results.filter((r) => !r.ok).length;
    console.log(`${results.length - failed} of ${results.length} object(s) ${apply ? 'moved or already moved' : 'planned'}; ${failed} failed`);
    return failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exit(await main(process.argv.slice(2)));
}
