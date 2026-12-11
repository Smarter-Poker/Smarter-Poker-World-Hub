/**
 * The routes whose site-wide stylesheet is inlined as a trimmed critical
 * sheet (see magazineCriticalCss.mjs). Kept in its own tiny module so
 * pages/_document.js can test the route on every request without loading the
 * CSS parser for any other page.
 */
import inlineScripts from '../security/inlineScripts.js';

const { MAGAZINE_FULL_CSS_LOADER_SCRIPT } = inlineScripts;

export const MAGAZINE_CRITICAL_CSS_ROUTES = Object.freeze(['/hub/magazine', '/hub/magazine/[issue]']);

export function isMagazineCriticalCssRoute(pathname) {
    return MAGAZINE_CRITICAL_CSS_ROUTES.includes(String(pathname || ''));
}

/**
 * The inline script that loads the full site-wide sheet without blocking
 * first paint. A stylesheet inserted by script does not block rendering; it is
 * placed directly after the trimmed sheet, where Next's own link stood, so the
 * cascade order matches the normal page. It starts as a print sheet, which the
 * browser fetches at low priority so it never competes with the cover photo,
 * and switches to every medium once loaded. `data-n-g` marks it as the global
 * sheet exactly as Next's link was marked.
 *
 * The loader script that inserts the full stylesheet(s). Its text is constant
 * (it reads the URLs from the trimmed sheet's data-full-css attribute) so the
 * Content-Security-Policy can name it by hash; it lives with the site's other
 * inline scripts in src/lib/security/inlineScripts.js. The argument is
 * ignored and kept only so existing callers read the same.
 */
export function fullCssLoaderScript() {
    return MAGAZINE_FULL_CSS_LOADER_SCRIPT;
}
