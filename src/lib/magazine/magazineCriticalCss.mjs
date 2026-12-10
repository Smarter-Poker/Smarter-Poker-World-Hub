/**
 * MAGAZINE ROUTE-SCOPED STYLESHEET (2026-12-10).
 *
 * Every page loads the one site-wide stylesheet that pages/_app.js builds
 * (about 1.2 MB of CSS covering every world of the site). On a phone that
 * file was the magazine's Largest Contentful Paint: PageSpeed measured about
 * 950 ms of render blocking on it, so the issue page sat at LCP 3.8 s even
 * after every magazine image was made light.
 *
 * Next only allows global CSS to be imported from pages/_app.js, so the
 * magazine cannot simply stop importing the site-wide sheet. Instead, ONLY on
 * the magazine routes, pages/_document.js:
 *
 *   1. renders the page as usual and collects every class and id in the
 *      server HTML (plus the body's world class);
 *   2. keeps just the rules of the site-wide sheet that can match those
 *      (selectors whose classes and ids all appear in the page), and inlines
 *      that trimmed stylesheet in <head>;
 *   3. loads the full site-wide sheet without blocking first paint, so the
 *      styles for anything that appears later (menus, dialogs, Reader View)
 *      still arrive, in the same order and with the same rules.
 *
 * Every step fails safe: if the sheet cannot be read, or the trimmed result
 * is not clearly smaller, the page is rendered exactly as before, with the
 * normal blocking stylesheet. Every other route is untouched.
 *
 * Pinned by __tests__/magazine-critical-css.law.test.mjs.
 */

import postcss from 'postcss';

export { MAGAZINE_CRITICAL_CSS_ROUTES, isMagazineCriticalCssRoute } from './magazineCriticalCssRoutes.mjs';

/** Hosts the stylesheet may be fetched from when it is not on local disk. */
const ALLOWED_FETCH_HOSTS = new Set(['smarter.poker', 'www.smarter.poker', 'localhost', '127.0.0.1']);

/** The only file names the loader will read: a hashed Next CSS chunk. */
const CSS_FILE_PATTERN = /^static\/css\/[A-Za-z0-9_-]+\.css$/;

/** Give up when the trimmed sheet would still be this large (bytes). */
export const MAX_CRITICAL_CSS_BYTES = 260 * 1024;

const FETCH_TIMEOUT_MS = 2500;

/**
 * A url() to a PNG, JPEG or GIF image. Declarations that use one are left to
 * the full sheet (see trimStylesheet). WebP, AVIF and SVG decorations are
 * small and stay; fonts live in @font-face, which this never touches.
 */
export const RASTER_URL_PATTERN = /url\(\s*['"]?[^'")]*\.(?:png|jpe?g|gif)(?:[?#][^'")]*)?['"]?\s*\)/i;

// ---------------------------------------------------------------------------
// Tokens in the page
// ---------------------------------------------------------------------------

/**
 * Every class and id in a rendered HTML string. Attribute values are read the
 * way React writes them (double quotes, entities for quotes inside).
 */
export function collectHtmlTokens(html, extraClasses = []) {
    const classes = new Set();
    const ids = new Set();
    const text = String(html || '');
    const attr = /\s(class|id)="([^"]*)"/g;
    let m;
    while ((m = attr.exec(text))) {
        const value = decodeEntities(m[2]);
        if (m[1] === 'class') {
            for (const token of value.split(/\s+/)) if (token) classes.add(token);
        } else if (value) {
            ids.add(value);
        }
    }
    for (const extra of extraClasses) {
        for (const token of String(extra || '').split(/\s+/)) if (token) classes.add(token);
    }
    return { classes, ids };
}

function decodeEntities(value) {
    return value
        .replace(/&quot;/g, '"')
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

// ---------------------------------------------------------------------------
// Selector matching
// ---------------------------------------------------------------------------

/** Undo CSS identifier escapes: `md\:flex` -> `md:flex`, `\31 0` -> `10`. */
export function unescapeCssIdentifier(ident) {
    return ident.replace(/\\([0-9a-fA-F]{1,6})\s?|\\([\s\S])/g, (_, hex, ch) => {
        if (hex) {
            const code = parseInt(hex, 16);
            return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
        }
        return ch;
    });
}

/** Remove the contents of functional pseudo-classes, which never have to match. */
function stripFunctionalPseudos(selector) {
    let out = '';
    let depth = 0;
    for (let i = 0; i < selector.length; i += 1) {
        const ch = selector[i];
        if (ch === '\\' && i + 1 < selector.length) {
            if (depth === 0) out += ch + selector[i + 1];
            i += 1;
            continue;
        }
        if (ch === '(') {
            depth += 1;
            continue;
        }
        if (ch === ')') {
            if (depth > 0) depth -= 1;
            continue;
        }
        if (depth === 0) out += ch;
    }
    return out;
}

/** Remove attribute selectors, whose values can hold dots and hashes. */
function stripAttributeSelectors(selector) {
    return selector.replace(/\[(?:[^\]\\"']|\\.|"[^"]*"|'[^']*')*\]/g, '');
}

const CLASS_OR_ID = /([.#])((?:[A-Za-z0-9_ -￿-]|\\[0-9a-fA-F]{1,6}\s?|\\[^0-9a-fA-F\n])+)/g;

/**
 * True when every class and id a selector requires is present in the page.
 * Rules that name only elements, attributes or pseudo-classes always match.
 * Over-keeping is safe (the full sheet follows); under-keeping only delays a
 * style until the full sheet arrives.
 */
export function selectorCanMatch(selector, tokens) {
    const bare = stripAttributeSelectors(stripFunctionalPseudos(selector));
    CLASS_OR_ID.lastIndex = 0;
    let m;
    while ((m = CLASS_OR_ID.exec(bare))) {
        const name = unescapeCssIdentifier(m[2]);
        if (m[1] === '.' && !tokens.classes.has(name)) return false;
        if (m[1] === '#' && !tokens.ids.has(name)) return false;
    }
    return true;
}

function splitSelectorList(selector) {
    const parts = [];
    let depth = 0;
    let quote = null;
    let start = 0;
    for (let i = 0; i < selector.length; i += 1) {
        const ch = selector[i];
        if (ch === '\\') {
            i += 1;
            continue;
        }
        if (quote) {
            if (ch === quote) quote = null;
            continue;
        }
        if (ch === '"' || ch === "'") quote = ch;
        else if (ch === '(' || ch === '[') depth += 1;
        else if (ch === ')' || ch === ']') depth -= 1;
        else if (ch === ',' && depth === 0) {
            parts.push(selector.slice(start, i));
            start = i + 1;
        }
    }
    parts.push(selector.slice(start));
    return parts.map((p) => p.trim()).filter(Boolean);
}

// ---------------------------------------------------------------------------
// Trimming a stylesheet
// ---------------------------------------------------------------------------

const parsedCache = new Map();

function parseCached(cssText) {
    const key = cssText.length + ':' + cssText.slice(0, 64) + cssText.slice(-64);
    let root = parsedCache.get(key);
    if (!root) {
        root = postcss.parse(cssText);
        parsedCache.clear();
        parsedCache.set(key, root);
    }
    return root;
}

/**
 * Keep the rules of `cssText` that can apply to a page with these tokens.
 * Order is preserved, so the cascade is the same as the full sheet's.
 */
export function trimStylesheet(cssText, tokens) {
    const root = parseCached(cssText).clone();
    const usedAnimationNames = new Set();

    root.walkRules((rule) => {
        const parent = rule.parent;
        if (parent && parent.type === 'atrule' && /keyframes$/i.test(parent.name)) return;
        const kept = splitSelectorList(rule.selector).filter((s) => selectorCanMatch(s, tokens));
        if (kept.length === 0) {
            rule.remove();
            return;
        }
        if (kept.length !== splitSelectorList(rule.selector).length) rule.selector = kept.join(',');
        rule.walkDecls(/^(-webkit-)?animation(-name)?$/i, (decl) => {
            for (const word of decl.value.split(/[\s,]+/)) if (word) usedAnimationNames.add(word);
        });
        // PNG, JPEG and GIF decorations (button plates, panel frames) wait for
        // the full sheet. Kept here, the browser downloads them the moment the
        // page lays out, alongside the cover photo, and on a phone that
        // competition was most of the cover's delay (PageSpeed, 2026-12-10:
        // two 55 KB button-plate PNGs for the sign-up box at the foot of the
        // page). The full sheet restores them once the cover has loaded.
        rule.walkDecls((decl) => {
            if (RASTER_URL_PATTERN.test(decl.value)) decl.remove();
        });
        if (!rule.nodes || rule.nodes.length === 0) rule.remove();
    });

    root.walkAtRules((atRule) => {
        if (/keyframes$/i.test(atRule.name) && !usedAnimationNames.has(atRule.params.trim())) {
            atRule.remove();
        }
    });

    // Drop wrappers (@media, @supports, @layer, @container) left empty.
    let removed = true;
    while (removed) {
        removed = false;
        root.walkAtRules((atRule) => {
            if (atRule.nodes && atRule.nodes.length === 0) {
                atRule.remove();
                removed = true;
            }
        });
    }

    return root.toString();
}

// ---------------------------------------------------------------------------
// Reading the site-wide stylesheet
// ---------------------------------------------------------------------------

const cssTextCache = new Map();
const pending = new Map();

export function isLoadableCssFile(file) {
    return CSS_FILE_PATTERN.test(String(file || ''));
}

/** The cached text of a CSS chunk, or null when it has not been read yet. */
export function cachedCssText(file) {
    return cssTextCache.get(file) ?? null;
}

/**
 * Read a CSS chunk once per server instance: from the local build output when
 * it is there (next start, the build), otherwise from the site's own origin.
 * Resolves to null on any failure; never throws.
 */
export function loadCssText(file, origin) {
    if (!isLoadableCssFile(file)) return Promise.resolve(null);
    if (cssTextCache.has(file)) return Promise.resolve(cssTextCache.get(file));
    if (pending.has(file)) return pending.get(file);
    const job = (async () => {
        try {
            const fromDisk = await readFromDisk(file);
            if (fromDisk) return remember(file, fromDisk);
            const fetchOrigin = safeOrigin(origin);
            if (!fetchOrigin || typeof fetch !== 'function') return null;
            const controller = typeof AbortController === 'function' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
            try {
                const res = await fetch(`${fetchOrigin}/_next/${file}`, controller ? { signal: controller.signal } : undefined);
                if (!res.ok) return null;
                const type = res.headers.get('content-type') || '';
                if (!/text\/css/i.test(type)) return null;
                return remember(file, await res.text());
            } finally {
                if (timer) clearTimeout(timer);
            }
        } catch {
            return null;
        } finally {
            pending.delete(file);
        }
    })();
    pending.set(file, job);
    return job;
}

function remember(file, text) {
    if (typeof text !== 'string' || text.length === 0) return null;
    cssTextCache.set(file, text);
    return text;
}

async function readFromDisk(file) {
    try {
        const [{ readFile }, path] = await Promise.all([import('node:fs/promises'), import('node:path')]);
        return await readFile(path.join(process.cwd(), '.next', file), 'utf8');
    } catch {
        return null;
    }
}

/** Only our own hosts. The Host header never chooses where we fetch from. */
export function safeOrigin(origin) {
    try {
        const url = new URL(String(origin || ''));
        if (!ALLOWED_FETCH_HOSTS.has(url.hostname)) return null;
        if (url.protocol !== 'https:' && !(url.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(url.hostname))) {
            return null;
        }
        return url.origin;
    } catch {
        return null;
    }
}

/** The origin of an incoming request, as seen behind Vercel's proxy. */
export function requestOrigin(req) {
    const headers = (req && req.headers) || {};
    const host = String(headers['x-forwarded-host'] || headers.host || '').split(',')[0].trim();
    if (!host) return null;
    const proto = String(headers['x-forwarded-proto'] || (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https'))
        .split(',')[0]
        .trim();
    return `${proto}://${host}`;
}

/**
 * The trimmed stylesheet for the shared (site-wide) CSS files, or null to fall
 * back to the normal blocking links. Synchronous: uses only cached sheets.
 */
const trimmedCache = new Map();
const TRIMMED_CACHE_LIMIT = 24;

function tokenKey(tokens) {
    return [...tokens.classes].sort().join(' ') + '#' + [...tokens.ids].sort().join(' ');
}

export function buildCriticalCss(sharedCssFiles, tokens) {
    if (!Array.isArray(sharedCssFiles) || sharedCssFiles.length === 0) return null;
    const cacheKey = sharedCssFiles.join('|') + '@' + tokenKey(tokens);
    if (trimmedCache.has(cacheKey)) return trimmedCache.get(cacheKey);
    const result = buildCriticalCssUncached(sharedCssFiles, tokens);
    if (trimmedCache.size >= TRIMMED_CACHE_LIMIT) trimmedCache.delete(trimmedCache.keys().next().value);
    trimmedCache.set(cacheKey, result);
    return result;
}

function buildCriticalCssUncached(sharedCssFiles, tokens) {
    const parts = [];
    let fullBytes = 0;
    for (const file of sharedCssFiles) {
        const text = cachedCssText(file);
        if (!text) return null;
        fullBytes += text.length;
        try {
            parts.push(trimStylesheet(text, tokens));
        } catch {
            return null;
        }
    }
    const css = parts.join('\n');
    if (css.length > MAX_CRITICAL_CSS_BYTES || css.length > fullBytes * 0.5) return null;
    // Never let a stylesheet close the <style> element it is inlined in.
    return css.replace(/<\/style/gi, '<\\/style');
}

// ---------------------------------------------------------------------------
// The _document entry point
// ---------------------------------------------------------------------------

/**
 * Called from pages/_document.js getInitialProps on the magazine routes.
 * Collects the page's tokens, warms the stylesheet cache from the build
 * manifest when it is readable, and returns `plan(sharedCssFiles)`, which
 * <Head> calls synchronously: it returns { css, deferredFiles } when the
 * trimmed sheet is ready, or null (and starts loading the sheets for the next
 * request) so the page renders with Next's normal links.
 */
export async function prepareMagazineCriticalCss({ html, extraClasses = [], req } = {}) {
    if (!html) return null;
    const tokens = collectHtmlTokens(html, extraClasses);
    const origin = requestOrigin(req);
    const manifestFiles = await sharedCssFilesFromManifest();
    if (manifestFiles && manifestFiles.length) {
        await Promise.all(manifestFiles.map((f) => loadCssText(f, origin)));
    }
    return {
        plan(sharedCssFiles) {
            const files = (sharedCssFiles || []).filter(isLoadableCssFile);
            if (files.length === 0 || files.length !== (sharedCssFiles || []).length) return null;
            const missing = files.filter((f) => !cachedCssText(f));
            if (missing.length) {
                for (const f of missing) loadCssText(f, origin);
                return null;
            }
            const css = buildCriticalCss(files, tokens);
            return css ? { css, deferredFiles: files } : null;
        },
    };
}

let manifestCssFiles;

async function sharedCssFilesFromManifest() {
    if (manifestCssFiles !== undefined) return manifestCssFiles;
    try {
        const [{ readFile }, path] = await Promise.all([import('node:fs/promises'), import('node:path')]);
        const manifest = JSON.parse(await readFile(path.join(process.cwd(), '.next', 'build-manifest.json'), 'utf8'));
        const app = (manifest && manifest.pages && manifest.pages['/_app']) || [];
        manifestCssFiles = app.filter((f) => typeof f === 'string' && f.endsWith('.css'));
    } catch {
        manifestCssFiles = null;
    }
    return manifestCssFiles;
}
