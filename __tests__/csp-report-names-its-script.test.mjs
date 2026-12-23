/* A refusal such as `eval` or `properties` names no host, so the alert is only
   traceable through the script the browser blames. Alerts 456001, 460589 and
   462262 arrived without it and could not be traced. */
import test from 'node:test';
import assert from 'node:assert/strict';

const { normalize, sourceName } = await import('../pages/api/security/csp-report.js');
const { recordCspReports } = await import('../src/lib/security/cspReports.mjs');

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
