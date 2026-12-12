/**
 * BANKROLL FILES ARE PRIVATE (2026-12-11, security lane X3).
 *
 * Receipts, W-2G photos, dealer documents and session photos were uploaded to
 * user-media/<uid>/bankroll/, a PUBLIC bucket: anyone holding a link could
 * read a tax form for ever. New uploads go to `bankroll-private` (Club Arena
 * migration 20261211141644): private, and its four storage rules let an
 * account read, write and delete only objects under its own id.
 *
 * A row stores the object's AUTHENTICATED storage address (an https URL that
 * opens nothing without a session). Every reader asks for a short-lived signed
 * URL with the owner's own session, so storage applies the owner rule; a file
 * stored before this change keeps its public URL and is shown as it was
 * (existing files are never moved or deleted).
 */

export const BANKROLL_PRIVATE_BUCKET = 'bankroll-private';
export const BANKROLL_SIGNED_URL_TTL_SECONDS = 300;

const STORAGE_REF = /\/storage\/v1\/object\/(public|authenticated|sign)\/([^/?#]+)\/([^?#]+)/;

/** { bucket, path, access } for one of our storage URLs, or null. */
export function bankrollStorageRef(url) {
    if (typeof url !== 'string' || !url) return null;
    let pathname;
    try { pathname = new URL(url).pathname; } catch { return null; }
    const match = STORAGE_REF.exec(pathname);
    if (!match) return null;
    let path;
    try { path = decodeURIComponent(match[3]); } catch { return null; }
    if (!path || path.includes('..')) return null;
    return { access: match[1], bucket: match[2], path };
}

/** Is this a file in the private bankroll bucket? */
export function isPrivateBankrollFile(url) {
    return bankrollStorageRef(url)?.bucket === BANKROLL_PRIVATE_BUCKET;
}

/**
 * The stored address of a private bankroll object, built from the client's
 * own (public-form) URL for the same path, so no project URL is hard-coded.
 */
export function bankrollStoredUrl(publicFormUrl) {
    if (typeof publicFormUrl !== 'string') return null;
    const stored = publicFormUrl.replace(
        `/storage/v1/object/public/${BANKROLL_PRIVATE_BUCKET}/`,
        `/storage/v1/object/authenticated/${BANKROLL_PRIVATE_BUCKET}/`,
    );
    return stored !== publicFormUrl && /^https:\/\//i.test(stored) ? stored : null;
}

/**
 * What to put in an <img> src or a link for a stored bankroll file: a signed
 * URL (asked with the caller's own session) for a private file, the URL itself
 * for an older public one or a local preview, null when it cannot be signed.
 */
export async function signBankrollFile(client, url, { ttlSeconds = BANKROLL_SIGNED_URL_TTL_SECONDS } = {}) {
    if (typeof url !== 'string' || !url) return null;
    const ref = bankrollStorageRef(url);
    if (!ref || ref.bucket !== BANKROLL_PRIVATE_BUCKET) {
        return /^(https:|blob:|data:image\/)/i.test(url) ? url : null;
    }
    if (!client?.storage?.from) return null;
    try {
        const { data, error } = await client.storage.from(BANKROLL_PRIVATE_BUCKET).createSignedUrl(ref.path, ttlSeconds);
        return error || !data?.signedUrl ? null : data.signedUrl;
    } catch {
        return null;
    }
}

/**
 * Server side (service role): sign a private file ONLY when it sits under the
 * given owner's own folder. Used by the tax packet, whose links must open from
 * a downloaded PDF; anything outside the owner's folder is left unlinked.
 */
export async function signOwnedBankrollFile(serviceClient, ownerId, url, ttlSeconds) {
    const ref = bankrollStorageRef(url);
    if (!ref || ref.bucket !== BANKROLL_PRIVATE_BUCKET) return url || '';
    if (!ownerId || !ref.path.startsWith(`${ownerId}/`)) return '';
    const signed = await signBankrollFile(serviceClient, url, { ttlSeconds });
    return signed || '';
}
