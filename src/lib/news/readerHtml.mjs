/**
 * Prepares a publisher's page for the in-app reader (pages/api/proxy.js).
 *
 * WHY THIS IS CAREFUL (2026-12-18). The reader returned 200 and full text for
 * every publisher, and three things were still broken for the person reading:
 *   - Poker.org and WSOP are client-side apps. On start they compare their own
 *     address with the one they were built for, find ours, and replace the
 *     finished article with an error screen. Their HTML already holds the whole
 *     story, so such a page is shown without its scripts.
 *   - We add <base href="publisher"> so pictures and styles resolve. Our own
 *     links were written as "/api/proxy?url=..." and so resolved against the
 *     publisher too: every link opened a page that does not exist. They carry
 *     our full address now.
 *   - A link to a site the reader may not fetch showed a raw error. It opens in
 *     a new tab.
 */
const PLAIN = /^(data:|javascript:|#|mailto:|tel:)/i;
/** Enough text in the HTML itself that the page does not need its scripts. */
const MIN_STORY_CHARS = 1200;

/** True for a page a client-side app (Next.js or Nuxt) will take over. */
export function isClientApp(html) {
    return /\/_next\/static\/|__NEXT_DATA__|id=["']__nuxt["']|window\.__NUXT__/.test(html);
}

function storyChars(html) {
    let total = 0;
    const bare = html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, '');
    for (const [, inner] of bare.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) total += inner.replace(/<[^>]+>/g, '').trim().length;
    return total;
}

/** The server-sent page without the app that would replace it. */
export function withoutAppScripts(html) {
    return html
        .replace(/<script\b[\s\S]*?<\/script>/gi, '')
        .replace(/<link\b[^>]*\b(?:rel=["']?modulepreload|as=["']?script)[^>]*>/gi, '')
        // Written for readers without scripts, which this now is.
        .replace(/<\/?noscript\b[^>]*>/gi, '');
}

/**
 * @param {string} html
 * @param {{ pageUrl: string, site: string, canRead: (host: string) => boolean }} options
 *   `site` is our own origin; `canRead` says which hosts the reader may fetch.
 */
export function readerHtml(html, { pageUrl, site, canRead }) {
    const origin = new URL(pageUrl).origin;
    const readerBase = `${site}/api/proxy?url=`;

    let out = html;
    if (isClientApp(out) && storyChars(out) >= MIN_STORY_CHARS) out = withoutAppScripts(out);

    // Pictures, styles and fonts load straight from the publisher.
    out = out.replace(/<base\b[^>]*>/gi, '').replace(/<head([^>]*)>/i, `<head$1><base href="${origin}/">`);

    const resolve = (raw) => {
        const value = raw.replace(/&amp;/g, '&').trim();
        if (!value || PLAIN.test(value)) return null;
        try {
            const url = new URL(value, pageUrl);
            return /^https?:$/.test(url.protocol) ? url : null;
        } catch {
            return null;
        }
    };

    out = out.replace(/<a(\s[^>]*?)href\s*=\s*(["'])([^"']*)\2([^>]*)>/gi, (match, before, _q, raw, after) => {
        if (raw.startsWith('#')) {
            // With a <base>, "#top" would leave the page.
            return `<a${before}href="${readerBase}${encodeURIComponent(pageUrl)}${raw.replace(/"/g, '')}"${after}>`;
        }
        const url = resolve(raw);
        if (!url) return match;
        if (canRead(url.hostname)) {
            const attributes = `${before}${after}`.replace(/\s(target|rel)\s*=\s*(["'])[^"']*\2/gi, '');
            return `<a${attributes.trimEnd()} href="${readerBase}${encodeURIComponent(url.href)}">`;
        }
        const attributes = `${before}${after}`.replace(/\s(target|rel)\s*=\s*(["'])[^"']*\2/gi, '');
        return `<a${attributes.trimEnd()} href="${url.href.replace(/&/g, '&amp;').replace(/"/g, '%22')}" target="_blank" rel="noopener noreferrer">`;
    });

    // Links a publisher's own script adds later.
    const host = new URL(pageUrl).hostname;
    const added = `
    <style>
    .sp-proxy-badge {
        position: fixed; bottom: 8px; right: 8px; z-index: 99999;
        background: rgba(0,0,0,0.7); color: #fff; padding: 4px 8px;
        border-radius: 4px; font-size: 10px; font-family: sans-serif;
        opacity: 0.5; pointer-events: none;
    }
    </style>
    <div class="sp-proxy-badge">via smarter.poker</div>
    <script>
    (function() {
        var reader = ${JSON.stringify(readerBase)};
        var host = ${JSON.stringify(host).replace(/</g, '\\u003c')};
        document.addEventListener('click', function(e) {
            var link = e.target.closest && e.target.closest('a');
            if (!link || !/^https?:/.test(link.href) || link.href.indexOf(reader) === 0) return;
            if (link.hostname !== host) { link.target = '_blank'; link.rel = 'noopener noreferrer'; return; }
            e.preventDefault();
            e.stopPropagation();
            window.location.href = reader + encodeURIComponent(link.href);
        }, true);
    })();
    </script>
    `;
    return /<\/body>/i.test(out) ? out.replace(/<\/body>/i, () => `${added}</body>`) : out + added;
}
