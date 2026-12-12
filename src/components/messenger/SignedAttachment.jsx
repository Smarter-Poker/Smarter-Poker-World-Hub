/**
 * Elements that draw a Messenger attachment from its SIGNED source
 * (2026-12-11, security lane X3). Used where an attachment is drawn outside a
 * thread bubble (the Conversation Info shared-media drawer and its viewer), so
 * no surface puts a stored messenger_media address or a pre-change public
 * social-media/messages URL in an element as stored.
 */
import React, { useEffect } from 'react';
import MediaViewer from './MediaViewer';
import { useMessageAttachmentSrc } from '../../lib/messenger/useMessageAttachmentSrc';

export function SignedAttachmentImage({ url, transform, alt, style, ...rest }) {
    const { src, status } = useMessageAttachmentSrc(url);
    if (!src) return <span role="img" aria-label={status === 'pending' ? 'Loading' : 'Attachment Unavailable'} data-attachment-state={status} style={{ display: 'block', ...style }} />;
    return <img src={transform ? transform(src) : src} alt={alt} style={style} {...rest} />;
}

export function SignedAttachmentVideo({ url, transform, style, ...rest }) {
    const { src, status } = useMessageAttachmentSrc(url);
    if (!src) return <span aria-label={status === 'pending' ? 'Loading' : 'Attachment Unavailable'} data-attachment-state={status} style={{ display: 'block', ...style }} />;
    return <video src={transform ? transform(src) : src} style={style} {...rest} />;
}

export function SignedMediaViewer({ url, ...rest }) {
    const { src, status } = useMessageAttachmentSrc(url);
    const { onClose } = rest;
    // A viewer for an attachment the reader may not see closes itself.
    useEffect(() => { if (status === 'unavailable') onClose?.(); }, [status, onClose]);
    if (!src) return null;
    return <MediaViewer url={src} {...rest} />;
}
