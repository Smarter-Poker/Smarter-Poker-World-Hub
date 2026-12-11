/**
 * Draw or open a stored bankroll file through its SIGNED address (2026-12-11,
 * security lane X3). Private files (bankroll-private) are signed with the
 * owner's own session; older public files and local previews pass through.
 * No surface puts a stored private address in an element as stored.
 */
import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { BANKROLL_SIGNED_URL_TTL_SECONDS, isPrivateBankrollFile, signBankrollFile } from '../../lib/bankroll/privateFiles.mjs';

export function useBankrollFileSrc(url) {
    const key = typeof url === 'string' ? url : '';
    const needsSigning = isPrivateBankrollFile(key);
    const [state, setState] = useState({ key: null, src: null });
    useEffect(() => {
        if (!needsSigning) return undefined;
        let alive = true;
        let timer = null;
        const ask = () => signBankrollFile(supabase, key).then((src) => {
            if (!alive) return;
            setState({ key, src });
            if (src) timer = setTimeout(ask, (BANKROLL_SIGNED_URL_TTL_SECONDS - 60) * 1000);
        });
        ask();
        return () => { alive = false; if (timer) clearTimeout(timer); };
    }, [key, needsSigning]);
    if (!needsSigning) return key || null;
    return state.key === key ? state.src : null;
}

/** An <img> of a stored bankroll file; renders nothing until it is signed. */
export function BankrollFileImage({ url, alt = '', ...rest }) {
    const src = useBankrollFileSrc(url);
    if (!src) return <span role="img" aria-label={alt || 'Stored File'} data-file-state="pending" style={rest.style} />;
    return <img src={src} alt={alt} {...rest} />;
}

/** An <a> to a stored bankroll file; the href is the signed address. */
export function BankrollFileLink({ url, children, ...rest }) {
    const src = useBankrollFileSrc(url);
    return <a href={src || undefined} aria-disabled={src ? undefined : 'true'} {...rest}>{children}</a>;
}

/** Open a stored bankroll file in a new tab (signs a private one first). */
export async function openBankrollFile(url) {
    if (typeof window === 'undefined') return;
    // Open synchronously so the browser keeps the user gesture, then point it.
    // ('noopener' would make window.open return null, so the opener link is cut by hand.)
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    const src = await signBankrollFile(supabase, url);
    if (tab && src) tab.location.replace(src);
    else if (!tab && src) window.open(src, '_blank', 'noopener,noreferrer');
    else if (tab) tab.close();
}
