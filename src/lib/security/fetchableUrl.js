/* Which addresses the article reader and server-side fetch helpers are allowed
   to fetch. Lifted out of pages/api/proxy.js so it can be tested against real
   URLs instead of by matching the text of the file it lives in. */
import dns from 'node:dns/promises';

export const ALLOWED_PROTOCOLS = ['http:', 'https:'];
export const BLOCKED_HOSTS = ['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '::1'];
const CONFIG = { ALLOWED_PROTOCOLS, BLOCKED_HOSTS };

const BLOCKED_NAME_SUFFIXES = [
    '.localhost',
    '.local',
    '.internal',
    '.lan',
    '.home',
    '.corp',
    '.intranet',
    '.arpa',
];

const METADATA_HOSTS = new Set([
    '169.254.169.254',
    'metadata.google.internal',
    'metadata.google',
    'metadata.goog',
    '100.100.100.200',
    'instance-data',
]);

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

function normalizeHost(raw) {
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

/** True when two hostnames are identical or an apex/www pair (e.g. a.com <-> www.a.com). */
export function isSameRedirectHost(fromHost, toHost) {
    const a = normalizeHost(fromHost).replace(/^www\./, '');
    const b = normalizeHost(toHost).replace(/^www\./, '');
    return Boolean(a) && a === b;
}

/**
 * Every address family and spelling the host check has to cover.
 *
 * The check runs on RESOLVED ADDRESSES, not only on text. A name is looked up
 * and every address it answers with is judged. IPv6 addresses are parsed into
 * their canonical 8 x 16-bit groups so expanded, compressed, mixed v4-mapped,
 * NAT64, zone-ID and v4-compatible forms are all normalized before range tests.
 */
export function ipv4Blocked(a, b, c = 0, d = 0) {
    if (a === 0) return true;                                  // 0.0.0.0/8
    if (a === 10) return true;                                 // 10.0.0.0/8 private
    if (a === 127) return true;                                // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true;                   // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;          // 172.16.0.0/12 private
    if (a === 192 && b === 168) return true;                   // 192.168.0.0/16 private
    if (a === 100 && b >= 64 && b <= 127) return true;         // 100.64.0.0/10 CGNAT
    if (a === 192 && b === 0) return true;                     // 192.0.0.0/24 & 192.0.2.0/24
    if (a === 198 && (b === 18 || b === 19)) return true;      // 198.18.0.0/15 benchmarking
    if (a === 198 && b === 51 && c === 100) return true;       // 198.51.100.0/24 TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true;        // 203.0.113.0/24 TEST-NET-3
    if (a >= 224) return true;                                 // 224.0.0.0/4 multicast & 240/4 reserved
    void d;
    return false;
}

/**
 * Parse an IPv6 literal (with optional zone id or trailing IPv4 quad) into 8
 * 16-bit integers, or return null if invalid.
 */
function parseIpv6Groups(raw) {
    // Strip RFC 6874 zone identifier (e.g. fe80::1%eth0)
    const noZone = String(raw || '').split('%')[0];
    if (!noZone || !noZone.includes(':')) return null;

    let input = noZone;
    // Handle trailing dotted IPv4 (e.g. ::ffff:127.0.0.1 or 0:0:0:0:0:ffff:169.254.169.254)
    const lastColon = input.lastIndexOf(':');
    const tail = input.slice(lastColon + 1);
    if (tail.includes('.')) {
        const v4 = tail.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
        if (!v4) return null;
        const o = v4.slice(1).map(Number);
        if (o.some((n) => n < 0 || n > 255)) return null;
        const hi = ((o[0] << 8) | o[1]).toString(16);
        const lo = ((o[2] << 8) | o[3]).toString(16);
        input = `${input.slice(0, lastColon + 1)}${hi}:${lo}`;
    }

    const halves = input.split('::');
    if (halves.length > 2) return null;

    const parseSide = (side) => {
        if (!side) return [];
        const parts = side.split(':');
        const nums = [];
        for (const part of parts) {
            if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
            nums.push(parseInt(part, 16));
        }
        return nums;
    };

    const left = parseSide(halves[0]);
    if (left === null) return null;

    if (halves.length === 1) {
        return left.length === 8 ? left : null;
    }

    const right = parseSide(halves[1]);
    if (right === null) return null;
    const missing = 8 - left.length - right.length;
    if (missing < 1) return null;
    return [...left, ...new Array(missing).fill(0), ...right];
}

/** True when this literal address must never be fetched. Handles v4 and v6. */
export function isBlockedAddress(host) {
    const h = normalizeHost(host);
    if (!h) return true;

    // Plain dotted IPv4.
    const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (v4) {
        const o = v4.slice(1).map(Number);
        if (o.some((n) => n > 255)) return true;
        return ipv4Blocked(o[0], o[1], o[2], o[3]);
    }

    if (h.includes(':')) {
        const g = parseIpv6Groups(h);
        if (!g) return true; // Malformed IPv6 fails closed

        const isAllZero = g.every((x) => x === 0);
        if (isAllZero) return true; // :: unspecified

        const first6Zero = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0;
        if (first6Zero && g[6] === 0 && g[7] === 1) return true; // ::1 loopback

        // IPv4-mapped (::ffff:0:0/96)
        if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff) {
            return ipv4Blocked((g[6] >> 8) & 0xff, g[6] & 0xff, (g[7] >> 8) & 0xff, g[7] & 0xff);
        }
        // IPv4-translated (::ffff:0:0:0/96)
        if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0xffff && g[5] === 0) {
            return ipv4Blocked((g[6] >> 8) & 0xff, g[6] & 0xff, (g[7] >> 8) & 0xff, g[7] & 0xff);
        }
        // Deprecated IPv4-compatible (::/96)
        if (first6Zero) {
            return ipv4Blocked((g[6] >> 8) & 0xff, g[6] & 0xff, (g[7] >> 8) & 0xff, g[7] & 0xff);
        }
        // Well-known NAT64 prefix (64:ff9b::/96) & local NAT64 (64:ff9b:1::/48)
        if (g[0] === 0x0064 && g[1] === 0xff9b) {
            if (g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
                return ipv4Blocked((g[6] >> 8) & 0xff, g[6] & 0xff, (g[7] >> 8) & 0xff, g[7] & 0xff);
            }
            if (g[2] === 0x0001) return true;
        }
        // 6to4 (2002::/16) carries embedded IPv4 in g[1..2]
        if (g[0] === 0x2002) {
            return ipv4Blocked((g[1] >> 8) & 0xff, g[1] & 0xff, (g[2] >> 8) & 0xff, g[2] & 0xff);
        }

        if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local (fc00..fdff)
        if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
        if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 deprecated site-local
        if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
        if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // 100::/64 discard
        if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // 2001:db8::/32 documentation
        return false;
    }

    return false; // a DNS name, judged after resolution
}

export function isPrivateOrReservedHost(hostname) {
    const h = normalizeHost(hostname);
    if (!h) return true;
    if (METADATA_HOSTS.has(h)) return true;
    if (BLOCKED_NAME_SUFFIXES.some((suffix) => h === suffix.slice(1) || h.endsWith(suffix))) return true;
    if (isBlockedAddress(h)) return true;
    if (/^\d+$/.test(h)) { // decimal IPv4, e.g. 2130706433
        const num = parseInt(h, 10);
        if (num >= 0 && num <= 0xFFFFFFFF) {
            return ipv4Blocked((num >>> 24) & 0xFF, (num >>> 16) & 0xFF, (num >>> 8) & 0xFF, num & 0xFF);
        }
    }
    if (h.split('.').some((p) => p.startsWith('0') && p.length > 1 && /^\d+$/.test(p))) return true; // octal
    if (/^0x[0-9a-f]+$/.test(h)) return true; // hex
    return false;
}

/**
 * Whether this URL may be fetched, judged on URL shape, optional strict host
 * allowlist, and RESOLVED ADDRESSES.
 *
 * Shared by the up-front check on the caller's URL and by every redirect hop.
 */
export async function assertFetchableUrl(
    parsed,
    { lookup = dns.lookup, requireAllowlist = false, allowlist = null, env = process.env } = {}
) {
    if (!parsed || !CONFIG.ALLOWED_PROTOCOLS.includes(parsed.protocol)) return false;
    if (parsed.username || parsed.password) return false;
    // URL drops default ports (80 for http, 443 for https); refuse non-standard ports.
    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') return false;

    const host = normalizeHost(parsed.hostname);
    if (!host) return false;
    if (CONFIG.BLOCKED_HOSTS.includes(host)) return false;
    if (isPrivateOrReservedHost(host)) return false;

    const effectiveAllowlist = Array.isArray(allowlist)
        ? allowlist
        : (requireAllowlist ? PROXY_ALLOWED_HOSTS : null);
    if (effectiveAllowlist && !isHostInAllowlist(host, effectiveAllowlist, env)) {
        return false;
    }

    // A literal address has already been judged above. A DNS name must be
    // resolved and every returned address judged.
    const isLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');
    if (isLiteral) return true;

    let addrs;
    try {
        addrs = await lookup(host, { all: true, verbatim: true });
    } catch {
        // Fail closed on DNS failure.
        return false;
    }
    if (!addrs || !addrs.length) return false;
    return addrs.every((a) => !isBlockedAddress(a.address));
}

/**
 * fetch(), following redirects ourselves so the address check (and optional
 * allowlist + same-host redirect restriction) runs on EVERY hop.
 */
export async function fetchGuarded(
    startUrl,
    options,
    maxHops = 5,
    { lookup = dns.lookup, requireAllowlist = false, allowlist = null, sameHostRedirects = false, env = process.env } = {}
) {
    let current = startUrl;
    let initialHost = '';
    try {
        initialHost = normalizeHost(new URL(startUrl).hostname);
    } catch {
        initialHost = '';
    }

    // hop < maxHops, so maxHops=5 means at most 5 outbound requests, not 6.
    for (let hop = 0; hop < maxHops; hop++) {
        const response = await fetch(current, { ...options, redirect: 'manual' });
        const status = response.status;
        const location = response.headers.get('location');
        if (status < 300 || status > 399 || !location) return response;

        // Release redirect body so sockets do not leak.
        try { await response.body?.cancel(); } catch { /* already drained */ }

        let next;
        try {
            next = new URL(location, current); // Location may be relative
        } catch {
            const err = new Error('Redirect target could not be parsed');
            err.code = 'BAD_REDIRECT';
            throw err;
        }
        if (sameHostRedirects && initialHost && !isSameRedirectHost(initialHost, next.hostname)) {
            const err = new Error('Cross-host redirect is not allowed');
            err.code = 'BLOCKED_REDIRECT';
            throw err;
        }
        if (!(await assertFetchableUrl(next, { lookup, requireAllowlist, allowlist, env }))) {
            const err = new Error('Redirect pointed at an address that is not allowed');
            err.code = 'BLOCKED_REDIRECT';
            throw err;
        }
        current = next.toString();
    }
    const err = new Error('Too many redirects');
    err.code = 'TOO_MANY_REDIRECTS';
    throw err;
}
