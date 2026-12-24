/* ===========================================================================
   CSP VIOLATION SINK - the missing half of the Report-Only migration
   ===========================================================================

   next.config.js has shipped a full Content-Security-Policy in Report-Only
   mode for months, with this plan written above it: "violations are logged to
   the browser console without breaking any functionality. Once violations have
   been monitored and confirmed zero, switch to Content-Security-Policy."

   The plan could never complete. A Report-Only policy with no reporting
   directive writes its violations to the console of the visitor who tripped
   it, and nowhere else. Nobody here ever sees them, so "confirmed zero" is a
   condition that cannot be reached, and the policy sits staged forever while
   the four directives in `enforcedCsp` do the real work alone.

   This endpoint is where those reports go instead. It accepts both shapes a
   browser can send:

     report-uri  ->  content-type: application/csp-report      { "csp-report": {...} }
     report-to   ->  content-type: application/reports+json    [ { type, body } ]

   WHAT IT KEEPS, AND WHAT IT NEVER KEEPS (updated 2026-12-11, front door)

   - Until 2026-12-11 it stored nothing, so a refused script was one log line
     per serverless instance and a spike across visitors reached nobody. It now
     keeps a COMPACT SAMPLE (src/lib/security/cspReports.mjs ->
     public.fn_csp_report_record): per violation shape (disposition, directive,
     blocked origin or keyword) a count, up to 10 page PATHS and a one-hour
     window of distinct pages and distinct reporters, and raises ONE Production
     Alerts row (CspViolationSpike) when an enforced refusal spreads to at
     least 5 visitors on 3 pages. Never a full URL, query string, fragment,
     cookie or network address: the reporter is an HMAC of the address under a
     server secret, and the database refuses any field that still carries a
     query.
   - The table is not a free write endpoint for a stranger: each address is
     capped durably (check_rate_limit_strict, 60 reports per 10 minutes), each
     request stores at most 5 shapes, and each (address, shape) pair is stored
     at most once per 5 minutes per instance. Over the cap, or with the cap
     unreadable, nothing is stored and the answer is still 204.
   - It never echoes anything back. Every outcome is 204 with an empty body, so
     a malformed or hostile report learns nothing and gets no retry signal.
   - It never logs a full URL. `document-uri` and `blocked-uri` can carry query
     strings, and on this platform those can carry a recovery token or an
     invite code. Only the origin, and the path for our own pages, are kept.
     The script a browser blames (`source-file`) follows the same rule, and
     goes to the log line and the spike alert, not to the table.
     The browser is kept there too, as one of a fixed list of names (never the
     user agent): a script an app injects into our page has no other name.

   FLOOD CONTROL. One misconfigured directive can generate a report per image
   per page view. Reports are deduplicated per instance on
   (directive, blocked origin) for a few minutes, so a directive that fires ten
   thousand times costs one log line and a counter, not ten thousand lines.

   Read the collected violations with the Vercel runtime logs, filtering on the
   `[csp-report]` prefix. Every line is one unique violation shape, which is the
   list that has to reach zero before the staged policy can be enforced.  */

import { browserFamily } from '../../../src/lib/security/cspReports.mjs';

export const config = {
    // The two content types browsers use here are not application/json, so the
    // built-in parser leaves req.body undefined. Read the stream directly.
    api: { bodyParser: false },
};

/** Largest report body worth reading. Real reports are well under a kilobyte. */
const MAX_BODY_BYTES = 16 * 1024;

/** How long a violation shape stays deduplicated, in milliseconds. */
const DEDUPE_WINDOW_MS = 5 * 60 * 1000;

/** Most distinct violation shapes held at once, so the map cannot grow forever. */
const MAX_TRACKED_SHAPES = 500;

/** Most log lines one request may produce, however many reports it carries. */
const MAX_LOGGED_PER_REQUEST = 5;

/** shape key -> { count, firstSeen, lastLogged } for this serverless instance. */
const seen = new Map();

/** reporter|shape -> last stored time, so one visitor's repeats cost one write. */
const stored = new Map();

/** Longest the durable write may hold the 204. The browser does not wait on it. */
const PERSIST_BUDGET_MS = 2500;

/**
 * The durable half (src/lib/security/cspReports.mjs). Loaded lazily so this
 * file stays importable on its own (the tests drive the handler directly);
 * every failure here is swallowed, because the answer is 204 regardless.
 */
async function persist(req, reports, now, browser) {
    try {
        const [{ durableCallerKey }, { recordCspReports }, alerts, admin] = await Promise.all([
            import('../../../src/lib/apiRateLimit'),
            import('../../../src/lib/security/cspReports.mjs'),
            import('../../../src/lib/operationalAlerts.mjs'),
            import('../../../lib/supabaseAdmin'),
        ]);
        const reporter = durableCallerKey(req);
        if (!reporter) return;
        const fresh = [];
        for (const r of reports.slice(0, MAX_LOGGED_PER_REQUEST)) {
            const key = `${reporter}|${r.disposition}|${r.directive}|${r.blocked}`;
            const last = stored.get(key);
            if (last && now - last < DEDUPE_WINDOW_MS) continue;
            if (stored.size >= MAX_TRACKED_SHAPES) {
                const oldest = stored.keys().next().value;
                if (oldest !== undefined) stored.delete(oldest);
            }
            stored.set(key, now);
            fresh.push(r);
        }
        if (!fresh.length) return;
        const db = admin.getSupabaseAdmin();
        const work = recordCspReports(fresh, {
            db,
            reporter,
            recordAlerts: alerts.recordOperationalAlerts,
            alertEventKey: alerts.alertEventKey,
            browser,
        });
        await Promise.race([work, new Promise((resolve) => setTimeout(resolve, PERSIST_BUDGET_MS))]);
    } catch {
        // Stored nothing; the log line above is still written.
    }
}

/**
 * Origin only, so a query string cannot carry a token into the log. Keeps the
 * path for our own documents, because "which page" is the useful half of a
 * report and our own paths do not carry secrets in the path segment.
 */
/** Anything heading for the log, with control characters removed. A report that
 *  carries a newline could otherwise write its own `[csp-report] ...` lines. */
function flat(value, max) {
    return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim().slice(0, max);
}

export function safeUri(value, { keepPath = false } = {}) {
    const raw = flat(value, 2048);
    if (!raw) return '';
    // CSP keywords arrive verbatim and are not URLs: inline, eval, data, blob.
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return flat(raw, 60);
    try {
        const u = new URL(raw);
        return keepPath ? `${u.origin}${u.pathname}` : u.origin;
    } catch {
        return 'unparseable';
    }
}

/**
 * The script the browser says made the refused request, or '' when it does not
 * say. Without it a refusal that is not a host (`eval`, `properties`) cannot be
 * traced to our code, a vendor's, an extension or an in-app browser. Our own
 * file keeps its path and position; anything else is its origin, or its scheme
 * where there is no origin (an extension's id would say what a visitor runs).
 */
export function sourceName(r) {
    const raw = flat(r['source-file'] ?? r.sourceFile, 2048);
    if (!raw) return '';
    let url;
    try {
        url = new URL(raw);
    } catch {
        return flat(raw.split(/[?#]/)[0], 60);
    }
    if (url.origin === 'null' || !/^https?:$/.test(url.protocol)) return url.protocol.slice(0, 60);
    if (!/(^|\.)smarter\.poker$/i.test(url.hostname)) return url.origin.slice(0, 160);
    const line = Number(r['line-number'] ?? r.lineNumber);
    const column = Number(r['column-number'] ?? r.columnNumber);
    const at = Number.isInteger(line) && line > 0 ? `:${line}${Number.isInteger(column) && column > 0 ? `:${column}` : ''}` : '';
    return `${url.origin}${url.pathname}`.slice(0, 160) + at;
}

/** Pulls the fields we log out of either report shape. */
export function normalize(payload) {
    const out = [];
    const push = (r) => {
        if (!r || typeof r !== 'object') return;
        const directive = flat(
            r['effective-directive'] || r.effectiveDirective || r['violated-directive'] || r.violatedDirective || 'unknown',
            40,
        ).split(' ')[0];
        const source = sourceName(r);
        out.push({
            directive,
            blocked: safeUri(r['blocked-uri'] ?? r.blockedURL),
            document: safeUri(r['document-uri'] ?? r.documentURL, { keepPath: true }),
            disposition: flat(r.disposition || 'report', 10),
            ...(source ? { source } : {}),
        });
    };
    if (Array.isArray(payload)) {
        // Reporting API: [{ type: 'csp-violation', body: {...} }, ...]
        for (const entry of payload.slice(0, 50)) {
            if (entry && entry.type && entry.type !== 'csp-violation') continue;
            push(entry?.body);
        }
    } else if (payload && typeof payload === 'object') {
        push(payload['csp-report'] || payload.body || payload);
    }
    return out.filter((r) => r.directive !== 'unknown' || r.blocked);
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let size = 0;
        let oversize = false;
        const chunks = [];
        req.on('data', (c) => {
            if (oversize) return;
            size += c.length;
            if (size > MAX_BODY_BYTES) {
                // Stop reading, but do not destroy the request: the handler
                // still has to answer 204 on this socket, and destroying it
                // gave the browser a connection reset, which is the retry the
                // always-204 contract exists to avoid.
                oversize = true;
                return;
            }
            chunks.push(c);
        });
        req.on('end', () => resolve(oversize ? '' : Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}

export default async function handler(req, res) {
    // Always 204. A browser must not learn anything from this endpoint, and a
    // non-2xx would make some browsers retry a report we do not need.
    const done = () => res.status(204).end();
    if (req.method !== 'POST') return done();

    let reports = [];
    try {
        const body = await readBody(req);
        if (!body) return done();
        reports = normalize(JSON.parse(body));
    } catch {
        return done();
    }

    const now = Date.now();
    const browser = browserFamily(req.headers?.['user-agent']);
    // Whatever a single body claims, it cannot write more than a handful of
    // lines. The per-shape window below handles repeats; this handles a caller
    // sending fifty distinct shapes at once.
    let written = 0;
    for (const r of reports) {
        if (written >= MAX_LOGGED_PER_REQUEST) break;
        // disposition is part of the shape: an enforced block and a report-only
        // violation of the same directive and origin are different facts, and
        // keying without it printed whichever arrived first for both.
        const key = `${r.disposition}|${r.directive}|${r.blocked}`;
        const prior = seen.get(key);
        if (prior && now - prior.lastLogged < DEDUPE_WINDOW_MS) {
            prior.count += 1;
            continue;
        }
        const count = prior ? prior.count + 1 : 1;
        // Evict the oldest rather than clearing everything. A wholesale clear
        // let anyone with a fresh key per request keep the map at its cap and
        // switch the deduplication off, which is the flood this file exists to
        // prevent. Map preserves insertion order, so the first key is the oldest.
        if (seen.size >= MAX_TRACKED_SHAPES && !prior) {
            const oldest = seen.keys().next().value;
            if (oldest !== undefined) seen.delete(oldest);
        }
        seen.set(key, { count, lastLogged: now });
        // One line per unique violation shape. This is the list that has to
        // reach zero before the staged policy can move to enforcement.
        written += 1;
        console.warn(
            `[csp-report] ${r.disposition} ${r.directive} blocked=${r.blocked || 'none'} doc=${r.document || 'none'} src=${r.source || 'none'} browser=${browser} seen=${count}`,
        );
    }
    if (reports.length) await persist(req, reports, now, browser);
    return done();
}
