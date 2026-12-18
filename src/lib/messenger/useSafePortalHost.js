import { useEffect, useState } from 'react';

/**
 * Creates a dedicated owned portal container appended to `document.body`
 * while `active` is true, and detaches it safely via `host.remove()` on cleanup.
 *
 * Why: Portaling directly into `document.body` (`createPortal(node, document.body)`)
 * forces React's fiber commit phase to execute `document.body.removeChild(child)`
 * on unmount. Browser auto-translate (`<font>` wrapping), password managers, and
 * extensions frequently mutate or reparent direct children of `document.body`,
 * causing `NotFoundError: Failed to execute 'removeChild' on 'Node': The node to
 * be removed is not a child of this node`.
 *
 * Isolating the portal inside an owned `<div translate="no" class="notranslate">`
 * gives React exclusive ownership of the container's child list while `host.remove()`
 * detaches the wrapper safely without throwing if already detached.
 */
export function createSafePortalHost(doc, { name = 'messenger', childOverlay = false } = {}) {
    if (!doc || !doc.body || typeof doc.createElement !== 'function') return null;
    const host = doc.createElement('div');
    host.setAttribute('data-sp-portal-root', name);
    host.setAttribute('translate', 'no');
    host.className = 'notranslate';
    if (childOverlay) {
        host.setAttribute('data-world-command-child-overlay', 'true');
    }
    doc.body.appendChild(host);
    return host;
}

export function removeSafePortalHost(host) {
    if (!host) return;
    try {
        if (typeof host.remove === 'function') {
            host.remove();
        } else if (host.parentNode && typeof host.parentNode.removeChild === 'function') {
            host.parentNode.removeChild(host);
        }
    } catch {
        /* Defensive: external DOM mutation already detached the host */
    }
}

export function useSafePortalHost(active = true, options = {}) {
    const { name = 'messenger', childOverlay = false } = options;
    const [host, setHost] = useState(null);

    useEffect(() => {
        if (!active || typeof document === 'undefined' || !document.body) {
            setHost(null);
            return undefined;
        }
        const el = createSafePortalHost(document, { name, childOverlay });
        setHost(el);
        return () => {
            removeSafePortalHost(el);
        };
    }, [active, name, childOverlay]);

    return host;
}
