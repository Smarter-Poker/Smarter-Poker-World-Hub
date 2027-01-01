/* The sites /api/proxy will fetch. On its own, with nothing from node, because the browser needs
   the same list: ExternalLinkContext opened every outside link in a viewer fed by that proxy, and
   when the proxy was limited to these hosts (2026-12-12) nobody told it. Until 2027-01-01 a room's
   own website, Uber and every other link opened a page reading BLOCKED_HOST. */

/**
 * Strict host allowlist enforced by /api/proxy (requireAllowlist: true).
 * Covers first-party hosts and vetted poker/sports news publishers + their
 * official image CDNs. Exact domain or subdomain match only; never substring,
 * never raw IP literals, never multi-tenant attacker-writable hosts.
 */
export const PROXY_ALLOWED_HOSTS = Object.freeze([
    'smarter.poker',
    'kuklfnapbkmacvwxktbh.supabase.co',
    'storage.googleapis.com',
    // Poker news publishers and official media CDNs
    'pokernews.com',
    'pnimg.net',
    'cardplayer.com',
    'pokerfuse.com',
    'poker.org',
    'upswingpoker.com',
    'pokergo.com',
    'pokergonews.com',
    'pokerstrategy.com',
    'somuchpoker.com',
    'highstakesdb.com',
    'clubwpt.com',
    'clubwptgold.com',
    'worldpokertour.com',
    'wpt.com',
    'wsop.com',
    'wsopcdn.com',
    'msptpoker.com',
    'thehendonmob.com',
    'hendonmob.com',
    'globalpokerindex.com',
    'gpi.tv',
    'runitonce.com',
    'gtowizard.com',
    'pokercoaching.com',
    'pokerlistings.com',
    'pokertube.com',
    'pocketfives.com',
    'twoplustwo.com',
    'cardschat.com',
    'pokerati.com',
    'pokernewsdaily.com',
    'flushdraw.net',
    'uspoker.com',
    'pokeratlas.com',
    'bravopokerlive.com',
    'pokerstars.com',
    'pokerstarsblog.com',
    'ggpoker.com',
    'triton-series.com',
    'tritonpoker.plus',
    'pgt.com',
    'pokergotour.com',
    // Mainstream sports/news & image CDNs referenced by news/social readers
    'espn.com',
    'espncdn.com',
    'bleacherreport.com',
    'si.com',
    'ytimg.com',
    'youtube.com',
    'images.unsplash.com',
    'upload.wikimedia.org',
    'media.giphy.com',
    'giphy.com',
    'i0.wp.com',
    'i1.wp.com',
    'i2.wp.com',
    'i3.wp.com',
    'secure.gravatar.com',
]);

export function normalizeHost(raw) {
    return String(raw || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

/** True when hostname matches an entry in allowlist by exact host or subdomain. */
export function isHostInAllowlist(hostname, allowlist = PROXY_ALLOWED_HOSTS, env = process.env) {
    const h = normalizeHost(hostname);
    if (!h) return false;
    // Raw IP literals are never permitted by the host allowlist.
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h) || h.includes(':')) return false;
    const extra = String(env?.PROXY_EXTRA_ALLOWED_HOSTS || '')
        .split(',')
        .map((entry) => normalizeHost(entry))
        .filter(Boolean);
    const list = extra.length ? [...allowlist, ...extra] : allowlist;
    for (const allowed of list) {
        const clean = normalizeHost(allowed);
        if (!clean) continue;
        if (h === clean || h.endsWith(`.${clean}`)) return true;
    }
    return false;
}

export function isAllowedProxyHost(hostname, env = process.env) {
    return isHostInAllowlist(hostname, PROXY_ALLOWED_HOSTS, env);
}

/** Whether the in-site viewer can show this address; any other opens in the browser. */
export function opensInViewer(href, base = 'https://smarter.poker') {
    try {
        const url = new URL(href, base);
        return ['http:', 'https:'].includes(url.protocol) && isHostInAllowlist(url.hostname, PROXY_ALLOWED_HOSTS, {});
    } catch { return false; }
}
