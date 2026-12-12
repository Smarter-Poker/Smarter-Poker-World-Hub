/**
 * THE SOURCE A MESSAGE ATTACHMENT IS DRAWN FROM (2026-12-11, security lane X3).
 *
 * A message stores one of three things (src/lib/messenger/privateMessengerMedia.mjs):
 *   - a messenger_media address (private): signed with the reader's own session;
 *   - a pre-2026-12-11 social-media/messages URL: signed by the
 *     participant-only route /api/messenger/attachment-url;
 *   - an outside https URL (a GIF from the picker) or a blob preview: as is.
 *
 * Every renderer (thread bubble, dock, shared-media drawer) draws from this
 * hook, so none of them puts a stored address in an <img> directly. The
 * signed URL is re-asked shortly before it expires, so a bubble left open for
 * a long time still opens in the viewer.
 *
 * status: 'pending' while asking, 'ready' with a src, 'unavailable' when the
 * reader may not see it (render "Attachment Unavailable", never the stored URL).
 */
import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { authedFetch } from '../authUtils';
import {
    LEGACY_MESSAGE_ATTACHMENT_ROUTE,
    MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS,
    legacyMessageAttachmentPathFrom,
    messengerMediaPathFrom,
    resolveMessageAttachmentSrc,
} from './privateMessengerMedia.mjs';

/** Ask the participant-only route for a signed URL of a legacy attachment. */
export async function fetchLegacyMessageAttachment(url) {
    const response = await authedFetch(LEGACY_MESSAGE_ATTACHMENT_ROUTE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
    });
    if (!response.ok) return null;
    const body = await response.json().catch(() => null);
    return body && body.success ? { signedUrl: body.signedUrl, expiresIn: body.expiresIn } : null;
}

/** True when the value needs asking for (private or legacy), so the caller shows a placeholder first. */
export function attachmentNeedsSigning(value) {
    return Boolean(messengerMediaPathFrom(value) || legacyMessageAttachmentPathFrom(value));
}

export function useMessageAttachmentSrc(value) {
    const key = typeof value === 'string' ? value : String(value?.path || value?.url || '');
    const signed = attachmentNeedsSigning(key);
    const [state, setState] = useState(() => (signed
        ? { key, src: null, status: 'pending' }
        : { key, src: key || null, status: key ? 'ready' : 'unavailable' }));

    useEffect(() => {
        if (!signed) {
            setState({ key, src: key || null, status: key ? 'ready' : 'unavailable' });
            return undefined;
        }
        let alive = true;
        let timer = null;
        const ask = () => {
            resolveMessageAttachmentSrc(key, { storageClient: supabase, fetchLegacy: fetchLegacyMessageAttachment })
                .then((src) => {
                    if (!alive) return;
                    setState({ key, src: src || null, status: src ? 'ready' : 'unavailable' });
                    // Re-ask a minute before the five-minute link expires.
                    if (src) timer = setTimeout(ask, Math.max(30, MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS - 60) * 1000);
                })
                .catch(() => { if (alive) setState({ key, src: null, status: 'unavailable' }); });
        };
        setState({ key, src: null, status: 'pending' });
        ask();
        return () => { alive = false; if (timer) clearTimeout(timer); };
    }, [key, signed]);

    return state.key === key ? state : { key, src: null, status: signed ? 'pending' : (key ? 'ready' : 'unavailable') };
}
