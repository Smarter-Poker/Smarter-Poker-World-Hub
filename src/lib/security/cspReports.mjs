/* ===========================================================================
   CSP REPORTS: the durable half of /api/security/csp-report.
   ===========================================================================

   The endpoint already logs one line per violation shape per instance. That
   is invisible across instances and over time, so "a new blocked source on
   many pages" (something legitimate broke, or an injection attempt) reached
   nobody. This module adds, for each accepted report:

     1. A durable per-address cap (check_rate_limit_strict, the address as an
        HMAC: durableCallerKey). Over the cap, or the cap unreadable: nothing
        is stored. A stranger cannot fill the table.
     2. A compact sample in smarter_private.csp_violation_shapes through
        public.fn_csp_report_record (Club Arena 20261211213330): disposition,
        directive, blocked ORIGIN or keyword, and the page PATH. No query
        string, no fragment, no cookie, no address. The function refuses any
        field that still carries one.
     3. When the function says a shape crossed the spike line (an ENFORCED
        refusal reported by at least 5 distinct addresses on at least 3
        distinct pages inside an hour, first time in 6 hours), one row in
        Production Alerts (fn_record_operational_alerts, source
        worldhub.csp-report, alertname CspViolationSpike).

   Every dependency is injected; nothing here throws to the caller.  */

import { detectInAppBrowser } from '../auth/inAppBrowser.mjs';

export const CSP_ADDRESS_CAP = Object.freeze({ max: 60, windowSeconds: 600 });
export const CSP_SOURCE = 'worldhub.csp-report';
export const CSP_ALERTNAME = 'CspViolationSpike';

/** Path only, capped, no query or fragment. 'none' when there is no page. */
export function pagePath(document) {
    const raw = String(document || '');
    if (!raw || raw === 'none') return 'none';
    let path = raw;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
        try {
            path = new URL(raw).pathname;
        } catch {
            return 'none';
        }
    }
    path = path.split(/[?#]/)[0].replace(/\s+/g, '');
    return path.slice(0, 200) || 'none';
}

/** The blocked origin or keyword, as safeUri gave it, capped and query-free. */
export function blockedName(blocked) {
    const value = String(blocked || '').split(/[?#]/)[0].replace(/\s+/g, '');
    return value.slice(0, 120) || 'none';
}

/**
 * The kind of browser that sent the report, as `Facebook/Android`. An app that
 * injects a script into our page is refused under a name that is not ours
 * (`about`, `properties`), and only the browser says which app it was. One of a
 * fixed list of names: never the user agent, its version or a device model.
 */
export function browserFamily(userAgent) {
    const ua = typeof userAgent === 'string' ? userAgent.slice(0, 1024) : '';
    if (!ua.trim()) return 'not reported';
    const app = detectInAppBrowser(ua).appName;
    const names = [
        ['Headless', /HeadlessChrome/i], ['Bot', /bot\b|crawler|spider/i], ['Edge', /\bEdg(A|iOS)?\//],
        ['Samsung', /SamsungBrowser/], ['Opera', /\bOP(R|T)\//], ['Firefox', /Firefox|FxiOS/],
        ['Chrome', /Chrome|CriOS/], ['Safari', /Safari/],
    ];
    const systems = [
        ['Android', /Android/i], ['iOS', /iPhone|iPad|iPod/], ['Windows', /Windows/],
        ['macOS', /Macintosh/], ['ChromeOS', /CrOS/], ['Linux', /Linux/],
    ];
    const first = (list) => list.find(([, re]) => re.test(ua))?.[0] || 'other';
    const name = app === 'this in-app browser' ? 'WebView' : app || first(names);
    return `${name}/${first(systems)}`;
}

/**
 * A request the visitor's own app makes from inside our page. The Facebook app
 * on Android asks for an address with its private `properties:` scheme on every
 * page it opens; our policy refuses it, nothing of ours is involved, and no
 * change here can stop it (2026-12-25: 50 of 50 logged refusals, all
 * Facebook/Android). It is still refused, logged and counted, under a name that
 * says so. Only this scheme from a Meta app counts: the same name from any other
 * browser, or any other name from this app, is judged as before.
 */
export function fromVisitorsApp(r, browser) {
    return blockedName(r?.blocked) === 'properties'
        && String(r?.directive || '').toLowerCase() === 'connect-src'
        && /^(Facebook|Messenger|Instagram)\//.test(String(browser || ''));
}

export function compactReport(r, browser) {
    if (fromVisitorsApp(r, browser)) {
        return { disposition: 'report', directive: 'connect-src', blocked: 'visitors-app:properties', page: pagePath(r.document) };
    }
    return {
        disposition: r.disposition === 'enforce' ? 'enforce' : 'report',
        directive: String(r.directive || '').toLowerCase().replace(/[^a-z-]/g, '').slice(0, 40) || 'unknown',
        blocked: blockedName(r.blocked),
        page: pagePath(r.document),
    };
}

/**
 * The script behind the report that crossed the line, from the same request:
 * the table keeps no source, and a refusal like `eval` names no host, so
 * without this the alert says something was refused and not by whom.
 */
export function spikeSource(alert, reports) {
    const match = (Array.isArray(reports) ? reports : []).find((r) => {
        const c = compactReport(r);
        return r?.source && c.disposition === 'enforce' && c.directive === alert.directive && c.blocked === alert.blocked;
    });
    return match ? String(match.source).slice(0, 200) : 'not reported';
}

export function spikeAlertEvent(alert, alertEventKey, source = 'not reported', browser = 'not reported') {
    const pages = Array.isArray(alert.pages) ? alert.pages.slice(0, 5) : [];
    const summary = `${alert.new_source ? 'New blocked source' : 'Blocked source'} ${alert.blocked} (${alert.directive}) refused for ${alert.reporter_count} visitors on ${alert.page_count} pages in the last hour`;
    return {
        source: CSP_SOURCE,
        event_key: alertEventKey({ source: CSP_SOURCE, shape: alert.shape_key, episode: alert.episode }),
        alertname: CSP_ALERTNAME,
        status: 'firing',
        severity: 'warning',
        payload: {
            // Nothing reports this as over, so the row is closed by whoever
            // fixes it; a refusal that comes back after that opens a new one.
            problem_key: `csp:${alert.directive}:${alert.blocked}`,
            summary,
            directive: alert.directive,
            blocked: alert.blocked,
            script: source,
            browser,
            pages,
            page_count: alert.page_count,
            reporter_count: alert.reporter_count,
            window_count: alert.window_count,
            first_seen: alert.first_seen,
            new_source: alert.new_source === true,
            next_step: 'Something legitimate may have broken (a new script or host the CSP does not list), or a page is being injected. Compare the blocked source with docs/security/THIRD-PARTY-SCRIPTS.md.',
        },
    };
}

/**
 * deps: { db, reporter, recordAlerts(events), alertEventKey, browser }
 * Returns { stored, alerts, skipped } for the log and the tests.
 */
export async function recordCspReports(reports, deps) {
    const list = Array.isArray(reports) ? reports.slice(0, 5).map((r) => compactReport(r, deps?.browser)) : [];
    if (!list.length) return { stored: 0, alerts: 0, skipped: 'empty' };
    if (!deps?.db || !deps.reporter) return { stored: 0, alerts: 0, skipped: 'no-authority' };
    try {
        const { data: allowed, error: capError } = await deps.db.rpc('check_rate_limit_strict', {
            p_key: `csp:${deps.reporter}`.slice(0, 240),
            p_limit: CSP_ADDRESS_CAP.max,
            p_window_seconds: CSP_ADDRESS_CAP.windowSeconds,
        });
        if (capError) return { stored: 0, alerts: 0, skipped: 'cap-unreadable' };
        if (allowed !== true) return { stored: 0, alerts: 0, skipped: 'over-cap' };
        const { data, error } = await deps.db.rpc('fn_csp_report_record', {
            p_reporter: deps.reporter,
            p_reports: list,
        });
        if (error) return { stored: 0, alerts: 0, skipped: 'record-refused' };
        const alerts = Array.isArray(data?.alerts) ? data.alerts : [];
        if (alerts.length && typeof deps.recordAlerts === 'function') {
            try {
                await deps.recordAlerts(alerts.map((a) => spikeAlertEvent(a, deps.alertEventKey, spikeSource(a, reports.slice(0, 5)), deps.browser)));
            } catch (alertError) {
                console.warn('[csp-report] spike alert could not be recorded:', String(alertError?.message || alertError).slice(0, 160));
            }
        }
        return { stored: Number(data?.recorded) || 0, alerts: alerts.length };
    } catch {
        return { stored: 0, alerts: 0, skipped: 'error' };
    }
}
