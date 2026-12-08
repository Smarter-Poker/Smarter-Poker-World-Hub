/**
 * MESSENGER ATTACHMENTS ARE PRIVATE (2026-12-08, security review F5.10).
 *
 * Club Arena migration 20261208203935 makes the `messenger_media` bucket
 * private: an object is readable only by a participant of the conversation
 * whose id is the object's first folder (fn_messenger_media_participant), and
 * only a participant may upload there. A public URL for it then answers
 * 400/404, and before that change any holder of the link could fetch an
 * attachment for ever, whatever happened to the conversation.
 *
 * So a message stores the object PATH ("<conversation id>/<file>"), never a
 * URL, and the reader asks Supabase for a short-lived signed URL with its own
 * session. Storage checks the participant policy on that request, so a
 * non-participant gets no URL at all. Messages written before this change
 * hold a full public URL; `messengerMediaPathFrom` recovers the path from it
 * so they are signed the same way.
 *
 * Fail closed: a value that names messenger_media but cannot be signed shows
 * no media, never the stored URL.
 */

export const MESSENGER_MEDIA_BUCKET = 'messenger_media';

/** Signed links last five minutes; a rendered image is already loaded by then. */
export const MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS = 300;

/** A signed URL is reused until this many seconds before it expires. */
const REUSE_MARGIN_SECONDS = 60;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const OBJECT_PATH = new RegExp(`^${UUID}/[^/?#\\\\]+$`, 'i');
const STORAGE_URL = new RegExp(
  `/storage/v1/object/(?:public|sign|authenticated)/${MESSENGER_MEDIA_BUCKET}/([^?#]+)`,
  'i',
);

/** The object path an upload to a conversation is stored under, or null. */
export function messengerMediaObjectPath(conversationId, fileName, { now = Date.now(), random = Math.random } = {}) {
  const conversation = String(conversationId || '').trim();
  if (!new RegExp(`^${UUID}$`, 'i').test(conversation)) return null;
  const rawExt = String(fileName || '').includes('.') ? String(fileName).split('.').pop() : '';
  const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  const token = random().toString(36).slice(2, 9) || '0';
  return `${conversation.toLowerCase()}/${Math.floor(Number(now) || 0)}-${token}.${ext}`;
}

function rawValue(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'object') return String(value.path || value.url || '').trim();
  return '';
}

/**
 * The messenger_media object path a stored message value refers to: a bare
 * path (new messages), `messenger_media/<path>`, or a full public or signed
 * storage URL (messages written before 2026-12-08). Null for anything else.
 */
export function messengerMediaPathFrom(value) {
  const raw = rawValue(value);
  if (!raw) return null;
  let candidate = null;
  if (OBJECT_PATH.test(raw)) {
    candidate = raw;
  } else if (raw.toLowerCase().startsWith(`${MESSENGER_MEDIA_BUCKET}/`)) {
    candidate = raw.slice(MESSENGER_MEDIA_BUCKET.length + 1);
  } else {
    const match = raw.match(STORAGE_URL);
    if (match) {
      try { candidate = decodeURIComponent(match[1]); } catch { candidate = null; }
    }
  }
  return candidate && OBJECT_PATH.test(candidate) ? candidate : null;
}

/**
 * A URL that is NOT a messenger attachment and may be shown as it is (a GIF
 * from the picker, a map image, a local preview). Null for a messenger_media
 * reference and for anything that is not http(s) or blob.
 */
export function externalMediaUrl(value) {
  const raw = rawValue(value);
  if (!raw || messengerMediaPathFrom(raw)) return null;
  if (STORAGE_URL.test(raw)) return null;
  return /^(https?:|blob:)/i.test(raw) ? raw : null;
}

const signedCache = new Map();

/** Forget every cached signed URL (sign-out, tests). */
export function clearMessengerMediaSignedUrls() {
  signedCache.clear();
}

/**
 * A short-lived signed URL for one messenger_media object, asked for with the
 * reader's own session so storage applies the participant policy. Null when
 * the reader may not see it or the request fails.
 */
export async function signMessengerMediaPath(storageClient, path, {
  ttlSeconds = MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS,
  now = Date.now,
} = {}) {
  const objectPath = messengerMediaPathFrom(path);
  if (!objectPath || !storageClient?.storage?.from) return null;
  const cached = signedCache.get(objectPath);
  if (cached && cached.expiresAt - REUSE_MARGIN_SECONDS * 1000 > now()) return cached.url;
  try {
    const { data, error } = await storageClient.storage
      .from(MESSENGER_MEDIA_BUCKET)
      .createSignedUrl(objectPath, ttlSeconds);
    const url = data?.signedUrl || null;
    if (error || !url) {
      signedCache.delete(objectPath);
      return null;
    }
    signedCache.set(objectPath, { url, expiresAt: now() + ttlSeconds * 1000 });
    return url;
  } catch {
    signedCache.delete(objectPath);
    return null;
  }
}

/**
 * What to put in an <img>/<video> src for a stored message value: a signed
 * URL for a messenger attachment, the URL itself for an external image, or
 * null (show nothing) when neither applies.
 */
export async function resolveMessengerMediaSrc(storageClient, value, options) {
  if (messengerMediaPathFrom(value)) return signMessengerMediaPath(storageClient, value, options);
  return externalMediaUrl(value);
}
