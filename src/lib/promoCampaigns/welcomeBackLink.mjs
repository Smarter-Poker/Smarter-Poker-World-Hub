/**
 * What the welcome-back page needs in the browser. welcomeBackOffer.mjs signs
 * tokens with Node's crypto; a page that imports it downloads the browser copy
 * of crypto, whose util part calls Function() and is refused by the page policy
 * (the same `eval` refusal as alert 456001, 2026-12-25). Nothing here may
 * import a Node module.
 */
export const WELCOME_BACK_STORAGE_KEY = 'sp_welcome_back_offer_token';
export const KINGS_CLUB_CODE = '25450';

const TOKEN_SHAPE_RE = /^[A-Za-z0-9_-]{8,320}\.[A-Za-z0-9_-]{16,128}$/;

export function cleanWelcomeBackTokenShape(raw) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    return TOKEN_SHAPE_RE.test(value) ? value : null;
}
