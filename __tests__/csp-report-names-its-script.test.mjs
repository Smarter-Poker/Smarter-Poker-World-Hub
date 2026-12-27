/* A refusal such as `eval` or `properties` names no host, so the alert is only
   traceable through the script the browser blames. Alerts 456001, 460589 and
   462262 arrived without it and could not be traced. */
import test from 'node:test';
import assert from 'node:assert/strict';

const { default: handler, normalize, sourceName } = await import('../pages/api/security/csp-report.js');
const { browserFamily, recordCspReports } = await import('../src/lib/security/cspReports.mjs');

const evalReport = (extra) => ({
    'csp-report': {
        disposition: 'enforce',
        'effective-directive': 'script-src',
        'blocked-uri': 'eval',
        'document-uri': 'https://smarter.poker/hub/training/arena/cash-001?t=SECRET',
        ...extra,
    },
});

test('our own script keeps its path and position, never its query', () => {
    const [r] = normalize(evalReport({
        'source-file': 'https://smarter.poker/_next/static/chunks/a.js?k=SECRET#x', 'line-number': 1, 'column-number': 4021,
    }));
    assert.equal(r.source, 'https://smarter.poker/_next/static/chunks/a.js:1:4021');
    const [m] = normalize([{ type: 'csp-violation', body: {
        effectiveDirective: 'script-src', blockedURL: 'eval', sourceFile: 'https://smarter.poker/_next/b.js', lineNumber: 7,
    } }]);
    assert.equal(m.source, 'https://smarter.poker/_next/b.js:7', 'the Reporting API spelling is read too');
});

test('another host is named by origin, and an extension by scheme only', () => {
    assert.equal(sourceName({ 'source-file': 'https://connect.facebook.net/en_US/fbevents.js?v=1' }), 'https://connect.facebook.net');
    assert.equal(sourceName({ 'source-file': 'https://evilsmarter.poker/x.js' }), 'https://evilsmarter.poker');
    assert.equal(sourceName({ 'source-file': 'chrome-extension://abcdef/content.js' }), 'chrome-extension:');
    assert.equal(sourceName({ 'source-file': 'chrome-extension' }), 'chrome-extension');
    assert.equal(sourceName({ 'source-file': 'x\n[csp-report] FORGED' }).includes('\n'), false);
    assert.equal(sourceName({}), '');
});

test('the spike alert carries the script, and the database is sent no new field', async () => {
    const alert = { shape_key: 'e'.repeat(32), directive: 'script-src', blocked: 'eval', pages: ['/a', '/b', '/c'], page_count: 3, reporter_count: 5, window_count: 9, episode: 'x' };
    const run = async (body) => {
        const events = [];
        let sent;
        const db = { async rpc(name, args) {
            if (name === 'check_rate_limit_strict') return { data: true, error: null };
            sent = args.p_reports;
            return { data: { recorded: 1, alerts: [alert] }, error: null };
        } };
        const out = await recordCspReports(normalize(body), {
            db, reporter: 'a:' + 'f'.repeat(32), recordAlerts: async (e) => { events.push(...e); }, alertEventKey: () => 'k',
        });
        assert.equal(out.alerts, 1);
        assert.deepEqual(Object.keys(sent[0]).sort(), ['blocked', 'directive', 'disposition', 'page']);
        return events[0].payload;
    };
    assert.equal((await run(evalReport({ 'source-file': 'https://us-assets.i.posthog.com/static/array.js' }))).script, 'https://us-assets.i.posthog.com');
    assert.equal((await run(evalReport({}))).script, 'not reported', 'a missing answer is said, not left out');
});

const FB_ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S918U Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.1;]';

/* Alert 463319: an inline script refused with the source `about`. Chromium says
   that only of a script itself named about:blank, which is none of ours. */
test('the browser is one of a fixed list of names, never the user agent', () => {
    const cases = [
        [FB_ANDROID, 'Facebook/Android'],
        ['Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36', 'WebView/Android'],
        ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1', 'Safari/iOS'],
        ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', 'Edge/Windows'],
        ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', 'Chrome/macOS'],
        ['x\n[csp-report] FORGED', 'other/other'],
        ['', 'not reported'],
        [undefined, 'not reported'],
    ];
    for (const [ua, expected] of cases) assert.equal(browserFamily(ua), expected);
});

test('the log line and the spike alert both name the browser', async () => {
    const lines = [];
    const warn = console.warn;
    console.warn = (line) => lines.push(String(line));
    try {
        const { Readable } = await import('node:stream');
        const body = JSON.stringify(evalReport({ 'blocked-uri': 'inline', 'source-file': 'about' }));
        const req = Object.assign(Readable.from([Buffer.from(body)]), { method: 'POST', headers: { 'user-agent': FB_ANDROID } });
        await handler(req, { status: () => ({ end: () => {} }) });
    } finally {
        console.warn = warn;
    }
    const line = lines.find((l) => l.startsWith('[csp-report] enforce'));
    assert.match(line, / src=about browser=Facebook\/Android /);
    assert.doesNotMatch(line, /SM-S918U|490\.0/, 'no device model or version is logged');

    const events = [];
    const alert = { shape_key: 'f'.repeat(32), directive: 'script-src', blocked: 'inline', pages: [], page_count: 3, reporter_count: 5, window_count: 9, episode: 'x' };
    const db = { rpc: async (name) => ({ data: name === 'check_rate_limit_strict' ? true : { recorded: 1, alerts: [alert] }, error: null }) };
    await recordCspReports(normalize(evalReport({ 'blocked-uri': 'inline' })), {
        db, reporter: 'a:x', recordAlerts: async (e) => { events.push(...e); }, alertEventKey: () => 'k', browser: 'Facebook/Android',
    });
    assert.equal(events[0].payload.browser, 'Facebook/Android');
});
