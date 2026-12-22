/**
 * Which smarter.poker paths players can open. Pure, with no imports, because
 * the magazine's web renderer runs in the browser: the feature wire that also
 * uses this reaches the vault harvester and its server-only modules, so the
 * renderer must never import the wire itself (a browser build cannot load
 * node:crypto, node:dns or sharp). Law FL C1 keeps the renderer's import graph
 * free of server modules.
 */

/** Routes players never see: staff, operator, simulated-player and test pages. */
export const INTERNAL_PATH_RE =
    /^\/(?:api|admin|commander|horses|auth|clear-cache|sandbox|debug)(?:[/?#]|$)|^\/hub\/(?:admin|reset-auth|header-test|god-mode-demo|godmode|reliability|horses)(?:[/?#]|$)/i;

export function isInternalPath(path) {
    return INTERNAL_PATH_RE.test(path == null ? '' : String(path));
}
