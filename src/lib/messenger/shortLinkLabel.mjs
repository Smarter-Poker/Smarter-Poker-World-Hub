/**
 * The words a web address is shown as inside a message.
 *
 * Owner, 2026-12-24: a full link is never shown in Messenger; it is displayed as
 * a short link. The address the link opens is unchanged - only the words are
 * shortened: no scheme, no "www.", no query string or fragment, and a long path
 * is cut with an ellipsis.
 *
 *   https://smarter.poker/admin?tab=players        -> smarter.poker/admin
 *   https://smarter.poker/hub/user/RobertJ63       -> smarter.poker/hub/user/RobertJ63
 *   https://www.example.com/a/very/long/path/here  -> example.com/a/very/long/path...
 */
export const SHORT_LINK_MAX_LENGTH = 34;

export function shortLinkLabel(url, maxLength = SHORT_LINK_MAX_LENGTH) {
    if (typeof url !== 'string' || !url) return '';
    let label;
    try {
        const parsed = new URL(url);
        const host = parsed.hostname.replace(/^www\./i, '');
        let path = parsed.pathname.replace(/\/+$/, '');
        try { path = decodeURI(path); } catch (_e) { /* keep the encoded path */ }
        label = `${host}${path}`;
    } catch (_e) {
        label = url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
    }
    if (!label) return url;
    const limit = Number.isFinite(maxLength) && maxLength > 8 ? Math.floor(maxLength) : SHORT_LINK_MAX_LENGTH;
    return label.length > limit ? `${label.slice(0, limit - 3)}...` : label;
}
