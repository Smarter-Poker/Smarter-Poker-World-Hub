import { useState } from 'react';

/** Fills its box with a club's picture, or with its initial when there is none or it no longer loads. */
export default function ClubPicture({ src, name, initial = (name || 'C').charAt(0).toUpperCase() }) {
    const [missing, setMissing] = useState(null);
    if (!src || missing === src) return <span aria-hidden="true">{initial}</span>;
    return <img src={src} alt="" onError={() => setMissing(src)}
        style={{ width: '100%', height: '100%', borderRadius: 'inherit', objectFit: 'cover' }} />;
}
