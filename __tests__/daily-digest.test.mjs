// Daily Operations Digest: rendering, admin recipients and the signed view link.
// Run: node --test __tests__/daily-digest.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHtml, buildSubject, buildText, esc, trendBars, priorAverage, sectionRows, shortTitle, SECTION_DEFS, horseRosterRows, allowedNumbers, playerTotalsRows, fmtSigned, fmtMinutes, signupsRows, welcomeBackRows, agentScoreboardRows } from '../src/lib/dailyDigest/render.mjs';
import { signViewToken, verifyViewToken, digestRecipients, adminRecipients } from '../src/lib/dailyDigest/delivery.mjs';
import { loadAlertFixes } from '../src/lib/dailyDigest/assemble.mjs';

function alertProofFixture() {
    const item = {
        rule: 'critical_alert_rising',
        detail: { source_events: [{ alertname: 'Tournament.finish', event_ids: [12, 13] }] },
        canonical_alert_proof: { version: 1, linkage_complete: true, groups: [{
            alertname: 'Tournament.finish', event_ids: [13, 12], total: 2, reviewed: 2, verified: 1,
            proofs: [
                { event_id: 13, reviewed: true, verified: false, kind: 'historical', reference: null },
                { event_id: 12, reviewed: true, verified: true, kind: 'terminal_receipt', reference: 'terminal receipt 123' },
            ], fixes: ['terminal receipt 123'],
        }] },
    };
    return { attention: [item] };
}

test('canonical original receipts reach the per-type fixes without legacy label reads', async () => {
    const digest = alertProofFixture();
    await loadAlertFixes({ from() { assert.fail('canonical proof must use the server evidence'); } }, digest);
    assert.deepEqual(digest.attention[0].fixes, [{ alertname: 'Tournament.finish', total: 2, verified: 1, fixes: ['terminal receipt 123'] }]);
    const rendered = fixture({ attention: [{ ...digest.attention[0], title: 'Critical tournament alerts' }] });
    assert.match(buildText(rendered), /Tournament\.finish: 1 of 2 verified fixed/);
    assert.match(buildHtml(rendered), /terminal receipt 123/);
});

test('confirmed cohort recovery and investigation remain visible together across formats', async () => {
    const digest = alertProofFixture();
    const item = digest.attention[0];
    item.status = 'in_progress';
    item.title = 'Critical host alerts';
    const group = item.canonical_alert_proof.groups[0];
    Object.assign(group, { reviewed: 0, verified: 0, fixes: [] });
    for (const row of group.proofs) Object.assign(row, {
        reviewed: false, verified: false, kind: null, reference: null,
        recovered: true, recovery: 'Source reported recovery after the last firing',
    });

    const formats = async () => {
        await loadAlertFixes({}, digest);
        const d = fixture({ attention: [item], attention_status: { in_progress: 1 } });
        return [buildHtml(d), buildText(d)];
    };
    const both = await formats();
    assert.match(both[0], /1 under investigation \(including 1 recovered\), 0 recovered without an open investigation/);
    for (const rendered of both) {
        assert.match(rendered, /Recovered \(Under Investigation\)/);
        assert.match(rendered, /0 of 2 verified fixed \(no verified fix yet\)\. 2 of 2 recovered/);
    }

    // A missing, old or unsupported proof may only identify the recovered members.
    delete group.proofs[0].recovered;
    for (const rendered of await formats()) {
        assert.doesNotMatch(rendered, /Recovered \(Under Investigation\)/);
        assert.match(rendered, /1 of 2 recovered/);
    }
    delete group.proofs[1].recovery;
    for (const rendered of await formats()) assert.doesNotMatch(rendered, /of 2 recovered/);

    // Even unanimous recorded recovery cannot cover a missing member of the original cohort.
    item.detail.source_events[0].expected_count = 3;
    for (const row of group.proofs) Object.assign(row, { recovered: true, recovery: 'Source recovered' });
    for (const rendered of await formats()) {
        assert.doesNotMatch(rendered, /Recovered \(Under Investigation\)|of 2 recovered/);
    }
});

test('malformed or mismatched canonical proof cannot elevate fixes through labels', async () => {
    const mutations = [
        (p) => { p.version = 2; },
        (p) => { p.linkage_complete = false; },
        (p) => { p.groups[0].event_ids = [12, 14]; },
        (p) => { p.groups[0].proofs[0].event_id = 12; },
        (p) => { p.groups[0].verified = 2; },
        (p) => { p.groups[0].proofs[1].reviewed = false; },
        (p) => { p.groups[0].proofs[1].reference = null; },
        (p) => { p.groups[0].fixes = ['unrelated repair']; },
        (p) => { p.groups[0].alertname = 'Other.alert'; },
        (p) => { p.groups[0].event_ids[0] = '1e3'; },
    ];
    for (const mutate of mutations) {
        const digest = alertProofFixture();
        mutate(digest.attention[0].canonical_alert_proof);
        await loadAlertFixes({ from() { assert.fail('invalid canonical proof must stay unverified'); } }, digest);
        assert.equal(digest.attention[0].fixes[0].verified, 0);
        assert.match(digest.attention[0].canonical_alert_proof_error, /incomplete or inconsistent/);
    }
});

test('an older database retains the existing verified-label fallback', async () => {
    const digest = alertProofFixture();
    delete digest.attention[0].canonical_alert_proof;
    const sb = { from() { return { select() { return { async in() { return { data: [
        { id: 12, investigation_status: 'verified_fixed', investigation: { fixing_pr: 'PR 9' } },
        { id: 13, investigation_status: 'historical', investigation: {} },
    ] }; } }; } }; } };
    await loadAlertFixes(sb, digest);
    assert.deepEqual(digest.attention[0].fixes, [{ alertname: 'Tournament.finish', total: 2, verified: 1, fixes: ['PR 9'] }]);
});

function fixture(overrides = {}) {
    return {
        day: '2026-10-14',
        day_label: 'Wednesday, Oct 14',
        metrics: {
            day: '2026-10-14',
            window: { start: '2026-10-14T05:00:00+00:00', end: '2026-10-15T05:00:00+00:00' },
            growth: { signups: 3, signups_phone_verified: 1, signups_email_confirmed: 2, active_humans: 32, active_horses: 146, humans_total: 185,
                funnel_30d: { signed_up: 9, email_confirmed: 7, phone_verified: 2, joined_club: 5, played_hand: 4 },
                retention: { d1: { cohort: 2, returned: 1 }, d7: { cohort: 0, returned: 0 }, d30: { cohort: 1, returned: 1 } } },
            money: { cash_rake: 73222.58, tournament_rake: 21698.42, rake_paid_by_humans: 82.57, rake_paid_by_horses: 73140.01, supply_unexplained: 0,
                rake_by_club: [{ club: 'Shark Club', rake: 50000 }], top_human_rakers: [{ username: 'KingFish', rake: 82.57 }] },
            diamonds: { given_out: 138518, taken_in: 9100, net_issued: 129418, given_by_source: { daily_challenge_claim: 111933, daily_mission_milestone: 24300 },
                taken_by_sink: { wheel_spin: 5100, diamond_game: 4000 }, big_movements: [{ username: 'danimal', type: 'transfer', amount: 42080, at_ct: '03:12 PM' }],
                circulation: 1000000, circulation_usd: 10000 },
            sales: { revenue_usd: 0, diamond_packages: { count: 0, usd: 0 }, vip_new: { count: 0, usd: 0 }, vip_lifetime: { count: 0, usd: 0 }, merch: { count: 0, usd: 0 }, refunds_usd: 0, disputes: 0 },
            play: { hands: 287809, hands_cash: 250000, hands_tournament: 37809, tournaments_started: { SPIN: 4000 }, tournaments_completed: { SPIN: 3990, SNG: 1100 }, horse_fleet: { avg_seated: 800, max_seated: 820 } },
            agents: { cashouts_requested: { count: 0 }, agent_credit_invoices: 0, invoices_issued: {} },
            health: { breaks: { total: 24, passed: 24 }, deploys: { attempted: 5, shipped: 3 }, alerts_new: { critical: 122, warning: 56 }, client_errors: 804, db_timeouts: 316,
                alerts_top: [{ alertname: 'GameServer.tournament_dark_after_rebuild', severity: 'critical', n: 122 }], client_errors_top: [{ k: '57014', n: 316 }], crashes: 0, push: { sent: 10, failed: 0 } },
            engagement: { challenges_claimed: 4569 },
            security: { admin_ids: ['a', 'b'], admins: { a: 'dan', b: 'ops' } },
            capacity: { db_size_gb: 120.5, connections: 140, cache_hit_pct: 99.1 },
            freshness: { chip_ledger: '2026-10-15T05:14:00Z' },
        },
        prev: { growth: { signups: 1, active_humans: 30 }, money: { cash_rake: 60000 } },
        series: { cash_rake: [{ day: '2026-10-12', v: 50000 }, { day: '2026-10-13', v: 60000 }, { day: '2026-10-14', v: 73222.58 }] },
        mtd: { days: 14, revenue_usd: 0, cash_rake: 500000, tournament_rake: 100000, projected_revenue_usd: 0, projected_rake: 1328571.43, signups: 9, horse_net_bb: -120.5 },
        week: null,
        attention: [
            { rule: 'deploy_failed', severity: 'warning', title: '2 engine deploy attempts did not ship', status: 'fixed', resolution: 'Retried at :55' },
            { rule: 'critical_alert_rising', severity: 'critical', title: '<script>x</script> fired 122 times', status: 'not_picked_up' },
            { rule: 'drift_past_deadline', severity: 'warning', title: '53 drift incidents are open past their deadline', status: 'tracked' },
        ],
        attention_status: { fixed: 1, in_progress: 0, not_picked_up: 1, tracked: 1 },
        generated_at: '2026-10-15T12:00:00Z',
        ...overrides,
    };
}

test('subject carries attention count, signups, rake and sales', () => {
    const s = buildSubject(fixture());
    assert.equal(s, '[3 Need Attention] Smarter.Poker Daily Digest - 3 Signups, 94,921 Rake, $0.00 Sales (Oct 14)');
    assert.ok(!buildSubject(fixture({ attention: [] })).startsWith('['));
});

test('html renders every section, escapes untrusted text, has no em dashes', () => {
    const html = buildHtml(fixture(), { viewUrl: 'https://smarter.poker/api/digest/view?t=x' });
    for (const def of SECTION_DEFS) assert.ok(html.includes(esc(def.title)), def.title);
    assert.ok(html.includes('Needs Your Attention (3)'));
    assert.ok(html.includes('Recorded Alert; Assignment Unconfirmed'));
    assert.ok(html.includes('Resolved Or Reviewed'));
    assert.ok(html.includes('Not Yet Picked Up'));
    assert.ok(!html.includes('<script>x</script>'), 'attention titles are escaped');
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(html.includes('Open The Admin Dashboard'));
    assert.ok(html.includes('View This Digest Online'));
    assert.ok(html.includes('Daily Update'));
    assert.ok(html.includes('Weekly Update'));
    assert.ok(html.includes('Monthly Update'));
    assert.ok(html.indexOf('Needs Your Attention (3)') < html.indexOf('Daily Update'));
    assert.ok(html.indexOf('Daily Update') < html.indexOf('Weekly Update'));
    assert.ok(html.indexOf('Weekly Update') < html.indexOf('Monthly Update'));
    assert.ok(html.includes('Whale Watch'));
    assert.ok(html.includes('Diamond Movements Over 10,000'));
    assert.ok(!html.includes('—'), 'no em dashes');
    assert.ok(html.length < 102000, 'stays under the Gmail clipping size');
});

test('clean day says nothing needs attention', () => {
    const html = buildHtml(fixture({ attention: [], attention_status: { fixed: 0, in_progress: 0, not_picked_up: 0 } }));
    assert.ok(html.includes('Nothing needs your attention.'));
});

test('daily, weekly and monthly updates render directly under needs your attention in both html and text', () => {
    const d = fixture({ week: { from: '2026-10-08', to: '2026-10-14', revenue_usd: 12.5, cash_rake: 300000, tournament_rake: 80000, signups: 14, hands: 1000, diamonds_given: 500, diamonds_taken: 100, minted: 200, burned: 50 } });
    const html = buildHtml(d);
    assert.ok(html.includes('Daily Update'));
    assert.ok(html.includes('Weekly Update'));
    assert.ok(html.includes('Monthly Update'));
    assert.ok(html.includes('2026-10-08 To 2026-10-14'));
    assert.ok(html.indexOf('Needs Your Attention (3)') < html.indexOf('Daily Update'));
    assert.ok(html.indexOf('Daily Update') < html.indexOf('Weekly Update'));
    assert.ok(html.indexOf('Weekly Update') < html.indexOf('Monthly Update'));
    const text = buildText(d);
    assert.ok(text.indexOf('NEEDS YOUR ATTENTION (3)') < text.indexOf('DAILY UPDATE'));
    assert.ok(text.indexOf('DAILY UPDATE') < text.indexOf('WEEKLY UPDATE'));
    assert.ok(text.indexOf('WEEKLY UPDATE') < text.indexOf('MONTHLY UPDATE'));
});

test('rows compare with the prior day and the 7 day average', () => {
    const rows = sectionRows(SECTION_DEFS.find((d) => d.title === 'Money'), fixture());
    const cash = rows.find((r) => r.label === 'Cash Game Rake');
    assert.equal(cash.value, '73,222.58');
    assert.match(cash.sub, /\+13,223 vs prior day/);
    assert.match(cash.sub, /7 day avg 55,000/);
    assert.ok(cash.bars.includes('<table'));
    assert.equal(priorAverage(fixture(), 'cash_rake'), 55000);
    assert.equal(trendBars([{ v: 1 }]), '');
});

test('red only where a rule fires', () => {
    const rows = sectionRows(SECTION_DEFS.find((d) => d.title === 'Money'), fixture({ metrics: { ...fixture().metrics, money: { ...fixture().metrics.money, supply_unexplained: 5 } } }));
    assert.equal(rows.find((r) => r.label === 'Unexplained Supply Drift').red, true);
    assert.equal(rows.find((r) => r.label === 'Cash Game Rake').red, false);
});

test('phase 4 tiles: new health and security metrics render, flag red where a rule fires', () => {
    const base = fixture().metrics;
    const d = fixture({ metrics: { ...base,
        health: { ...base.health, breaks: { total: 24, passed: 23, gate_opened: 22 }, alerts_new: { ...base.health.alerts_new, critical_distinct: 4 },
            financial_alerts_open_actionable: 2, tournaments_stuck_running: 1, tournaments_past_start_registering: 3,
            engine_restarts_outside_break: 2, drift_open_manual_needed: 5, client_errors_distinct_users: 17, client_errors_top_share: 0.4167 },
        security: { ...base.security, login_probe_failures: 0, recovery_probe_failures: 1, signup_probe_failures: 2, trigger_audit_failures: 3 } } });
    const health = sectionRows(SECTION_DEFS.find((x) => x.title === 'Platform Health'), d);
    const h = (label) => health.find((r) => r.label === label);
    assert.equal(h('Engine Breaks Passed').value, '23 of 24');
    assert.equal(h('Breaks Restartable').value, '22 of 24');
    assert.equal(h('Engine Restarts Outside A Break').value, '2');
    assert.equal(h('Engine Restarts Outside A Break').red, true);
    assert.equal(h('- Distinct Critical Alerts').value, '4');
    assert.equal(h('- Actionable').value, '2');
    assert.equal(h('Tournaments Stuck Running').red, true);
    assert.equal(h('Tournaments Past Start Still Registering').value, '3');
    assert.equal(h('Tournaments Past Start Still Registering').red, true);
    assert.equal(h('- Needing Manual Repair').value, '5');
    assert.equal(h('- Distinct Users Affected').value, '17');
    assert.equal(h('- Share From The Top Error').value, '42%');
    const sec = sectionRows(SECTION_DEFS.find((x) => x.title === 'Security'), d);
    const s = (label) => sec.find((r) => r.label === label);
    assert.equal(s('Login Probe Failures').red, false);
    for (const [label, v] of [['Recovery Probe Failures', '1'], ['Signup Probe Failures', '2'], ['Trigger Audit Failures', '3']]) {
        assert.equal(s(label).value, v, label);
        assert.equal(s(label).red, true, label);
    }
    const zero = fixture({ metrics: { ...base, health: { ...base.health, tournaments_stuck_running: 0, tournaments_past_start_registering: 0, engine_restarts_outside_break: 0 },
        security: { ...base.security, recovery_probe_failures: 0, signup_probe_failures: 0, trigger_audit_failures: 0 } } });
    for (const r of [...sectionRows(SECTION_DEFS.find((x) => x.title === 'Platform Health'), zero), ...sectionRows(SECTION_DEFS.find((x) => x.title === 'Security'), zero)]) {
        if (/Stuck Running|Past Start|Restarts Outside|Recovery Probe|Signup Probe|Trigger Audit/.test(r.label)) assert.equal(r.red, false, r.label);
    }
});

test('phase 4 tiles: an older day without the new keys shows n/a, not 0, not red, no em dash, no crash', () => {
    const d = fixture({ prev: { health: { tournaments_stuck_running: 4 } } });
    const health = sectionRows(SECTION_DEFS.find((x) => x.title === 'Platform Health'), d);
    const sec = sectionRows(SECTION_DEFS.find((x) => x.title === 'Security'), d);
    const labels = ['Breaks Restartable', 'Engine Restarts Outside A Break', '- Distinct Critical Alerts', '- Actionable', 'Tournaments Stuck Running',
        'Tournaments Past Start Still Registering', '- Needing Manual Repair', '- Distinct Users Affected', '- Share From The Top Error',
        'Recovery Probe Failures', 'Signup Probe Failures', 'Trigger Audit Failures'];
    for (const label of labels) {
        const r = [...health, ...sec].find((x) => x.label === label);
        assert.ok(r, label);
        assert.equal(r.value, 'n/a', label);
        assert.equal(r.red, false, label);
        assert.equal(r.sub, '', label);
    }
    assert.equal(health.find((r) => r.label === 'Engine Breaks Passed').value, '24 of 24', 'existing breaks tile unchanged');
    const noBreaks = fixture({ metrics: { ...fixture().metrics, health: { ...fixture().metrics.health, breaks: undefined } } });
    assert.equal(sectionRows(SECTION_DEFS.find((x) => x.title === 'Platform Health'), noBreaks).find((r) => r.label === 'Breaks Restartable').value, 'n/a');
    const html = buildHtml(d);
    assert.ok(html.includes('Trigger Audit Failures'));
    assert.ok(!html.includes('\u2014'), 'no em dashes');
    assert.match(buildText(d), /Recovery Probe Failures: n\/a/);
});

test('plain text version lists attention and sections', () => {
    const t = buildText(fixture());
    assert.match(t, /NEEDS YOUR ATTENTION \(3\)/);
    assert.match(t, /Cash Game Rake: 73,222.58/);
});

test('signed view link verifies, expires and refuses tampering', () => {
    process.env.CRON_SECRET = 'test-secret-value-123';
    const t = signViewToken('2026-10-14', 45, Date.parse('2026-10-15T12:00:00Z'));
    assert.equal(verifyViewToken(t, Date.parse('2026-10-20T00:00:00Z')), '2026-10-14');
    assert.equal(verifyViewToken(t, Date.parse('2026-12-31T00:00:00Z')), null, 'expired');
    assert.equal(verifyViewToken(t.replace('2026-10-14', '2026-10-13'), Date.parse('2026-10-20T00:00:00Z')), null, 'other day');
    assert.equal(verifyViewToken('garbage'), null);
});

test('recipient and phone defaults', () => {
    delete process.env.DAILY_DIGEST_TO;
    assert.deepEqual(digestRecipients(), [], 'no literal fallback recipient');
    process.env.DAILY_DIGEST_TO = 'owner@example.test, second@example.test';
    assert.deepEqual(digestRecipients(), ['owner@example.test', 'second@example.test']);
});

test('long grouped attention titles end at a complete item', () => {
    const long = '9 critical alert types are new this week or doubled: ' + Array.from({ length: 12 }, (_, i) => `AlertName${i} (41, 10 the day before)`).join('; ');
    const s = shortTitle(long);
    assert.ok(s.length <= 270);
    assert.ok(s.endsWith(' and more'));
    assert.ok(!/befo and more$/.test(s));
    assert.equal(shortTitle('short'), 'short');
});

test('admins come from the database, like the Pep Nation Lab digest; the env list is only a fallback', async () => {
    const users = { a1: 'admin-one@example.test', a2: null };
    const fakeSb = (rows) => ({
        from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: rows }) }) }) }),
        auth: { admin: { getUserById: async (id) => ({ data: { user: users[id] ? { email: users[id] } : null } }) } },
    });
    process.env.DAILY_DIGEST_TO = 'fallback@example.test';
    const got = await adminRecipients(fakeSb([{ id: 'a1', full_name: 'Admin One' }, { id: 'a2', username: 'noemail' }]));
    assert.deepEqual(got, [{ id: 'a1', name: 'Admin One', email: 'admin-one@example.test' }], 'admins without an email are skipped');
    const none = await adminRecipients(fakeSb([]));
    assert.deepEqual(none, [{ id: null, name: 'Admin', email: 'fallback@example.test' }]);
    delete process.env.DAILY_DIGEST_TO;
});

test('the digest is straight data: no AI module, no model call', async () => {
    const fs = await import('node:fs');
    assert.ok(!fs.existsSync(new URL('../src/lib/dailyDigest/aiSummary.mjs', import.meta.url)));
    const src = fs.readFileSync(new URL('../src/lib/dailyDigest/assemble.mjs', import.meta.url), 'utf8');
    assert.ok(!/anthropic|grok|openai/i.test(src));
    assert.ok(!buildHtml(fixture()).includes('Daniel'), 'no personal name is baked into the template');
});

const ROSTER = {
    as_of: '2026-10-14T21:15:00+00:00', size: 43, demand: 43, plo_count: 2, refreshes_today: 4,
    members: [
        { rank: 1, name: 'Ace<Horse>', bb100: 12.34, hands: 15000, plo: true, plo_bb100: 6.5 },
        { rank: 2, name: 'Cash Cow', bb100: 3.1, hands: 9000, plo: false, plo_bb100: null },
    ],
    added: ['Cash Cow'], dropped: ['Old Timer'], plo_added: [], plo_dropped: ['Fishy'],
};

test('horse roster card: size, PLO list, changes and every member, escaped', () => {
    const d = fixture({ horse_roster: ROSTER });
    const html = buildHtml(d);
    assert.match(html, /Horse Roster/);
    assert.match(html, /Horses At Cash/);
    assert.match(html, /Sized to 43 live cash games/);
    assert.match(html, /PLO List/);
    assert.match(html, /Old Timer/);
    assert.match(html, /Fishy/);
    assert.match(html, /1\. Ace&lt;Horse&gt;/);
    assert.ok(!html.includes('Ace<Horse>'));
    assert.match(html, /PLO 6\.5 BB\/100/);
    assert.ok(!html.includes('\u2014'));
    const rows = horseRosterRows(d);
    assert.equal(rows.length, 6 + 2);
    assert.equal(rows.find((r) => r[0] === 'Added To The PLO List')[1], 'None');
    const text = buildText(d);
    assert.match(text, /HORSE ROSTER/);
    assert.match(text, /2\. Cash Cow: 3\.1 BB\/100/);
    const nums = allowedNumbers(d);
    for (const n of ['43', '35', '50', '12.34', '15000']) assert.ok(nums.has(n), n);
});

test('no roster in the digest: no card, no text section, nothing breaks', () => {
    const d = fixture();
    assert.ok(!buildHtml(d).includes('Horse Roster'));
    assert.ok(!buildText(d).includes('HORSE ROSTER'));
    assert.deepEqual(horseRosterRows(fixture({ horse_roster: null })), []);
});

 test('attention never promises a fleet or infers assignment from a recorded alert', () => {
    for (const rendered of [buildHtml(fixture()), buildText(fixture())]) {
        assert.doesNotMatch(rendered, /alert-fixing fleet|fleet queue|fixed overnight/i);
        assert.match(rendered, /Recorded Alert; Assignment Unconfirmed/);
    }
});

test('review and investigation labels do not promise that a repair was completed', () => {
    const d = fixture({ attention: [
        { title: 'Reviewed movement', status: 'fixed', resolution: 'Verified legitimate credit' },
        { title: 'Current investigation', status: 'in_progress' },
    ] });
    for (const rendered of [buildHtml(d), buildText(d)]) {
        assert.match(rendered, /Resolved Or Reviewed/);
        assert.match(rendered, /Under Investigation/);
        assert.doesNotMatch(rendered, /Marked Fixed|Being Fixed|marked fixed/);
        assert.match(rendered, /Verified legitimate credit/);
    }
});

test('the signed view link precedes a long roster that Gmail clips', () => {
    const members = Array.from({ length: 938 }, (_, i) => ({ rank: i + 1, name: `Horse ${i + 1}`, bb100: 1, hands: 5000 }));
    const d = fixture({ horse_roster: { ...ROSTER, members } });
    const url = 'https://smarter.poker/api/digest/view?t=test&day=24';
    const html = buildHtml(d, { viewUrl: url });
    assert.ok(html.length > 102000, 'reproduces the clipped long-email case');
    assert.ok(html.indexOf('View This Digest Online') < html.indexOf('Needs Your Attention'));
    assert.ok(html.includes('Horse 938'), 'the full roster is retained');
    assert.ok(html.includes('t=test&amp;day=24'), 'the signed URL is escaped');
    const text = buildText(d, { viewUrl: url });
    assert.ok(text.indexOf(`View online: ${url}`) < text.indexOf('NEEDS YOUR ATTENTION'));
    assert.ok(text.includes('Horse 938'));
});

const PLAYER_TOTALS = {
    day: '2026-10-24',
    totals: { players: 2, net: 1381.81, cash_net: 1491.81, tournament_net: -110, diamond_arena_net: -106, cash_rake: 723.88,
        tournament_rake: 6.18, diamond_arena_rake: 0, hands: 915, minutes: 942, wallet_end: 479.9 },
    players: [
        { username: 'Woo<Woo>', net: 1481.81, cash_net: 1481.81, tournament_net: 0, cash_rake: 723.88, tournament_rake: 0,
            hands: 782, minutes: 822, wallet_end: 479.9, diamonds_end: 275,
            games: [
                { kind: 'cash', label: 'PLO5 1/2', hands: 362, net: 1233.6, rake: 459.37, minutes: 473 },
                { kind: 'cash', label: 'NLH 1/2', hands: 53, net: -190.7, rake: 28.48, minutes: 55 },
            ] },
        { username: 'badbeets', net: -100, cash_net: 0, tournament_net: -100, cash_rake: 0, tournament_rake: 6.18,
            hands: 133, minutes: 120, wallet_end: 0, diamonds_end: 5,
            games: [
                { kind: 'tournament', label: 'Nightly 10K (NLH)', type: 'MTT', entries: 2, hands: 93, net: -70, rake: 4.07, minutes: 87 },
                { kind: 'diamond_arena', label: 'NLH 1/2', hands: 42, net: -106, rake: 0, minutes: 32 },
            ] },
    ],
};

test('real player totals: day totals, rake split, balances, time and every game per player', () => {
    const d = fixture({ player_totals: PLAYER_TOTALS });
    const html = buildHtml(d);
    assert.match(html, /Real Player Totals/);
    assert.match(html, /Real Players Who Played/);
    assert.match(html, /Rake Paid - Cash Games/);
    assert.match(html, /723\.88/);
    assert.match(html, /Rake Paid - Tournaments/);
    assert.match(html, /Woo&lt;Woo&gt;/);
    assert.ok(!html.includes('Woo<Woo>'), 'player names are escaped');
    assert.match(html, /\+1,481\.81/);
    assert.match(html, /13h 42m played, 782 hands/);
    assert.match(html, /479\.9 chips/);
    assert.match(html, /275 diamonds/);
    assert.match(html, /PLO5 1\/2 Cash/);
    assert.match(html, /-190\.7/);
    assert.match(html, /Nightly 10K \(NLH\) \(MTT\) x2/);
    assert.match(html, /Diamond Arena NLH 1\/2 \(Diamonds\)/);
    assert.match(html, /Diamond Arena Won \/ Lost \(Diamonds\)/);
    assert.ok(html.indexOf('Real Player Totals') < html.indexOf('Growth'), 'near the top, before the sections');
    assert.ok(!html.includes('\u2014'));
    const text = buildText(d);
    assert.match(text, /REAL PLAYER TOTALS/);
    assert.match(text, /Woo<Woo>: \+1,481\.81  \(13h 42m played, 782 hands\)/);
    assert.match(text, /- PLO5 1\/2 Cash: \+1,233\.6  \(362 hands, 7h 53m, rake 459\.37\)/);
    assert.match(text, /Balances At End Of Day: 0 chips  \(5 diamonds\)/);
    assert.equal(playerTotalsRows(d).players.length, 2);
});

test('real player totals: absent means no card, an error says so plainly, an empty day says nobody played', () => {
    const d = fixture();
    assert.ok(!buildHtml(d).includes('Real Player Totals'));
    assert.ok(!buildText(d).includes('REAL PLAYER TOTALS'));
    assert.equal(playerTotalsRows(d), null);
    const broken = fixture({ player_totals: { day: '2026-10-24', error: 'canceling statement due to <timeout>' } });
    assert.match(buildHtml(broken), /Player totals could not be built/);
    assert.match(buildHtml(broken), /&lt;timeout&gt;/);
    assert.match(buildText(broken), /Player totals could not be built: canceling statement/);
    const empty = fixture({ player_totals: { day: '2026-10-24', totals: { players: 0 }, players: [] } });
    assert.match(buildHtml(empty), /No real player played a hand or a tournament/);
});

test('signed results and durations read the way a person says them', () => {
    assert.equal(fmtSigned(1233.6), '+1,233.6');
    assert.equal(fmtSigned(-0.1), '-0.1');
    assert.equal(fmtSigned(0), '0');
    assert.equal(fmtSigned(null), '0');
    assert.equal(fmtMinutes(45), '45m');
    assert.equal(fmtMinutes(822), '13h 42m');
    assert.equal(fmtMinutes(60), '1h 00m');
});

test('the digest stays inside its 600px card: no value or sub-line can force it wider (Dan, 2026-10-26)', () => {
    // An 886-character value and long grey sub-lines were white-space:nowrap and
    // stretched the Oct 25 email to 6,300px in Gmail, labels far from numbers.
    const html = buildHtml(fixture());
    assert.ok(html.includes('max-width:600px'), 'the card keeps its 600px width');
    assert.ok(!/<td[^>]*text-align:right;white-space:nowrap;[^>]*>\s*<span[^>]*>[^<]{29,}/.test(html), 'no long value is held on one line');
    for (const m of html.matchAll(/<div style="color:[^"]*font-size:11px;margin-top:2px;([^"]*)">/g)) {
        assert.ok(m[1].includes('white-space:normal'), 'every grey sub-line can wrap');
    }
});

test('BBJ is included once in rake totals, never deducted again from net', () => {
    const p = structuredClone(PLAYER_TOTALS);
    p.totals.bbj_rake = 77.96;
    p.totals.won = 1481.81;
    p.totals.lost = 100;
    p.players[0].bbj_rake = 70;
    const d = fixture({ player_totals: p });
    const rows = playerTotalsRows(d);
    assert.deepEqual(rows.summary.find(r => r[0] === 'BBJ Rake Paid').slice(0, 2), ['BBJ Rake Paid', '77.96']);
    assert.equal(rows.summary.find(r => r[0] === 'Rake Paid - Total')[1], '808.02');
    assert.equal(rows.summary.find(r => r[0] === 'Players Net Won / Lost (Chips)')[1], '+1,381.81');
    assert.equal(rows.summary.find(r => r[0] === 'Winning Players / Losing Players')[1], '+1,481.81 / -100');
    assert.equal(rows.players[0].rows[1][1], '793.88');
    for (const output of [buildHtml(d), buildText(d)]) assert.match(output, /BBJ Rake Paid/);
    assert.equal(playerTotalsRows(fixture({ player_totals: PLAYER_TOTALS })).summary.find(r => r[0] === 'BBJ Rake Paid')[1], 'Unavailable');
});

test('email keeps all operating sections below clipping size with a full roster and player games', () => {
    const members = Array.from({ length: 1000 }, (_, i) => ({ rank: i + 1, name: `Horse ${i + 1}`, bb100: 1, hands: 5000 }));
    const players = Array.from({ length: 30 }, (_, i) => ({ ...PLAYER_TOTALS.players[0], username: `Player ${i}`, games: Array(20).fill(PLAYER_TOTALS.players[0].games[0]) }));
    const d = fixture({ horse_roster: { ...ROSTER, members }, player_totals: { ...PLAYER_TOTALS, players } });
    const opts = { email: true, viewUrl: 'https://smarter.poker/api/digest/view?t=x' };
    const html = buildHtml(d, opts);
    assert.ok(Buffer.byteLength(html) < 102000, `email bytes: ${Buffer.byteLength(html)}`);
    for (const def of SECTION_DEFS) assert.ok(html.includes(def.title), def.title);
    assert.match(html, /Full Player And Horse Details/);
    assert.ok(!html.includes('Horse 1000'));
    assert.ok(html.includes('Player 29'), 'every human stays in the email');
    assert.ok(!html.includes('PLO5 1/2 Cash'), 'per-game details are linked online');
    const online = buildHtml(d, { ...opts, email: false });
    assert.match(online, /Horse 1000/);
    assert.match(online, /Player 29/);
    assert.match(buildText(d), /Horse 1000/);
});

test('incomplete player periods are unavailable, never presented as complete totals', () => {
    const p = { ...PLAYER_TOTALS, period: {
        week: { from: '2026-10-20', to: '2026-10-26', players: 8, net: 987654, missing_days: 4 },
        month: { from: '2026-10-01', to: '2026-10-26', players: 9, net: 876543, missing_days: 20 },
    } };
    for (const output of [buildHtml(fixture({ player_totals: p })), buildText(fixture({ player_totals: p }))]) {
        assert.match(output, /missing days/);
        assert.ok(!output.includes('987,654') && !output.includes('876,543'));
    }
});

test('assembler uses the BBJ and period RPC and selects the compact email rendering', async () => {
    const { assembleDigest, loadPlayerTotals } = await import('../src/lib/dailyDigest/assemble.mjs');
    const calls = [];
    const sb = { rpc: async (name, args) => { calls.push([name, args]); return { data: name === 'fn_sp_daily_digest' ? fixture() : PLAYER_TOTALS, error: null }; } };
    const out = await assembleDigest(sb, '2026-10-26', { withCosts: false, dispatch: false });
    assert.ok(calls.some(([n]) => n === 'fn_sp_digest_player_report'));
    assert.equal(out.opts.email, true);
    assert.match(out.html, /Full Player And Horse Details/);
    assert.deepEqual(await loadPlayerTotals({ rpc: async () => ({ error: { message: 'timeout' } }) }, '2026-10-26'), { day: '2026-10-26', error: 'timeout' });
});

test('email layout fixes the card width and lets long alert identifiers wrap', () => {
    const html = buildHtml(fixture(), { email: true });
    assert.match(html, /table-layout:fixed;max-width:600px/);
    assert.match(html, /overflow-wrap:anywhere/);
    assert.match(html, /font-size:14px;color:#e7edf3;/);
});


test('spins report splits actual chips and diamonds, marks provisional profit and escapes recipients', async () => {
    const digest = fixture({ spins_spend: { spins: {
        humans: { spins: 1, diamonds_collected: 100, chips_paid: 0.25, direct_chips_paid: 0.25, profit_chip_equivalent: 0.75 },
        horses: { spins: 1, diamonds_collected: 300, chips_paid: 2, direct_chips_paid: 2, profit_chip_equivalent: 1, pending_awards: 1 },
        total: { spins: 2, diamonds_collected: 400, chips_paid: 2.25, profit_chip_equivalent: 1.75, pending_awards: 1 },
    }, spend: [{ recipient: '<Human>', recipient_kind: 'human', category: 'leaderboard_payout', from_type: 'union_wallet', to_type: 'player_wallet', amount: 5, transactions: 1 },
    { recipient: 'Bank', recipient_kind: 'internal', category: 'promo', from_type: 'bbj_pool', to_type: 'union_wallet', amount: 10, transactions: 1 }] } });
    for (const output of [buildHtml(digest), buildText(digest)]) {
        assert.match(output, /Diamond Spins/i);
        assert.match(output, /2.25 Chips/);
        assert.match(output, /400 Diamonds/);

        assert.match(output, /Promo Player Payouts - Chips/i);
        assert.match(output, /Internal Funding Movements - Chips/i);
    }
    assert.match(buildHtml(digest), /&lt;Human&gt;/);
    const email = buildHtml(digest, { email: true });
    assert.match(email, /digest-row/);
    assert.match(email, /Total Paid/);
    assert.match(email, /5 Chips/);
    assert.match(email, /&lt;Human&gt;/);
    assert.ok(!buildHtml(digest).includes('<Human>'));
    const { loadSpinsSpend } = await import('../src/lib/dailyDigest/assemble.mjs');
    assert.deepEqual(await loadSpinsSpend({ rpc: async () => ({ error: { message: 'timeout' } }) }, '2026-10-27'), { day: '2026-10-27', error: 'timeout' });
    assert.match(buildText(fixture({ spins_spend: { error: 'timeout' } })), /Unavailable.*timeout/);
});


test('money units and promo versus leaderboard totals remain separate', async () => {
    const {spinsSpendRows} = await import('../src/lib/dailyDigest/render.mjs');
    const d=fixture({spins_spend:{spins:{total:{diamonds_collected:31297,diamonds_paid:50,chips_paid:283.13,direct_chips_paid:124.79,bonus_chips_paid:158.34,profit_chip_equivalent:29.34}},spend:[{category:'promo',to_type:'player_wallet',amount:5,recipient:'A'},{category:'leaderboard_payout',to_type:'player_wallet',amount:10,recipient:'B'}]}});
    const sections=spinsSpendRows(d);
    assert.ok(sections.find(([t])=>t==='Diamond Spins - Diamonds')[1].some(r=>r[1]==='31,247 Diamonds'));
    assert.equal(sections.find(([t])=>t==='Promo Player Payouts - Chips')[1][0][1],'5 Chips');
    assert.equal(sections.find(([t])=>t==='Leaderboard Player Payouts - Chips')[1][0][1],'10 Chips');
    assert.ok(!buildHtml(d).includes('Promo, Leaderboard And Setup Ledger Movements'));
    assert.ok(!buildHtml(d).includes('Chips Equivalent'));
});

test('a report cancelled by a statement timeout is retried after the contention passes, other errors are final', async () => {
    const { loadPlayerTotals, loadSpinsSpend, rpcWithRetry } = await import('../src/lib/dailyDigest/assemble.mjs');
    const fast = { sleep: async () => {}, delays: [1, 1] };
    let n = 0;
    const flaky = { rpc: async () => (++n < 3 ? { error: { message: 'canceling statement due to statement timeout' } } : { data: { day: 'd', ok: true }, error: null }) };
    assert.deepEqual(await loadSpinsSpend(flaky, 'd', fast), { day: 'd', ok: true });
    assert.equal(n, 3, 'two cancelled attempts, then the success');
    n = 0;
    const dead = { rpc: async () => { n++; return { error: { message: 'canceling statement due to statement timeout' } }; } };
    assert.deepEqual(await loadPlayerTotals(dead, 'd', fast), { day: 'd', error: 'canceling statement due to statement timeout' });
    assert.equal(n, 3, 'gives up after the configured retries');
    n = 0;
    const final = { rpc: async () => { n++; return { error: { message: 'permission denied' } }; } };
    await rpcWithRetry(final, 'x', {}, fast);
    assert.equal(n, 1, 'a non-timeout error is not retried');
    n = 0;
    await rpcWithRetry(dead, 'x', {}, { ...fast, delays: [50], budget: { deadline: Date.now() } });
    assert.equal(n, 1, 'no retry starts past the shared budget');
});

test('the digest is loaded once for all recipients and the reports do not race the main read', async () => {
    const { loadDigestData, renderDigest } = await import('../src/lib/dailyDigest/assemble.mjs');
    const order = [];
    let inflight = 0, maxInflight = 0;
    const sb = { rpc: async (name) => {
        order.push(name); inflight++; maxInflight = Math.max(maxInflight, inflight);
        await new Promise((r) => setTimeout(r, 5)); inflight--;
        return { data: name === 'fn_sp_daily_digest' ? fixture() : PLAYER_TOTALS, error: null };
    } };
    const data = await loadDigestData(sb, '2026-10-28', { withCosts: false, dispatch: false });
    assert.equal(maxInflight, 1, 'one database read at a time');
    assert.deepEqual(order, ['fn_sp_daily_digest', 'fn_sp_digest_player_report', 'fn_sp_digest_spins_spend', 'fn_sp_digest_signups', 'fn_sp_digest_free_buy_funding', 'fn_sp_digest_house_figures', 'fn_sp_digest_daily_results', 'fn_sp_digest_promo_chips', 'fn_sp_digest_rakeback_invoices', 'fn_sp_digest_trivia', 'hg_daily_summary', 'organizer_invite_funnel', 'poker_near_me_week']);
    const a = renderDigest('2026-10-28', data, { recipientName: 'Ann' });
    const b = renderDigest('2026-10-28', data, { recipientName: 'Bob' });
    assert.equal(order.length, 12, 'rendering for a second admin reads nothing');
    assert.match(a.html, /Ann/); assert.match(b.html, /Bob/);
    const fs = await import('node:fs');
    const route = fs.readFileSync(new URL('../pages/api/cron/daily-digest.js', import.meta.url), 'utf8');
    assert.match(route, /loadDigestData\(sb, day\)/);
    assert.ok(!/for \(const a of admins\) \{\s*out = await assembleDigest/.test(route), 'no per-admin reload');
});

test('a delayed retry wakeup never starts a report after its deadline', async () => {
    const { rpcWithRetry } = await import('../src/lib/dailyDigest/assemble.mjs');
    let clock = 100, calls = 0;
    const originalNow = Date.now;
    Date.now = () => clock;
    try {
        const result = await rpcWithRetry({ rpc: async () => {
            calls++;
            return { error: { message: 'canceling statement due to statement timeout' } };
        } }, 'report', {}, { budget: { deadline: 200 }, delays: [10], sleep: async () => { clock = 201; } });
        assert.equal(calls, 1);
        assert.match(result.error.message, /statement timeout/);
    } finally { Date.now = originalNow; }
});

test('the signed online view executes the shared serial loader without dispatching or provider costs', async () => {
    const fs = await import('node:fs/promises');
    const { loadDigestData, loadPlayerTotals, loadSpinsSpend } = await import('../src/lib/dailyDigest/assemble.mjs');
    const source = await fs.readFile(new URL('../pages/api/digest/view.js', import.meta.url), 'utf8');
    // Execute the actual handler, replacing only module imports and external boundaries.
    const body = source.replace(/^import .*;\n/gm, '').replace('export const config =', 'const config =').replace('export default async function handler', 'return async function handler');
    const order = [];
    let inFlight = 0, maxInFlight = 0;
    const sb = { rpc: async (name, args) => {
        order.push(name);
        maxInFlight = Math.max(maxInFlight, ++inFlight);
        await new Promise(resolve => setTimeout(resolve, 1));
        inFlight--;
        if (name === 'fn_sp_daily_digest') {
            assert.equal(args.p_dispatch, false);
            return { data: fixture(), error: null };
        }
        return { data: name === 'fn_sp_digest_player_report' ? PLAYER_TOTALS : { spins: {} }, error: null };
    } };
    let options;
    const handler = new Function('createClient', 'verifyViewToken', 'viewUrlFor', 'buildHtml', 'loadDigestData', 'loadPlayerTotals', 'loadSpinsSpend', body)(
        () => sb, () => '2026-10-28', () => 'https://example.test/view', buildHtml,
        async (client, day, opts) => { options = opts; return loadDigestData(client, day, opts); }, loadPlayerTotals, loadSpinsSpend,
    );
    const oldUrl = process.env.NEXT_PUBLIC_SUPABASE_URL, oldKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-only';
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, send(v) { this.body = v; return this; } };
    try {
        await handler({ method: 'GET', query: { t: 'fixture' } }, res);
        assert.equal(maxInFlight, 1, 'online reports must not compete for the database');
        assert.deepEqual(options, { withCosts: false, dispatch: false });
        assert.deepEqual(order, ['fn_sp_daily_digest', 'fn_sp_digest_player_report', 'fn_sp_digest_spins_spend', 'fn_sp_digest_signups', 'fn_sp_digest_free_buy_funding', 'fn_sp_digest_house_figures', 'fn_sp_digest_daily_results', 'fn_sp_digest_promo_chips', 'fn_sp_digest_rakeback_invoices', 'fn_sp_digest_trivia', 'hg_daily_summary', 'organizer_invite_funnel', 'poker_near_me_week']);
        assert.equal(res.code, 200);
        assert.equal(res.headers['Cache-Control'], 'no-store');
        assert.match(res.body, /Real Player Totals/i);
    } finally {
        if (oldUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = oldUrl;
        if (oldKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = oldKey;
    }
});

test('explicit live verification rejects wrong revisions and broken sections without sending email or exposing links', async () => {
    const { verifyDigestLive } = await import('../scripts/verify-digest-live.mjs');
    const oldSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'fixture-only-secret';
    const sha = 'a'.repeat(40);
    let calls = [];
    const response = html => new Response(html, { headers: { 'content-type': 'text/html', 'cache-control': 'no-store' } });
    const fetchImpl = async (url, opts) => {
        calls.push([url, opts]);
        return url.endsWith('/api/health') ? Response.json({ version: sha, deploymentId: 'fixture' }) : response('Daily Update Weekly Update Monthly Update Real Player Totals Diamond Spins Free Buy And Guarantee Funding'
            + ' Horse Cash Result (Chips) Horse Tournament Result (Chips) Human Cash Result (Chips) Human Tournament Result (Chips) Kingfish Result (Included In Human Totals) Daily Chip Reconciliation BALANCED: 0</tr><tr>Chip Supply Verification BALANCED: 0</tr>'
            + '<div>Tournament.finish: 1,301 of 1,309 verified fixed (Fix: receipt &lt;safe&gt;)</div>'
            + '<div>CriticalPage.midway_free_buy_missing: 2 of 2 verified fixed</div>');
    };
    try {
        const report = await verifyDigestLive({ day: '2026-10-28', expectedSha: sha, fetchImpl });
        assert.equal(report.playerTotals, 'rendered');
        assert.equal(report.chipReconciliation, 'balanced');
        assert.equal(report.kingfishIncluded, true);

        assert.deepEqual(report.alertFixes, [
            { alertname: 'Tournament.finish', verified: 1301, total: 1309 },
            { alertname: 'CriticalPage.midway_free_buy_missing', verified: 2, total: 2 },
        ]);
        assert.equal(calls.length, 2);
        assert.ok(calls[1][0].startsWith('https://smarter.poker/api/digest/view?t='));
        assert.equal(calls[1][1].redirect, 'error');
        assert.doesNotMatch(JSON.stringify(report), /fixture-only-secret|\?t=/);
        calls = [];
        const unverifiedFetch = async (url, opts) => {
            const original = await fetchImpl(url, opts);
            if (url.endsWith('/api/health')) return original;
            return response((await original.text()).replaceAll('BALANCED: 0', 'UNVERIFIED')
                + ' Daily chip reconciliation could not be verified');
        };
        await assert.rejects(verifyDigestLive({ day: '2026-10-28', expectedSha: sha, fetchImpl: unverifiedFetch }), /unverified/);
        const negative = await verifyDigestLive({ day: '2026-10-28', expectedSha: sha,
            reconciliationMode: 'unverified', fetchImpl: unverifiedFetch });
        assert.equal(negative.chipReconciliation, 'unverified');
        assert.equal(negative.reconciliationMode, 'unverified');
        assert.doesNotMatch(JSON.stringify(negative), /fixture-only-secret|\?t=/);
        await assert.rejects(verifyDigestLive({ day: '2026-10-28', expectedSha: sha,
            reconciliationMode: 'unverified', fetchImpl }), /Expected unverified/);
        for (const wrong of ['Daily chip reconciliation has discrepancies; see Daily Update', '']) {
            await assert.rejects(verifyDigestLive({ day: '2026-10-28', expectedSha: sha,
                reconciliationMode: 'unverified', fetchImpl: async (url, opts) => {
                    const original = await unverifiedFetch(url, opts);
                    return url.endsWith('/api/health') ? original : response((await original.text())
                        .replace('Daily chip reconciliation could not be verified', wrong));
                } }), /Unverified reconciliation headline/);
        }
        await assert.rejects(verifyDigestLive({ day: '2026-10-28', expectedSha: sha,
            reconciliationMode: 'anything', fetchImpl }), /Invalid reconciliation witness mode/);
        calls = [];
        await assert.rejects(verifyDigestLive({ day: '2026-10-28', expectedSha: 'b'.repeat(40), fetchImpl }), /revision differs/);
        assert.equal(calls.length, 1, 'a wrong deployment never reads the report');
        await assert.rejects(verifyDigestLive({ day: '2026-10-28', expectedSha: sha, fetchImpl: async url =>
            url.endsWith('/api/health') ? Response.json({ version: sha }) : response('Daily Update Weekly Update Monthly Update Real Player Totals Diamond Spins Free Buy And Guarantee Funding Report Unavailable private-server-detail ?t=private-link') }), error =>
                error.message === 'A live report section failed: Free Buy And Guarantee Funding (Report unavailable)');
        for (const [section, failure, category] of [
            ['Real Player Totals', 'Player totals could not be built', 'Player totals unavailable'],
            ['Diamond Spins', 'canceling statement due to statement timeout', 'Statement timeout'],
        ]) {
            const html = `Daily Update Weekly Update Monthly Update Free Buy And Guarantee Funding Real Player Totals Diamond Spins ${section} ${failure} private-server-detail`;
            await assert.rejects(verifyDigestLive({ day: '2026-10-28', expectedSha: sha, fetchImpl: async url =>
                url.endsWith('/api/health') ? Response.json({ version: sha }) : response(html) }), error =>
                    error.message === `A live report section failed: ${section} (${category})`);
        }
        await assert.rejects(verifyDigestLive({ day: '2026-10-28', expectedSha: sha, fetchImpl: async url => {
            if (url.endsWith('/api/health')) return Response.json({ version: sha });
            throw new Error(`network failure at ${url}`);
        } }), error => error.message === 'Production digest request failed');
    } finally { if (oldSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = oldSecret; }
});

// New Sign-Ups and Welcome-Back Chips (Dan 2026-11-04)
const SIGNUPS = {
    day: '2026-10-14', signup_count: 3,
    signups: [
        { username: 'Luvtasuck', display_name: 'Luvtasuck', signed_up_ct: '04:00 AM', referred_by: 'phucmot', referral_code_used: '1002337', agent: 'phucmot',
          clubs: [{ club: 'KINGS CLUB', is_kings_club: true, agent: 'phucmot' }], in_kings_club: true, joined_a_club: true, hands: 30, played_hand: true, first_hand_ct: 'Oct 14 05:00 AM', phone_on_file: true, phone_verified: true, email_confirmed: true, welcome_back: null },
        { username: 'Willian', display_name: 'Willian Soares', signed_up_ct: '02:18 PM', referred_by: null, agent: null, clubs: [], in_kings_club: false, joined_a_club: false, hands: 0, played_hand: false, phone_on_file: false, phone_verified: false, email_confirmed: true, welcome_back: null },
        { username: 'Breezy', display_name: 'Breezy', signed_up_ct: '10:17 PM', referred_by: 'Probyourmom', agent: 'Probyourmom',
          clubs: [{ club: 'Club Savage', is_kings_club: false, agent: 'Probyourmom' }], in_kings_club: false, joined_a_club: true, hands: 0, played_hand: false, phone_on_file: true, phone_verified: false, email_confirmed: true, welcome_back: { status: 'awarded' } },
    ],
    welcome_back: { amount: 25, awarded_count: 1,
        awarded: [{ username: 'Breezy', display_name: 'Breezy', signed_up_ct: 'Oct 13 10:17 PM', awarded_ct: '11:00 PM', amount: 25, club: 'KINGS CLUB', push: true, push_status: 'no device', email: 'sent', text: 'no phone', played_since: false }],
        waiting_count: 2, waiting_for_club: [{ username: 'TheSAUCE' }, { username: 'PokerMogul' }],
        failed_count: 1, failed: [{ username: 'Broke', error: 'Insufficient Promo Balance', since_ct: 'Oct 14 01:17 AM' }] },
};

test('the New Sign-Ups card names every sign-up with referrer, agent and KINGS CLUB membership', () => {
    const s = signupsRows(fixture({ signups: SIGNUPS }));
    assert.equal(s.title, 'New Sign-Ups (Real Players) - 3');
    assert.equal(s.rows.length, 3);
    assert.deepEqual(s.rows[0].slice(0, 2), ['Luvtasuck', 'KINGS CLUB']);
    assert.match(s.rows[0][2], /Referred by phucmot \(code 1002337\); Agent phucmot; Signed up 04:00 AM; Played 30 hands, first Oct 14 05:00 AM; Phone verified/);
    assert.deepEqual(s.rows[1].slice(0, 2), ['Willian (Willian Soares)', 'No club yet']);
    assert.match(s.rows[1][2], /No referral; Signed up 02:18 PM; No hand played yet; No phone/);
    assert.equal(s.rows[2][1], 'Club Savage (not KINGS CLUB)');
    const pending = signupsRows(fixture({ signups: { ...SIGNUPS, signups: [{ ...SIGNUPS.signups[0], clubs: [{ club: 'KINGS CLUB', is_kings_club: true, status: 'pending' }] }] } }));
    assert.equal(pending.rows[0][1], 'KINGS CLUB (pending)');
    assert.match(s.rows[2][2], /Welcome-back chips sent/);
});

test('the Welcome-Back Chips card shows each award with its channels and who is still waiting for a club', () => {
    const w = welcomeBackRows(fixture({ signups: SIGNUPS }));
    assert.equal(w.title, 'Welcome-Back Chips (25 Free Chips, No Hand After 24 Hours) - 1');
    assert.deepEqual(w.rows[0].slice(0, 2), ['Breezy', '25 chips to KINGS CLUB']);
    assert.match(w.rows[0][2], /Push no device; Email sent; Text no phone; Still has not played/);
    const legacy = welcomeBackRows(fixture({ signups: { ...SIGNUPS, welcome_back: { ...SIGNUPS.welcome_back, awarded: [{ ...SIGNUPS.welcome_back.awarded[0], push_status: undefined }] } } }));
    assert.match(legacy.rows[0][2], /Push queued;/, 'before the push outcome shipped, a raised notification is only queued');
    assert.deepEqual(w.rows[1].slice(0, 2), ['Waiting To Join A Club', '2']);
    assert.match(w.rows[1][2], /TheSAUCE, PokerMogul/);
    assert.deepEqual(w.rows[2].slice(0, 2), ['Could Not Be Paid: Broke', 'Retrying hourly']);
    assert.match(w.rows[2][2], /Insufficient Promo Balance; first tried Oct 14 01:17 AM/);
});

test('both cards render in the email, the online view and the plain text, right after Growth', () => {
    const d = fixture({ signups: SIGNUPS });
    for (const html of [buildHtml(d, { email: true }), buildHtml(d, {})]) {
        assert.ok(html.indexOf('New Sign-Ups (Real Players) - 3') > html.indexOf('>Growth<'));
        assert.ok(html.indexOf('Welcome-Back Chips') < html.indexOf('Player Funnel'));
        assert.match(html, /Luvtasuck/);
        assert.match(html, /Referred by phucmot/);
    }
    const text = buildText(d, {});
    assert.match(text, /NEW SIGN-UPS \(REAL PLAYERS\) - 3\nLuvtasuck: KINGS CLUB  \(Referred by phucmot/);
    assert.match(text, /WELCOME-BACK CHIPS/);
});

test('a failed or missing sign-up report never stops the digest', () => {
    const broken = fixture({ signups: { day: '2026-10-14', error: 'canceling statement due to statement timeout' } });
    assert.match(buildHtml(broken, { email: true }), /Could not be built/);
    assert.equal(welcomeBackRows(broken).rows.length, 0);
    const none = fixture({ signups: { day: '2026-10-14', signups: [], welcome_back: { amount: 25, awarded: [], waiting_for_club: [] } } });
    assert.match(buildHtml(none, { email: true }), /Nobody signed up/);
    assert.match(buildHtml(none, { email: true }), /Nobody qualified/);
    assert.doesNotMatch(buildHtml(fixture(), { email: true }), /New Sign-Ups/);
});

test('loadSignups returns the report or a tagged error, never throws', async () => {
    const { loadSignups } = await import('../src/lib/dailyDigest/assemble.mjs');
    const sb = { rpc: async (name) => (name === 'fn_sp_digest_signups' ? { data: { day: '2026-10-14', signups: [] }, error: null } : { data: null, error: { message: 'wrong rpc' } }) };
    assert.deepEqual(await loadSignups(sb, '2026-10-14'), { day: '2026-10-14', signups: [] });
    const bad = { rpc: async () => { throw new Error('boom'); } };
    assert.deepEqual(await loadSignups(bad, '2026-10-14'), { day: '2026-10-14', error: 'boom' });
});

// Enhancements (Dan 2026-11-04): conversion, promo wallet runway, scoreboard, push coverage, nudges
const SIGNUPS_PLUS = { ...SIGNUPS,
    settings: { amount: 25, hours: 24, club_nudge_hours: 1, play_nudge_hours: 72 },
    conversion: { day: { awarded: 21, played: 3 }, week: { awarded: 21, played: 3 }, all: { awarded: 42, played: 10, chips: 1050 } },
    promo_wallet: { balance: 135877.93, low_threshold: 2500, low: false, welcome_back_7d_chips: 525, all_promo_7d_out: 140897.45, all_promo_7d_in: 112320.41, net_7d: -28577.04, awards_left_at_amount: 5435, days_left_at_welcome_back_pace: 1811.7, days_left_at_net_pace: 33.3 },
    agents_7d: [{ referrer: 'Probyourmom', signups: 5, joined: 5, kings_club: 5, played: 3, push_on: 0, welcome_back_paid: 1 }, { referrer: 'No referral', signups: 4, joined: 1, kings_club: 1, played: 1, push_on: 0, welcome_back_paid: 0 }],
    push_coverage: { week_signups: 19, week_with_device: 0, paid_total: 21, paid_with_device: 0 },
    nudges: { club_nudges_day: 7, play_nudges_day: 1, play_nudged_then_played: 0, play_nudged_total: 1, club_nudged_then_joined: 2, club_nudged_total: 7 },
    welcome_back: { ...SIGNUPS.welcome_back,
        awarded: [{ ...SIGNUPS.welcome_back.awarded[0], play_nudge: { at_ct: 'Oct 16 11:17 PM', email: 'sent', text: 'no phone' } }],
        waiting_for_club: [{ username: 'TheSAUCE', club_nudge: 'push no device, email sent, text no phone' }, { username: 'PokerMogul', club_nudge: 'not yet' }] } };

test('the Welcome-Back card opens with conversion, the promo wallet runway, push reach and the two nudges', () => {
    const w = welcomeBackRows(fixture({ signups: SIGNUPS_PLUS }));
    assert.equal(w.title, 'Welcome-Back Chips (25 Free Chips, No Hand After 24 Hours) - 1');
    assert.deepEqual(w.rows[0].slice(0, 2), ['Played A Hand Since Getting Chips', '3 of 21 (14%)']);
    assert.match(w.rows[0][2], /Last 7 days 3 of 21 \(14%\); all time 10 of 42 \(24%\), 1,050 chips paid in total/);
    assert.deepEqual(w.rows[1].slice(0, 2), ['Midway Union Promo Wallet', '135,877.93 chips']);
    assert.match(w.rows[1][2], /5,435 more awards at 25; welcome-back took 525 in 7 days; wallet out 140,897.45 \/ in 112,320.41 \(net -28,577.04\); 1,811.7 days at the welcome-back pace, 33.3 days at the wallet's net pace/);
    assert.deepEqual(w.rows[2].slice(0, 2), ['Push Enabled On A Device', '0 of 19 sign-ups this week']);
    assert.deepEqual(w.rows[3].slice(0, 2), ['Join-A-Club Nudges Sent', '7']);
    assert.match(w.rows[3][2], /2 of 7 ever nudged have since joined/);
    assert.deepEqual(w.rows[4].slice(0, 2), ['Play Nudges Sent', '1']);
    assert.match(w.rows[4][2], /sent 72 hours after the chips/);
    assert.match(w.rows[5][2], /Play nudge Oct 16 11:17 PM \(email sent, text no phone\)/);
    assert.match(w.rows[6][2], /TheSAUCE \(nudged: push no device, email sent, text no phone\), PokerMogul/);
});

test('a low promo wallet is flagged in the card and becomes a Needs Your Attention item', async () => {
    const low = { ...SIGNUPS_PLUS, promo_wallet: { ...SIGNUPS_PLUS.promo_wallet, balance: 1200, low: true, awards_left_at_amount: 48, days_left_at_net_pace: null } };
    const w = welcomeBackRows(fixture({ signups: low }));
    assert.equal(w.rows[1][0], 'Midway Union Promo Wallet - LOW');
    assert.match(w.rows[1][2], /refilled faster than it is spent this week; at or under the 2,500 line/);
    const { loadDigestData } = await import('../src/lib/dailyDigest/assemble.mjs');
    const sb = { rpc: async (name) => ({ data: name === 'fn_sp_daily_digest' ? fixture() : name === 'fn_sp_digest_signups' ? low : PLAYER_TOTALS, error: null }) };
    const { digest } = await loadDigestData(sb, '2026-10-28', { withCosts: false, dispatch: false });
    const item = digest.attention.find((a) => a.rule === 'promo_wallet_low');
    assert.ok(item, 'attention item added');
    assert.match(item.title, /down to 1,200 chips \(48 welcome-back awards left; the line is 2,500\)/);
    assert.match(buildSubject(digest), /Need Attention/);
    const okSb = { rpc: async (name) => ({ data: name === 'fn_sp_daily_digest' ? fixture() : name === 'fn_sp_digest_signups' ? SIGNUPS_PLUS : PLAYER_TOTALS, error: null }) };
    const ok = await loadDigestData(okSb, '2026-10-28', { withCosts: false, dispatch: false });
    assert.ok(!(ok.digest.attention || []).some((a) => a.rule === 'promo_wallet_low'), 'no item when the wallet is fine');
});

test('the agent scoreboard lists referrers with joined, KINGS CLUB, played, push and paid counts, in the email and the text', () => {
    const a = agentScoreboardRows(fixture({ signups: SIGNUPS_PLUS }));
    assert.equal(a.title, 'Agents And Referrers (Last 7 Days)');
    assert.deepEqual(a.rows[0], ['Probyourmom', '5 sign-ups', '5 joined a club (5 KINGS CLUB), 3 played a hand, 0 push on, 1 paid welcome-back chips']);
    assert.equal(a.rows[1][0], 'No referral');
    const html = buildHtml(fixture({ signups: SIGNUPS_PLUS }), { email: true });
    assert.ok(html.indexOf('Agents And Referrers') > html.indexOf('Welcome-Back Chips') && html.indexOf('Agents And Referrers') < html.indexOf('Player Funnel'));
    assert.match(buildText(fixture({ signups: SIGNUPS_PLUS }), {}), /AGENTS AND REFERRERS \(LAST 7 DAYS\)\nProbyourmom: 5 sign-ups/);
    assert.deepEqual(agentScoreboardRows(fixture()).rows, [], 'no report, no card');
});

// Free Buy And Guarantee Funding (Dan 2026-11-06), the shape production
// returned for 2026-11-06 plus one underfunded event.
const FUNDING = {
    day: '2026-11-06', events: 37, free_buy_events: 5, exact: 30, over: 0, under: 1, pending: 6,
    required_total: 991, posted_total: 961, promo_total: 891, house_total: 70,
    free_buy: [
        { name: 'Midnight Free Buy (NLH)', starts_ct: '12:30 AM', free_buy_format: 'pko', guarantee: 0, entries: 170, tickets: 18, player_coverage: 0, required: 170, posted: 170, promo: 170, house: 0, variance: 0, verdict: 'exact' },
        { name: 'Afternoon Free Buy (NLH)', starts_ct: '4:30 PM', free_buy_format: 'aiof', guarantee: 500, entries: 136, tickets: 49, player_coverage: 117, required: 383, posted: 383, promo: 383, house: 0, variance: 0, verdict: 'exact' },
        { name: 'Prime Time Free Buy (NLH)', starts_ct: '8:30 PM', free_buy_format: 'mystery', guarantee: 0, entries: 174, tickets: 174, player_coverage: 0, required: 174, posted: 174, promo: 174, house: 0, variance: 0, verdict: 'pending' },
    ],
    off: [{ name: 'Sunday <b>Major</b>', starts_ct: '7:00 PM', free_buy_format: null, guarantee: 1000, entries: 20, tickets: 0, player_coverage: 900, required: 100, posted: 70, promo: 0, house: 70, variance: -30, verdict: 'under' }],
    tickets: { gaming_day: '2026-11-06', allotment: 5, redeemed: 477, returned: 2, players: 400, players_at_limit: 3 },
    open_findings: { total: 1, by_kind: { guarantee_underfunded: 1 } },
};

test('the funding card says required against posted per event, with promo, house and players apart', async () => {
    const { freeBuyFundingRows } = await import('../src/lib/dailyDigest/render.mjs');
    const rows = freeBuyFundingRows(fixture({ free_buy_funding: FUNDING }));
    const byLabel = Object.fromEntries(rows.map((r) => [r[0], r]));
    assert.deepEqual(byLabel['Events Funded Exactly'].slice(1), ['30 Of 31', '0 over, 1 under; 6 still open', true]);
    assert.deepEqual(byLabel['Required / Posted'].slice(1, 3), ['991 / 961 Chips', 'Promo 891, house 70; finalized events only']);
    assert.equal(byLabel['Afternoon Free Buy (NLH) (4:30 PM)'][1], 'Exact');
    assert.equal(byLabel['Afternoon Free Buy (NLH) (4:30 PM)'][2], 'Guarantee 500: players 117, needs 383; posted 383 (promo 383, house 0); 49 tickets');
    assert.equal(byLabel['Midnight Free Buy (NLH) (12:30 AM)'][2], '170 first entries need 170; posted 170 (promo 170, house 0); 18 tickets');
    assert.equal(byLabel['Prime Time Free Buy (NLH) (8:30 PM)'][1], 'Still Open');
    assert.deepEqual(byLabel['Sunday <b>Major</b> (7:00 PM)'].slice(1, 2), ['Under By 30']);
    assert.equal(byLabel['Sunday <b>Major</b> (7:00 PM)'][3], true);
    assert.deepEqual(byLabel['Free Buy Tickets Used'].slice(1, 3), ['477 By 400 Players', '2 returned; 3 used all 5 (gaming day 2026-11-06)']);
    assert.deepEqual(byLabel['Open Funding Watch Findings'].slice(1, 4), ['1', 'guarantee underfunded 1', true]);

    const html = buildHtml(fixture({ free_buy_funding: FUNDING }), { email: true });
    assert.match(html, /Free Buy And Guarantee Funding/);
    assert.ok(html.includes('Sunday &lt;b&gt;Major&lt;/b&gt;'), 'event names are escaped');
    assert.ok(!html.includes('Sunday <b>Major</b>'));
    assert.ok(!/—/.test(html), 'no em dashes');
    const text = buildText(fixture({ free_buy_funding: FUNDING }));
    assert.match(text, /FREE BUY AND GUARANTEE FUNDING\nEvents Funded Exactly: 30 Of 31 {2}\(0 over, 1 under; 6 still open\)/);
    for (const n of ['991', '961', '891', '477', '400', '383', '117']) assert.ok(allowedNumbers(fixture({ free_buy_funding: FUNDING })).has(n), n);
});

test('the funding card is absent without the report and says Report Unavailable when it failed', async () => {
    const { freeBuyFundingRows } = await import('../src/lib/dailyDigest/render.mjs');
    assert.deepEqual(freeBuyFundingRows(fixture()), []);
    assert.ok(!buildHtml(fixture()).includes('Free Buy And Guarantee Funding'));
    const failed = freeBuyFundingRows(fixture({ free_buy_funding: { day: '2026-11-06', error: 'permission denied' } }));
    assert.deepEqual(failed, [['Report Unavailable', 'Unavailable', 'permission denied', false]]);
});

test('an event funded over or under becomes one tracked Needs Your Attention item; an exact day adds none', async () => {
    const { loadDigestData, loadFreeBuyFunding } = await import('../src/lib/dailyDigest/assemble.mjs');
    // Healthy tour and VIP sources, so only funding changes the attention count.
    const healthyRegistry = table => {
        const empty = async () => ({ data: [], error: null, count: 0 });
        const q = { select: () => q, eq: () => q, in: () => q, gte: () => q, lt: () => q,
            order: () => q, limit: table.startsWith('vip_') ? () => q : empty, abortSignal: empty };
        return q;
    };
    const sbFor = (funding) => ({ from: healthyRegistry, rpc: async (name) => ({ data: name === 'fn_sp_daily_digest' ? fixture() : name === 'fn_sp_digest_free_buy_funding' ? funding : name === 'fn_sp_digest_daily_results' ? { reconciliation: { status: 'balanced' } } : PLAYER_TOTALS, error: null }) });
    const { digest } = await loadDigestData(sbFor(FUNDING), '2026-11-06', { withCosts: false, dispatch: false });
    const items = digest.attention.filter((a) => a.rule === 'free_buy_funding_off');
    assert.equal(items.length, 1);
    assert.equal(items[0].title, '1 event was not funded exactly (Sunday <b>Major</b> under by 30)');
    assert.equal(items[0].status, 'tracked');
    assert.equal(items[0].dispatch, false, 'the watch already raised the Production Alert');
    assert.equal(digest.attention_status.tracked, 2);
    assert.match(buildSubject(digest), /^\[4 Need Attention\]/);
    const exact = { ...FUNDING, under: 0, off: [] };
    const ok = await loadDigestData(sbFor(exact), '2026-11-06', { withCosts: false, dispatch: false });
    assert.ok(!ok.digest.attention.some((a) => a.rule === 'free_buy_funding_off'));
    assert.deepEqual(ok.digest.free_buy_funding, exact);
    const failing = { rpc: async () => ({ data: null, error: { message: 'function fn_sp_digest_free_buy_funding does not exist' } }) };
    assert.deepEqual(await loadFreeBuyFunding(failing, '2026-11-06'), { day: '2026-11-06', error: 'function fn_sp_digest_free_buy_funding does not exist' });
    const throwing = { rpc: async () => { throw new Error('socket closed'); } };
    assert.deepEqual(await loadFreeBuyFunding(throwing, '2026-11-06'), { day: '2026-11-06', error: 'socket closed' });
});

test('the engine line keeps the live build, since when and the 4 AM cutover verdict together', async () => {
    const { engineCutoverRow } = await import('../src/lib/dailyDigest/render.mjs');
    assert.equal(engineCutoverRow(fixture()), null);
    const sealed = { live_build: '8bd8eef3', live_since_ct: 'Nov 9 04:01', cutover_day: '2026-11-09', cutover: 'sealed' };
    assert.deepEqual(engineCutoverRow(fixture({ engine_cutover: sealed })),
        ['Live Engine Build', '8bd8eef3', 'since Nov 9 04:01 Central; 2026-11-09 4 AM cutover: Happened', false]);
    const missed = { live_build: '391f7bc0', live_since_ct: 'Nov 7 15:22', cutover_day: '2026-11-08', cutover: 'missed', owed_build: 'c4370778', reason: 'no preparation run' };
    const row = engineCutoverRow(fixture({ engine_cutover: missed }));
    assert.equal(row[1], '391f7bc0');
    assert.equal(row[2], 'since Nov 7 15:22 Central; 2026-11-08 4 AM cutover: Missed; owed c4370778; no preparation run');
    assert.equal(row[3], true);
    const html = buildHtml(fixture({ engine_cutover: missed }));
    assert.match(html, /Engine Build And 4 AM Cutover/);
    assert.match(html, /Live Engine Build<\/td><td[^>]*><span[^>]*>391f7bc0<\/span>/);
    assert.match(buildText(fixture({ engine_cutover: missed })), /Live Engine Build: 391f7bc0  \(since Nov 7 15:22 Central; 2026-11-08 4 AM cutover: Missed/);
    assert.equal(engineCutoverRow(fixture({ engine_cutover: { ...missed, resolved_at: '2026-11-09T10:02:00Z' } }))[3], false);
});

test('the engine line says what the 3 AM readiness check found for the same cutover', async () => {
    const { engineCutoverRow } = await import('../src/lib/dailyDigest/render.mjs');
    const base = { live_build: '8bd8eef3', live_since_ct: 'Nov 20 04:01', cutover_day: '2026-11-20', cutover: 'sealed' };
    assert.equal(engineCutoverRow(fixture({ engine_cutover: { ...base, readiness: { verdict: 'ready', checked_at_ct: '03:00', reasons: [] } } }))[2],
        'since Nov 20 04:01 Central; 2026-11-20 4 AM cutover: Happened; 03:00 readiness check: Ready');
    const atRisk = { ...base, cutover: 'missed', owed_build: '95c06728', readiness: { verdict: 'not_ready', checked_at_ct: '03:00',
        reasons: ['no Backup-certified build the 03:30 selection can take: freeze baseline 95c06728 has no backup-engine/certified status since the freeze began at 23:45 Central'] } };
    const row = engineCutoverRow(fixture({ engine_cutover: atRisk }));
    assert.match(row[2], /; owed 95c06728; 03:00 readiness check: At Risk \(no Backup-certified build the 03:30 selection can take: freeze baseline 95c06728 has no backup-engine\/certified status since the freeze began at 23:45 Central\)$/);
    const long = { ...atRisk, readiness: { ...atRisk.readiness, reasons: [atRisk.readiness.reasons[0] + '; newest Backup run 777 is in_progress for 95c06728'] } };
    const cut = engineCutoverRow(fixture({ engine_cutover: long }))[2].split('At Risk (')[1];
    assert.equal(cut.length, 161);
    assert.match(cut, /\.\.\.\)$/);
    assert.equal(engineCutoverRow(fixture({ engine_cutover: { ...base, readiness: null } }))[2], 'since Nov 20 04:01 Central; 2026-11-20 4 AM cutover: Happened');
});

// Cost watch (cost programme 2026-12-07): fn_sp_digest_cost_watch's shape as the
// database returns it under fn_sp_daily_digest's 'cost_watch' key. The figures
// are the ones read from production for Sunday 2026-12-06.
test('the cost watch card prints the database rows as sent, the worse ones in red', async () => {
    const { costWatchRows } = await import('../src/lib/dailyDigest/render.mjs');
    assert.deepEqual(costWatchRows(fixture()), []);
    assert.deepEqual(costWatchRows(fixture({ cost_watch: { day: '2026-12-06', recorded: false, rows: [] } })), []);
    const cost = {
        day: '2026-12-06', recorded: true, cost_recorded: true, unavailable: null,
        rows: [
            { label: 'Total Hands', value: '81,942', note: 'day before 75,732 (up 8%); same day last week 133,963 (down 39%)', worse: false },
            { label: 'Hands With A Person', value: '1,413', note: 'day before 1,679 (down 16%); same day last week 1,918 (down 26%)', worse: true },
            { label: 'Hands With No Person', value: '80,529', note: '98.3% of all hands; day before 74,053 (up 9%); same day last week 132,045 (down 39%)', worse: false },
            { label: 'Satellites Dealt With No Person', value: '26', note: 'should be 0; they dealt 10,917 hands; day before 28 (down 7%); same day last week not recorded', worse: false },
            { label: 'Cash Table Hours With No Person', value: '123.6', note: 'designed limit 86 table hours; day before 129.4 (down 4%); same day last week not recorded', worse: false },
            { label: 'Database Size', value: '2,030.1 GB', note: 'day before 2,035.7 GB (down 5.6 GB); same day last week 2,001.8 GB (up 28.3 GB)', worse: false },
            { label: 'Database Change Log Written', value: 'Not Recorded Yet', note: 'needs two nightly readings; the first figure appears on the second morning', worse: false },
            { label: 'Largest Change For The Worse', value: 'See Note', note: 'Hands With A Person fell 26% against the same day last week (1,413 against 1,918)', worse: true },
        ],
        regression: 'Hands With A Person fell 26% against the same day last week (1,413 against 1,918)',
    };
    const rows = costWatchRows(fixture({ cost_watch: cost }));
    assert.equal(rows.length, 8);
    assert.deepEqual(rows[0], ['Total Hands', '81,942', 'day before 75,732 (up 8%); same day last week 133,963 (down 39%)', false]);
    assert.deepEqual(rows[1].slice(0, 2).concat(rows[1][3]), ['Hands With A Person', '1,413', true]);
    assert.deepEqual(rows.at(-1), ['Largest Change For The Worse', 'See Note', 'Hands With A Person fell 26% against the same day last week (1,413 against 1,918)', true]);
    // A failed nightly cost read is said, never hidden; a row with no value says Unknown, never blank.
    const degraded = costWatchRows(fixture({ cost_watch: { ...cost, unavailable: 'relation "tournaments" does not exist', rows: [{ label: 'Total Hands', value: null }] } }));
    assert.deepEqual(degraded, [['Total Hands', 'Unknown', '', false],
        ['Cost Figures', 'Unavailable', 'The nightly cost read failed: relation "tournaments" does not exist', true]]);
    const html = buildHtml(fixture({ cost_watch: cost }));
    assert.match(html, />Cost Watch<\/td>/);
    // Each label sits in the same table row as its number, and nothing is wider than the card.
    assert.match(html, /Hands With No Person<\/td><td[^>]*><span[^>]*>80,529<\/span><div[^>]*>98\.3% of all hands;/);
    assert.match(html, /Satellites Dealt With No Person<\/td>/);
    assert.doesNotMatch(buildHtml(fixture()), />Cost Watch</);
    const text = buildText(fixture({ cost_watch: cost }));
    assert.match(text, /COST WATCH\nTotal Hands: 81,942  \(day before 75,732 \(up 8%\); same day last week 133,963 \(down 39%\)\)/);
    assert.match(text, /Largest Change For The Worse: See Note  \(Hands With A Person fell 26%/);
    assert.doesNotMatch(buildText(fixture()), /COST WATCH/);
    // The email never uses an em dash, and the card adds no sideways scroll (fixed table, wrapping notes).
    assert.doesNotMatch(costWatchRows(fixture({ cost_watch: cost })).flat().join(' '), /\u2014/);
});

// Player-felt latency (Dan 2026-11-19): fn_sp_digest_felt_latency's shape as
// production returns it under fn_sp_daily_digest's 'felt_latency' key.
test('the felt latency card shows each kind, the slowest table and missing hours', async () => {
    const { feltLatencyRows, FELT_LATENCY_RED_MS } = await import('../src/lib/dailyDigest/render.mjs');
    assert.deepEqual(feltLatencyRows(fixture()), []);
    const felt = {
        day: '2026-11-19', hours_recorded: 24,
        kinds: {
            cash: { pairs: 30650, p50_ms: 3500, p95_ms: 6250, worst_hour_ct: '21:00', worst_hour_p95_ms: 8000, excluded: { idle: 12, rebuy_window: 700 } },
            tournament: { pairs: 133000, p50_ms: 3750, p95_ms: 17500, worst_hour_ct: '19:00', worst_hour_p95_ms: 22000, excluded: { break: 40, idle: 2000, hand_for_hand: 9 } },
            lightning: { pairs: 22000, p50_ms: 2500, p95_ms: 20250, excluded: {} },
        },
        slowest_table: { table_id: 't1', name: 'Deep Stack 2/5', kind: 'cash', p95_ms: 12000, pairs: 310 },
    };
    const rows = feltLatencyRows(fixture({ felt_latency: felt }));
    assert.deepEqual(rows[0], ['Cash Games', 'p50 3.5 s, p95 6.3 s',
        '30,650 hand-to-hand waits; worst hour 21:00 Central, p95 8.0 s; left out as intended waits: idle 12, rebuy window 700', false]);
    assert.equal(rows[1][0], 'Tournaments');
    assert.match(rows[1][2], /hand for hand 9/);
    assert.equal(rows[1][3], false);
    assert.deepEqual(rows[2], ['Lightning', 'p50 2.5 s, p95 20.3 s', '22,000 hand-to-hand waits; left out as intended waits: none', true]);
    assert.ok(20250 >= FELT_LATENCY_RED_MS);
    assert.deepEqual(rows[3], ['Slowest Table', 'Deep Stack 2/5', 'cash, p95 12.0 s over 310 waits', false]);
    assert.equal(rows.length, 4);
    const partial = feltLatencyRows(fixture({ felt_latency: { ...felt, hours_recorded: 20 } }));
    assert.deepEqual(partial.at(-1).slice(0, 2), ['Hours Recorded', '20 of 24']);
    assert.equal(partial.at(-1)[3], true);
    assert.deepEqual(feltLatencyRows(fixture({ felt_latency: { day: '2026-11-19', hours_recorded: 0, kinds: {} } })),
        [['Hours Recorded', '0 of 24', 'No player-felt latency was recorded for this day', true]]);
    const html = buildHtml(fixture({ felt_latency: felt }));
    assert.match(html, /Player-Felt Latency \(Last Action To Next Deal\)/);
    assert.match(html, /Cash Games<\/td>/);
    assert.match(buildText(fixture({ felt_latency: felt })), /PLAYER-FELT LATENCY \(LAST ACTION TO NEXT DEAL\)\nCash Games: p50 3\.5 s, p95 6\.3 s/);
});

// BBJ rake and the horse fleet in chips (Dan 2026-11-11). Production's own
// figures for the Central day 2026-11-10: the email said Rake 73,324.82 and
// Horse Net Result -146,546.8 BB "house exposure". The horses paid 63,550.35 of
// the 64,398 cash rake and 18,038.16 of the 18,130.80 BBJ, and won 2,328.19
// from the other players: a -79,260.32 chip result that is the house's own drop.
const HOUSE_FIGURES = {
    day: '2026-11-10', week_from: '2026-11-04', month_from: '2026-11-01',
    bbj_rake: { day: 18130.8, week: 134083.27, week_days: 7, month: 205032.47, month_days: 10 },
    horse_cash: {
        day: { net: -79260.32, rake: 63550.35, bbj: 18038.16, vs_others: 2328.19, net_bb_utc: -146546.8, days: 1 },
        month: { net: -1121457.02, rake: 928228, bbj: 204560.2, vs_others: 11331.18, net_bb_utc: -1551807.3, days: 10 },
    },
};

test('the updates carry BBJ rake for the day, the seven days and the month, and the horse row is chips, not house exposure', async () => {
    const { dailyUpdateRows, weeklyUpdateRows, monthlyUpdateRows } = await import('../src/lib/dailyDigest/render.mjs');
    const d = fixture({ house_figures: HOUSE_FIGURES, mtd: { ...fixture().mtd, day_of_month: 10 } });
    const h = HOUSE_FIGURES.horse_cash.day;
    assert.ok(Math.abs(h.net - (-(h.rake + h.bbj) + h.vs_others)) < 0.005, 'the horse result is the drop it paid plus its play');
    const daily = dailyUpdateRows(d);
    const row = (rows, label) => rows.find((r) => r[0] === label);
    assert.deepEqual(row(daily, 'BBJ Rake').slice(0, 2), ['BBJ Rake', '18,130.8']);
    assert.ok(daily.findIndex((r) => r[0] === 'BBJ Rake') === daily.findIndex((r) => r[0] === 'Rake (Cash + Tournament)') + 1);
    assert.deepEqual(row(daily, 'Horse Cash Result (Chips)'), ['Horse Cash Result (Chips)', '-79,260.32',
        'Paid the house 63,550.35 rake and 18,038.16 BBJ, won 2,328.19 against the other players; engine tally for the UTC day -146,546.8 BB']);
    assert.equal(row(weeklyUpdateRows(d), 'BBJ Rake')[1], '134,083.27');
    const monthly = monthlyUpdateRows(d);
    assert.equal(row(monthly, 'BBJ Rake')[1], '205,032.47');
    assert.equal(row(monthly, 'Horse Cash Result (Chips)')[1], '-1,121,457.02');
    const html = buildHtml(d, { email: true });
    const text = buildText(d);
    for (const out of [html, text]) {
        assert.ok(!/House exposure/i.test(out), 'the horse fleet is not called house exposure');
        assert.ok(!out.includes('—'), 'no em dashes');
        assert.ok(!/\$\s?18,130/.test(out), 'chips carry no dollar sign');
    }
    assert.match(text, /BBJ Rake: 18,130\.8/);
    assert.match(text, /Horse Cash Result \(Chips\): -79,260\.32/);
    const short = monthlyUpdateRows(fixture({ house_figures: { ...HOUSE_FIGURES, bbj_rake: { ...HOUSE_FIGURES.bbj_rake, month_days: 9 } }, mtd: { ...fixture().mtd, day_of_month: 10 } }));
    assert.match(row(short, 'BBJ Rake')[2], /9 of 10 days recorded/);
});

test('without the house figures report the rows say so instead of showing 0 or calling big blinds a loss', async () => {
    const { dailyUpdateRows, weeklyUpdateRows, monthlyUpdateRows } = await import('../src/lib/dailyDigest/render.mjs');
    const base = fixture();
    const d = fixture({ house_figures: { day: '2026-11-10', error: 'statement timeout' },
        metrics: { ...base.metrics, money: { ...base.metrics.money, bbj_contributions: 18130.8 }, play: { ...base.metrics.play, horse_net_bb: -146546.8 } } });
    const row = (rows, label) => rows.find((r) => r[0] === label);
    assert.equal(row(dailyUpdateRows(d), 'BBJ Rake')[1], '18,130.8', 'the day falls back to the snapshot');
    assert.equal(row(weeklyUpdateRows(d), 'BBJ Rake')[1], 'Unavailable');
    assert.equal(row(monthlyUpdateRows(d), 'BBJ Rake')[1], 'Unavailable');
    const horse = row(dailyUpdateRows(d), 'Horse Net Result (BB, UTC Day)');
    assert.equal(horse[1], '-146,546.8');
    assert.match(horse[2], /not a chip loss/);
    assert.ok(row(monthlyUpdateRows(d), 'Horse Net Result (BB, UTC Days)'));
    const { loadHouseFigures } = await import('../src/lib/dailyDigest/assemble.mjs');
    assert.deepEqual(await loadHouseFigures({ rpc: async () => ({ data: null, error: { message: 'missing' } }) }, '2026-11-10'), { day: '2026-11-10', error: 'missing' });
    assert.deepEqual(await loadHouseFigures({ rpc: async () => { throw new Error('socket closed'); } }, '2026-11-10'), { day: '2026-11-10', error: 'socket closed' });
    const ok = await loadHouseFigures({ rpc: async (name, args) => ({ data: name === 'fn_sp_digest_house_figures' && args.p_day === '2026-11-10' ? HOUSE_FIGURES : null, error: null }) }, '2026-11-10');
    assert.deepEqual(ok, HOUSE_FIGURES);
});

test('Daily, Weekly and Monthly Update titles name the Chicago day, the rolling seven days and the month to date with dates', async () => {
    const { updatePeriodTitles } = await import('../src/lib/dailyDigest/render.mjs');
    const t = updatePeriodTitles({ day: '2026-11-10' });
    assert.equal(t.day, 'Daily Update: Tue, Nov 10 (Chicago Day)');
    assert.equal(t.week, 'Weekly Update: Nov 4 To Nov 10 (Rolling 7 Days)');
    assert.equal(t.month, 'Monthly Update: Nov 1 To Nov 10 (Month To Date)');
    // the week crosses a month boundary and the first of the month is its own month to date
    const m = updatePeriodTitles({ day: '2026-12-01' });
    assert.equal(m.week, 'Weekly Update: Nov 25 To Dec 1 (Rolling 7 Days)');
    assert.equal(m.month, 'Monthly Update: Dec 1 To Dec 1 (Month To Date)');
    // the DST change (Nov 1) never moves a calendar date
    assert.equal(updatePeriodTitles({ day: '2026-11-07' }).week, 'Weekly Update: Nov 1 To Nov 7 (Rolling 7 Days)');
    for (const v of Object.values(t)) assert.ok(!/[–—]/.test(v), 'no em or en dashes');

    const d = fixture({ day: '2026-11-10', day_label: 'Tuesday, Nov 10' });
    const html = buildHtml(d);
    const text = buildText(d);
    for (const title of Object.values(t)) {
        assert.ok(html.includes(title), `html has ${title}`);
        assert.ok(text.includes(title.toUpperCase()), `text has ${title}`);
    }
    assert.ok(html.indexOf(t.day) < html.indexOf(t.week) && html.indexOf(t.week) < html.indexOf(t.month));
    // no date means no invented range
    assert.deepEqual(updatePeriodTitles({}), { day: 'Daily Update', week: 'Weekly Update', month: 'Monthly Update' });
});

test('daily results show four cohorts/game rows, Kingfish counted within humans and the exact reconciliation bridge', async () => {
    const { dailyResultsRows } = await import('../src/lib/dailyDigest/render.mjs');
    const report = {
        results: { cash: { horses: { net: -10, wins: 0, losses: 10, players: 1 }, humans: { net: 6, wins: 6, losses: 0, players: 1 } },
            tournament: { horses: { net: 15, wins: 15, losses: 0, players: 1 }, humans: { net: -20, wins: 0, losses: 20, players: 1 } } },
        kingfish: { included: true, cash_net: 6, tournament_net: -20 },
        reconciliation: { status: 'balanced', cash_rake: 3, tournament_rake: 2, bbj: 1, cash_residual: 0, raw_residual: -3,
            prize_liability_change: 8, other_prize_movements: -5, accounted_residual: 0, incomplete_cash_hands: 0 },
        chip_supply: { status: 'balanced', hours: 24, expected_hours: 24, absolute_unexplained: 0, net_unexplained: 0 },
        tournament_settlements: { checked: 1, unbalanced: 0, absolute_drift: 0 },
    };
    const d = fixture({ daily_results: report });
    const rows = dailyResultsRows(d);
    for (const label of ['Horse Cash Result (Chips)', 'Horse Tournament Result (Chips)', 'Human Cash Result (Chips)', 'Human Tournament Result (Chips)']) {
        assert.equal(rows.filter(r => r[0] === label).length, 1);
        assert.ok(buildHtml(d).includes(label)); assert.ok(buildText(d).includes(label));
    }
    assert.equal(rows.find(r => r[0] === 'Daily Chip Reconciliation')[1], 'BALANCED: 0');
    assert.match(rows.find(r => r[0].startsWith('Kingfish'))[1], /-14/);
    assert.match(rows.find(r => r[0] === 'Rake + BBJ + Wins - Losses')[1], /-3/);
    const daily = buildText(d).split('WEEKLY UPDATE')[0];
    assert.ok(!daily.includes('engine tally'), 'independent recorded Horse cash result replaces inferred remainder');
    for (const bad of [null, { error: 'timeout' }, {}]) assert.ok(dailyResultsRows({ daily_results: bad }).some(r => r[1] === 'UNVERIFIED'));
    for (const changed of [{ status: 'discrepancy', accounted_residual: 0.01 }, { status: 'balanced', accounted_residual: null }]) {
        assert.notEqual(dailyResultsRows({ daily_results: { ...report, reconciliation: { ...report.reconciliation, ...changed } } }).find(r => r[0] === 'Daily Chip Reconciliation')[1], 'BALANCED: 0');
    }
});

test('daily result failures raise attention, successful read stays serial and no mail is sent', async () => {
    const { loadDigestData, loadDailyResults } = await import('../src/lib/dailyDigest/assemble.mjs');
    const failed = await loadDailyResults({ rpc: async () => { throw Error('unavailable'); } }, '2026-11-11');
    assert.equal(failed.error, 'unavailable');
    const { digest } = await loadDigestData({ rpc: async name => name === 'fn_sp_daily_digest' ? { data: fixture() }
        : name === 'fn_sp_digest_daily_results' ? { data: null, error: { message: 'permission denied' } } : { data: {} } }, '2026-11-11', { withCosts: false, dispatch: false });
    assert.equal(digest.attention.filter(x => x.rule === 'daily_chip_reconciliation').length, 1);
    assert.equal(digest.attention.find(x => x.rule === 'daily_chip_reconciliation').dispatch, false);
    assert.match(buildHtml(digest), /UNVERIFIED/);
});

test('reconciliation attention distinguishes missing inventory evidence from measured discrepancies', async () => {
    const { loadDigestData } = await import('../src/lib/dailyDigest/assemble.mjs');
    const cases = [
        [{ reconciliation: { status: 'unverified', accounted_residual: 0 }, chip_supply: { hours: 22, expected_hours: 24, absolute_unexplained: 0 } }, 'Daily chip reconciliation could not be verified'],
        [{ reconciliation: { status: 'discrepancy', accounted_residual: 1 } }, 'Daily chip reconciliation has discrepancies; see Daily Update'],
        [{ reconciliation: { status: 'unknown' } }, 'Daily chip reconciliation could not be verified'],
        [{ error: 'timeout' }, 'Daily chip reconciliation could not be verified'],
        [{ reconciliation: { status: 'balanced' } }, null],
    ];
    for (const [report, title] of cases) {
        const { digest } = await loadDigestData({ rpc: async name => name === 'fn_sp_daily_digest' ? { data: fixture() }
            : name === 'fn_sp_digest_daily_results' ? { data: report } : { data: {} } }, '2026-11-16', { withCosts: false, dispatch: false });
        const attention = digest.attention.filter(x => x.rule === 'daily_chip_reconciliation');
        assert.equal(attention.length, title ? 1 : 0);
        if (title) {
            assert.equal(attention[0].title, title);
            assert.equal(attention[0].severity, 'critical');
            assert.equal(attention[0].dispatch, false);
            assert.ok(buildText(digest).includes(title));
            assert.ok(buildHtml(digest).includes(title));
        }
    }
});

test('Real Player Signups is the first line under Needs Your Attention (Dan 2026-11-13)', async () => {
    const { dailyUpdateRows } = await import('../src/lib/dailyDigest/render.mjs');
    const d = fixture();
    assert.equal(dailyUpdateRows(d)[0][0], 'Real Player Signups');
    const text = buildText(d);
    const daily = text.slice(text.indexOf('DAILY UPDATE'));
    assert.match(daily.split('\n')[1], /^Real Player Signups: /);
    const html = buildHtml(d, { email: true });
    const after = html.slice(html.indexOf('Daily Update:'));
    assert.ok(after.indexOf('Real Player Signups') < after.indexOf('Revenue'), 'signups lead the daily card');
});

test('the funding bridge row says in plain words what moved (Dan 2026-11-13)', async () => {
    const { dailyResultsRows } = await import('../src/lib/dailyDigest/render.mjs');
    const rows = dailyResultsRows({ daily_results: { results: {}, reconciliation: { other_prize_movements: 861.94, status: 'balanced' }, kingfish: {} } });
    const row = rows.find((r) => r[0] === 'Other Tournament Funding Movements');
    assert.equal(row[1], '+861.94');
    assert.match(row[2], /spin reserves, satellite seat tickets, promo funding/);
    assert.ok(!/prize-liability/.test(row[2]), 'no accounting jargon in the explanation');
});

// Shape returned by fn_sp_digest_promo_chips for 2026-11-12 (Chicago day).
const PROMO_CHIPS = {
    day: '2026-11-12', total: 155.75, sends: 4, recipients: 4,
    agent_total: 125, agent_sends: 3, agent_recipients: 3,
    agents: [
        { agent: 'twin2983', total: 75, sends: 2, players: 2, recipients: [
            { player: 'MeepMeep', horse: false, amount: 50, sends: 1, club: 'KINGS CLUB', source: 'Agent Promo Wallet' },
            { player: 'nickw', horse: false, amount: 25, sends: 1, club: 'KINGS CLUB', source: 'Agent Promo Wallet' }] },
        { agent: 'ChiToWnBaLLn', total: 50, sends: 1, players: 1, recipients: [
            { player: 'BarryWhite', horse: false, amount: 50, sends: 1, club: 'KINGS CLUB', source: 'Agent Promo Wallet' }] },
    ],
    automated_total: 30.75, automated_sends: 3, automated_recipients: 2,
    systems: [
        { system: 'Welcome Back Chips', total: 25, sends: 1, players: 1, horses: 0, recipients: [{ player: 'Farmboy13', horse: false, amount: 25, sends: 1 }] },
        { system: 'Diamond Spins Wheel Prizes', total: 5.75, sends: 2, players: 1, horses: 1, recipients: [{ player: 'tango', horse: true, amount: 5.75, sends: 2 }] },
    ],
};

test('the Daily Update totals promo chips, agent to player and every automated system (Dan 2026-11-14)', async () => {
    const { dailyUpdateRows, promoChipsRows } = await import('../src/lib/dailyDigest/render.mjs');
    const d = fixture({ promo_chips: PROMO_CHIPS });
    const rows = promoChipsRows(d);
    const row = (label) => rows.find((r) => r[0] === label);
    assert.deepEqual(row('Promo Chips Sent'), ['Promo Chips Sent', '155.75', '4 sends to 4 players; agents 125, automated systems 30.75']);
    assert.deepEqual(row('Agent Promo: twin2983'), ['Agent Promo: twin2983', '75', 'To MeepMeep 50; nickw 25']);
    assert.deepEqual(row('Agent Promo: ChiToWnBaLLn'), ['Agent Promo: ChiToWnBaLLn', '50', 'To BarryWhite 50']);
    assert.deepEqual(row('Automated Promo: Welcome Back Chips'), ['Automated Promo: Welcome Back Chips', '25', '1 player: Farmboy13 25']);
    assert.equal(row('Automated Promo: Diamond Spins Wheel Prizes')[2], '1 player (1 horse): tango 5.75 (horse, 2 sends)');
    // In the first section, between Rakeback Paid and Hands Dealt.
    const daily = dailyUpdateRows(d).map((r) => r[0]);
    assert.ok(daily.indexOf('Promo Chips Sent') === daily.indexOf('Rakeback Paid') + 1);
    assert.ok(daily.indexOf('Automated Promo: Diamond Spins Wheel Prizes') < daily.indexOf('Hands Dealt'));
    assert.equal(daily[0], 'Real Player Signups', 'signups still lead the card');
    const text = buildText(d);
    const section = text.slice(text.indexOf('DAILY UPDATE'), text.indexOf('WEEKLY UPDATE'));
    assert.match(section, /Agent Promo: twin2983: 75 {2}\(To MeepMeep 50; nickw 25\)/);
    assert.match(section, /Automated Promo: Welcome Back Chips: 25/);
    const html = buildHtml(d, { email: true });
    const card = html.slice(html.indexOf('Daily Update:'), html.indexOf('Weekly Update:'));
    assert.ok(card.includes('Agent Promo: twin2983') && card.includes('To MeepMeep 50; nickw 25'));
    assert.ok(!/\$\s?155/.test(text + html), 'chips carry no dollar sign');
});

test('a day without agent or automated promo sends says so, and a failed report says it could not be read', async () => {
    const { promoChipsRows } = await import('../src/lib/dailyDigest/render.mjs');
    const none = promoChipsRows({ promo_chips: { total: 0, sends: 0, recipients: 0, agent_total: 0, automated_total: 0, agents: [], systems: [] } });
    assert.deepEqual(none.map((r) => [r[0], r[1]]), [['Promo Chips Sent', '0'], ['Agent Promo Sends', 'None'], ['Automated Promo Sends', 'None']]);
    const failed = promoChipsRows({ promo_chips: { day: '2026-11-12', error: 'statement timeout' } });
    assert.deepEqual(failed.map((r) => r[1]), ['Unavailable']);
    assert.deepEqual(promoChipsRows({}), [], 'an older digest without the report renders as before');
});

test('the email names the first 30 recipients of a large automated send; the online digest names all', async () => {
    const { promoChipsRows, PROMO_EMAIL_NAMES } = await import('../src/lib/dailyDigest/render.mjs');
    const recipients = Array.from({ length: 1000 }, (_, i) => ({ player: `horse${i}`, horse: true, amount: 90, sends: 1 }));
    const d = { promo_chips: { total: 90000, sends: 1000, recipients: 1000, agent_total: 0, automated_total: 90000, agents: [],
        systems: [{ system: 'Midway Weekly Promo Distribution', total: 90000, sends: 1000, players: 1000, horses: 1000, recipients }] } };
    const email = promoChipsRows(d, { email: true }).find((r) => r[0] === 'Automated Promo: Midway Weekly Promo Distribution');
    assert.equal(PROMO_EMAIL_NAMES, 30);
    assert.equal((email[2].match(/horse\d+ 90/g) || []).length, 30);
    assert.match(email[2], /^1,000 players \(1,000 horses\): .*; and 970 more in the online digest$/);
    const online = promoChipsRows(d).find((r) => r[0] === 'Automated Promo: Midway Weekly Promo Distribution');
    assert.equal((online[2].match(/horse\d+ 90/g) || []).length, 1000);
});

test('the Promo Rule Check passes on a clean day and names every violation otherwise (Dan 2026-11-14)', async () => {
    const { promoChipsRows, promoRuleCheckRow } = await import('../src/lib/dailyDigest/render.mjs');
    const clean = promoChipsRows({ promo_chips: { ...PROMO_CHIPS, violation_count: 0, violations: [] } });
    assert.deepEqual(clean.at(-1).slice(0, 2), ['Promo Rule Check', 'Passed']);
    const bad = promoRuleCheckRow({ violation_count: 2, violations: [
        { rule: 'welcome_back_after_chips', player: 'MeepMeep', amount: 25, club: 'KINGS CLUB' },
        { rule: 'duplicate_automated_promo', player: 'tango', amount: 50, club: 'KINGS CLUB' }] });
    assert.deepEqual(bad, ['Promo Rule Check', '2 Violations',
        'MeepMeep 25 (Welcome Back Chips after other chips, KINGS CLUB); tango 50 (automated promo paid twice, KINGS CLUB)']);
    assert.equal(promoRuleCheckRow(PROMO_CHIPS), null, 'a report without the check adds no row');
});

test('a promo rule violation leads the email as a Needs Your Attention item', async () => {
    const { loadDigestData } = await import('../src/lib/dailyDigest/assemble.mjs');
    const violations = [{ rule: 'welcome_back_after_chips', player: 'MeepMeep', amount: 25, club: 'KINGS CLUB' }];
    const sb = { rpc: async (name) => ({ error: null, data: name === 'fn_sp_daily_digest' ? fixture()
        : name === 'fn_sp_digest_promo_chips' ? { ...PROMO_CHIPS, violation_count: 1, violations }
        : name === 'fn_sp_digest_daily_results' ? { reconciliation: { status: 'balanced' } } : PLAYER_TOTALS }) };
    const { digest } = await loadDigestData(sb, '2026-11-13', { withCosts: false, dispatch: false });
    const item = digest.attention.find((a) => a.rule === 'promo_rule_violation');
    assert.ok(item, 'attention item raised');
    assert.equal(item.title, '1 promo payment broke a promo rule: MeepMeep (Welcome Back Chips after other chips)');
    assert.equal(item.severity, 'critical');
    assert.match(buildText(digest), /NEEDS YOUR ATTENTION[\s\S]*1 promo payment broke a promo rule/);
});

test('daily digest skips before 7 AM Central and catches up any later same-day hour after an outage (incident 02393f0f)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const { shouldSkipDailyDigest, DAILY_DIGEST_START_HOUR_CT } = await import('../src/lib/dailyDigest/schedule.mjs');

    assert.equal(DAILY_DIGEST_START_HOUR_CT, 7);
    for (let h = 0; h < 7; h++) {
        assert.match(shouldSkipDailyDigest({ hour: h }), /before 7 AM Central/, `hour ${h} must skip`);
        assert.equal(shouldSkipDailyDigest({ hour: h, manualDay: '2026-12-01' }), null, `manual day overrides hour ${h}`);
    }
    for (let h = 7; h <= 23; h++) {
        assert.equal(shouldSkipDailyDigest({ hour: h }), null, `hour ${h} must stay eligible for 7 AM send or same-day catch-up`);
    }

    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
    const routeSrc = fs.readFileSync(path.join(root, 'pages/api/cron/daily-digest.js'), 'utf8');
    assert.match(routeSrc, /shouldSkipDailyDigest/, 'route must delegate schedule gating to shouldSkipDailyDigest');
    assert.doesNotMatch(routeSrc, /now\.hour\s*!==\s*7/, 'route must never revert to the 7-AM-only gate that stranded Dec 2 digest');

    const vercelCfg = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
    const cron = (vercelCfg.crons || []).find((c) => c.path === '/api/cron/daily-digest');
    assert.ok(cron, '/api/cron/daily-digest must be scheduled in vercel.json');
    const hourField = cron.schedule.trim().split(/\s+/)[1];
    const coveredUtcHours = new Set();
    for (const part of hourField.split(',')) {
        if (part === '*') {
            for (let h = 0; h < 24; h++) coveredUtcHours.add(h);
        } else if (part.includes('-')) {
            const [lo, hi] = part.split('-').map(Number);
            for (let h = lo; h <= hi; h++) coveredUtcHours.add(h);
        } else {
            coveredUtcHours.add(Number(part));
        }
    }
    // 12..23 UTC + 0..5 UTC covers 07:00..23:59 Central in both CST (UTC-6) and CDT (UTC-5).
    for (const utcHour of [12, 13, 14, 17, 20, 23, 0, 3, 5]) {
        assert.ok(coveredUtcHours.has(utcHour), `vercel.json daily-digest schedule "${cron.schedule}" must cover UTC hour ${utcHour}`);
    }
});

test('attentionHtml and buildText separate still-open items ahead of resolved/verified items', () => {
    const digest = fixture({
        attention: [
            { rule: 'deploy_failed', severity: 'warning', status: 'fixed', title: '1 engine deploy attempt did not ship', resolution: 'Retried cleanly' },
            { rule: 'tour_sources_stale', severity: 'warning', status: 'not_picked_up', title: '1 tour schedule source stale' },
        ],
        attention_status: { fixed: 1, in_progress: 0, not_picked_up: 1, tracked: 0 },
    });
    const html = buildHtml(digest);
    assert.ok(html.includes('Needs Your Attention (2)'));
    assert.ok(html.includes('Still Open (1)'));
    assert.ok(html.includes('Resolved / Verified (1)'));
    assert.ok(html.indexOf('Still Open (1)') < html.indexOf('Resolved / Verified (1)'));
    assert.ok(html.indexOf('1 tour schedule source stale') < html.indexOf('1 engine deploy attempt did not ship'));

    const text = buildText(digest);
    assert.ok(text.includes('NEEDS YOUR ATTENTION (2)'));
    assert.ok(text.includes('Still Open (1):'));
    assert.ok(text.includes('Resolved / Verified (1):'));
    assert.ok(text.indexOf('Still Open (1):') < text.indexOf('Resolved / Verified (1):'));
});

test('all-fixed attention card renders green resolved styling without screaming red', () => {
    const digest = fixture({
        attention: [
            { rule: 'drift_past_deadline', severity: 'warning', status: 'fixed', title: '3 drift incidents resolved', resolution: '3 of 3 verified resolved' },
        ],
        attention_status: { fixed: 1, in_progress: 0, not_picked_up: 0, tracked: 0 },
    });
    const html = buildHtml(digest);
    assert.ok(html.includes('Needs Your Attention (1)'));
    assert.ok(html.includes('Resolved / Verified (1)'));
    assert.ok(html.includes('background:#0d1a12'));
    assert.ok(!html.includes('Still Open'));
});

// Rakeback, Invoices And Engine Health (Dan 2026-12-02): the weekly union run,
// open and paid invoices by who owes whom, and the engine summary sit directly
// under the Monthly Update and raise Needs Your Attention items.
function rakebackInvoicesFixture(over = {}) {
    const union = {
        union: 'Midway Union', rounds_done: 3, complete: true, started_ct: '4:18 AM', finished_ct: '4:26 AM',
        start_minutes_late: 18, clubs_paid: 426919.61, agents_paid: 4166.2, players_paid: 320723.82, players: 1016,
        shortfalls: 0, books_status: 'complete', books_attempts: 2, books_closed_ct: 'Tue Dec 1 7:26 PM', ...(over.union || {}),
    };
    return {
        day: '2026-11-29', generated_at: over.generated_at || '2026-11-30T13:00:00Z',
        rakeback: { due_at: '2026-11-30T10:00:00Z', due_ct: 'Mon Nov 30 4:00 AM', week_label: 'Nov 23 to Nov 29',
            next_due_ct: 'Mon Dec 7 4:00 AM', run_due_yet: true, run_in_window: true, unions: [union], ...(over.rakeback || {}) },
        invoices: {
            as_of_ct: 'Nov 30 7:00 AM', open_count: 4, open_remaining: 880597.13, overdue_count: 2, overdue_remaining: 830695.38, oldest_overdue_ct: 'Oct 15',
            groups: [
                { kind: 'union', payer: 'The Felt Society', payee: 'Midway Union', open: 2, remaining: 870597.13, overdue: 1, overdue_remaining: 820895.38, oldest_due_ct: 'Oct 15', next_due_ct: 'Fri Dec 4 7:25 PM' },
                { kind: 'credit', payer: 'Rooster', payee: 'KINGS CLUB', open: 1, remaining: 1374.5, overdue: 0, overdue_remaining: 0, oldest_due_ct: 'Dec 2', next_due_ct: 'Wed Dec 2 7:00 PM' },
                { kind: 'credit', payer: 'Titanup', payee: 'KINGS CLUB', open: 1, remaining: 8625.5, overdue: 1, overdue_remaining: 8625.5, oldest_due_ct: 'Nov 25', next_due_ct: null },
            ],
            paid_day: { count: 1, amount: 50, items: [{ number: 'CA-1', payer: 'twin2983', payee: 'KINGS CLUB', amount: 50, by: 'KingFish', at_ct: '9:00 PM' }] },
            paid_week: { count: 3, amount: 1250.25 },
            ...(over.invoices || {}),
        },
    };
}

test('rakeback and invoice report is read once, after the other reports, and failures never stop the digest', async () => {
    const { loadRakebackInvoices } = await import('../src/lib/dailyDigest/assemble.mjs');
    const calls = [];
    const ok = await loadRakebackInvoices({ rpc: async (n, a) => { calls.push([n, a]); return { data: rakebackInvoicesFixture(), error: null }; } }, '2026-11-29');
    assert.deepEqual(calls, [['fn_sp_digest_rakeback_invoices', { p_day: '2026-11-29' }]]);
    assert.equal(ok.invoices.open_count, 4);
    const bad = await loadRakebackInvoices({ rpc: async () => ({ data: null, error: { message: 'permission denied' } }) }, '2026-11-29');
    assert.deepEqual(bad, { day: '2026-11-29', error: 'permission denied' });
    const thrown = await loadRakebackInvoices({ rpc: async () => { throw new Error('socket hang up'); } }, '2026-11-29');
    assert.equal(thrown.error, 'socket hang up');
});

test('the rakeback, invoices and engine health card renders exact figures right under the Monthly Update', async () => {
    const { addRakebackInvoiceAttention } = await import('../src/lib/dailyDigest/assemble.mjs');
    const { opsHealthRows, fmtChips } = await import('../src/lib/dailyDigest/render.mjs');
    const d = fixture({ engine_cutover: { live_build: '77917109', cutover: 'sealed', live_since_ct: 'Nov 30 4:01 AM' } });
    addRakebackInvoiceAttention(d, rakebackInvoicesFixture());
    const rows = opsHealthRows(d);
    const byLabel = Object.fromEntries(rows.map((r) => [r[0], r]));
    const rb = byLabel['Rakeback: Midway Union (Nov 23 to Nov 29)'];
    assert.equal(rb[1], 'Paid');
    assert.match(rb[2], /first payout 4:18 AM \(18 min after the 4:00 AM due time\), last round paid 4:26 AM/);
    assert.match(rb[2], /clubs 426,919\.61; agents 4,166\.20; players 320,723\.82 to 1,016 players/);
    assert.match(rb[2], /union books closed Tue Dec 1 7:26 PM; next run Mon Dec 7 4:00 AM/);
    assert.equal(rb[3], false);
    assert.deepEqual(byLabel['Open Invoices'].slice(1), ['4 For 880,597.13', '2 overdue for 830,695.38, oldest due Oct 15; as of Nov 30 7:00 AM Central', true]);
    assert.equal(byLabel['- The Felt Society Owes Midway Union'][1], '870,597.13');
    const credit = byLabel['- Agent Credit Bills Owed To KINGS CLUB'];
    assert.equal(credit[1], '10,000', 'credit bills to one club are summed into one row');
    assert.match(credit[2], /2 open Agent Credit Bills from 2 agents; 1 overdue for 8,625\.50 since Nov 25/);
    assert.match(credit[2], /largest Titanup 8,625\.50, Rooster 1,374\.50/);
    assert.equal(byLabel['Invoice Payments Recorded'][1], '1 For 50');
    assert.match(byLabel['Invoice Payments Recorded'][2], /twin2983 to KINGS CLUB 50 at 9:00 PM by KingFish; last 7 days 3 for 1,250\.25/);
    assert.ok(byLabel['Engine Health'], 'engine summary row is present');
    assert.equal(fmtChips(4166.2), '4,166.20');
    assert.equal(fmtChips(50), '50');
    const html = buildHtml(d, { email: true });
    const month = html.indexOf('Monthly Update'), card = html.indexOf('Rakeback, Invoices And Engine Health');
    assert.ok(month > 0 && card > month, 'card follows the Monthly Update');
    assert.ok(card < html.indexOf('Platform Health'), 'card precedes the long section cards');
    assert.match(html, /The Felt Society Owes Midway Union/);
    const text = buildText(d);
    assert.match(text, /RAKEBACK, INVOICES AND ENGINE HEALTH\nRakeback: Midway Union \(Nov 23 to Nov 29\): Paid/);
    assert.match(text, /Open Invoices: 4 For 880,597\.13/);
    assert.ok(Buffer.byteLength(html) < 102000, `email bytes: ${Buffer.byteLength(html)}`);
});

test('engine health counts restarts, crashes, probe failures, missed breaks and an unresolved missed cutover', async () => {
    const { engineHealthRow } = await import('../src/lib/dailyDigest/render.mjs');
    const clear = engineHealthRow({ metrics: { health: { engine_restarts_outside_break: 0, crashes: 0, probe_failures: {}, breaks: { total: 8, passed: 8 }, deploys: { shipped: 5, attempted: 5 }, tournaments_stuck_running: 0 } },
        engine_cutover: { live_build: 'abc', cutover: 'missed', resolved_at: '2026-12-02T16:04:13Z' } });
    assert.equal(clear[1], 'All Clear');
    assert.equal(clear[3], false);
    assert.match(clear[2], /live build abc, 4 AM cutover Missed \(since installed\)/);
    const bad = engineHealthRow({ metrics: { health: { engine_restarts_outside_break: 2, crashes: 1, probe_failures: { 'table-socket-probe': 3 }, breaks: { total: 8, passed: 7 }, deploys: { shipped: 4, attempted: 5 }, tournaments_stuck_running: 0 } },
        engine_cutover: { live_build: 'abc', cutover: 'missed' } });
    assert.equal(bad[1], '5 Issues');
    assert.equal(bad[3], true);
    assert.match(bad[2], /restarts outside a break 2; app crashes 1; probe failures 3 \(table-socket-probe 3\); breaks passed 7 of 8; deploys shipped 4 of 5/);
    assert.equal(engineHealthRow({}), null, 'no health metrics, no row');
});

test('a rakeback run not finished 30 minutes past 4:00 AM is a critical attention item; on time it is silent', async () => {
    const { addRakebackInvoiceAttention } = await import('../src/lib/dailyDigest/assemble.mjs');
    const rules = (ri) => { const d = { attention: [] }; addRakebackInvoiceAttention(d, ri); return d.attention.map((a) => `${a.rule}:${a.severity}`); };
    const onTime = rakebackInvoicesFixture({ union: { start_minutes_late: 2 }, invoices: { overdue_count: 0, overdue_remaining: 0 } });
    assert.deepEqual(rules(onTime), [], 'a paid, on-time run with nothing overdue raises nothing');
    const stuck = rakebackInvoicesFixture({ generated_at: '2026-11-30T10:31:00Z', union: { complete: false, rounds_done: 1 }, invoices: { overdue_count: 0 } });
    assert.deepEqual(rules(stuck), ['rakeback_not_finished:critical']);
    const d = { attention: [] }; addRakebackInvoiceAttention(d, stuck);
    assert.equal(d.attention[0].title, 'Midway Union rakeback for Nov 23 to Nov 29 is not finished: 1 of 3 rounds paid (due Mon Nov 30 4:00 AM Central)');
    assert.equal(d.attention[0].dispatch, false, 'the email reports it; it never sends a second alert');
    assert.equal(d.attention_status.not_picked_up, 1);
    const grace = rakebackInvoicesFixture({ generated_at: '2026-11-30T10:20:00Z', union: { complete: false, rounds_done: 1, start_minutes_late: 0 }, invoices: { overdue_count: 0 } });
    assert.deepEqual(rules(grace), [], 'inside the 30 minute grace the run is still allowed to finish');
    const notDue = rakebackInvoicesFixture({ rakeback: { run_due_yet: false, run_in_window: false }, union: { complete: false, rounds_done: 0, started_ct: null, start_minutes_late: null }, invoices: { overdue_count: 0 } });
    assert.deepEqual(rules(notDue), []);
});

test('late start, shortfalls, union books still open a day later and overdue invoices each raise one warning', async () => {
    const { addRakebackInvoiceAttention } = await import('../src/lib/dailyDigest/assemble.mjs');
    const d = { attention: [] };
    addRakebackInvoiceAttention(d, rakebackInvoicesFixture({ generated_at: '2026-12-01T11:00:00Z',
        union: { start_minutes_late: 18, shortfalls: 2, books_status: 'running', books_closed_ct: null } }));
    assert.deepEqual(d.attention.map((a) => a.rule), ['rakeback_started_late', 'rakeback_shortfalls', 'union_books_not_closed', 'invoices_overdue']);
    assert.ok(d.attention.every((a) => a.severity === 'warning' && a.dispatch === false));
    assert.equal(d.attention[0].title, 'Midway Union rakeback first paid at 4:18 AM Central, 18 minutes after the 4:00 AM due time');
    assert.equal(d.attention[2].title, 'Midway Union books for Nov 23 to Nov 29 are not closed (running) more than 24 hours after the due time');
    assert.equal(d.attention[3].title, '2 invoices are overdue for 830,695.38 chips, oldest due Oct 15 (The Felt Society owes Midway Union 820,895.38; Titanup owes KINGS CLUB 8,625.50)');
    const outOfWindow = { attention: [] };
    addRakebackInvoiceAttention(outOfWindow, rakebackInvoicesFixture({ rakeback: { run_in_window: false }, invoices: { overdue_count: 0 } }));
    assert.deepEqual(outOfWindow.attention, [], 'a late start is reported on the one digest that covers that morning');
});

test('a 4:06 AM post-maintenance-freeze Round 1 payout (6 min after 4:00 AM due) does not false-page rakeback_started_late, while 11+ min does', async () => {
    const { addRakebackInvoiceAttention, RAKEBACK_LATE_START_MIN } = await import('../src/lib/dailyDigest/assemble.mjs');
    assert.equal(RAKEBACK_LATE_START_MIN, 10);
    const postThaw = { attention: [] };
    addRakebackInvoiceAttention(postThaw, rakebackInvoicesFixture({
        generated_at: '2026-12-14T13:03:00Z',
        union: { start_minutes_late: 6, first_payout_ct: '4:06 AM', shortfalls: 0, books_status: 'complete' },
        invoices: { overdue_count: 0 },
    }));
    assert.deepEqual(postThaw.attention, [], '4:06 AM (first payout tick after 4:00-4:05 AM daily maintenance freeze) is on time');

    const genuinelyLate = { attention: [] };
    addRakebackInvoiceAttention(genuinelyLate, rakebackInvoicesFixture({
        generated_at: '2026-12-14T13:03:00Z',
        union: { start_minutes_late: 11, first_payout_ct: '4:11 AM', shortfalls: 0, books_status: 'complete' },
        invoices: { overdue_count: 0 },
    }));
    assert.deepEqual(genuinelyLate.attention.map((a) => a.rule), ['rakeback_started_late']);
});

test('an unreadable rakeback and invoice report says so in the card and in Needs Your Attention', async () => {
    const { addRakebackInvoiceAttention } = await import('../src/lib/dailyDigest/assemble.mjs');
    const { opsHealthRows } = await import('../src/lib/dailyDigest/render.mjs');
    const d = fixture();
    addRakebackInvoiceAttention(d, { day: '2026-11-29', error: 'canceling statement due to statement timeout' });
    assert.equal(d.attention.at(-1).rule, 'rakeback_invoices_unreadable');
    const rows = opsHealthRows(d);
    assert.deepEqual(rows.slice(0, 2).map((r) => [r[0], r[1], r[3]]), [['Rakeback Run', 'Could Not Be Read', true], ['Invoices', 'Could Not Be Read', true]]);
    assert.match(buildText(d), /Rakeback Run: Could Not Be Read  \(canceling statement due to statement timeout\)/);
});

test('every rakeback and invoice figure passes the digest number guard', async () => {
    const { addRakebackInvoiceAttention } = await import('../src/lib/dailyDigest/assemble.mjs');
    const d = fixture();
    addRakebackInvoiceAttention(d, rakebackInvoicesFixture());
    const allowed = allowedNumbers(d);
    for (const n of ['426919.61', '880597.13', '830695.38', '1016']) assert.ok(allowed.has(n) || allowed.has(Number(n)) || [...allowed].some((x) => String(x).replace(/,/g, '') === n), `${n} is allowed`);
});

test('the rakeback and invoice migration is a read-only, service-only report', async () => {
    const fs = await import('node:fs');
    const dir = new URL('../supabase/migrations/', import.meta.url);
    const file = fs.readdirSync(dir).filter((f) => /_digest_rakeback_(and_)?invoices(_[a-z_]+)?\.sql$/.test(f)).sort().at(-1);
    assert.ok(file, 'migration file is committed');
    const sql = fs.readFileSync(new URL(file, dir), 'utf8');
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.fn_sp_digest_rakeback_invoices\(p_day date\)/);
    assert.match(sql, /STABLE SECURITY DEFINER SET search_path=public,pg_temp/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.fn_sp_digest_rakeback_invoices\(date\) FROM PUBLIC, anon, authenticated;/);
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.fn_sp_digest_rakeback_invoices\(date\) TO service_role;/);
    assert.match(sql, /fn_messenger_invoice_row/, 'balances come from the same reader as Messenger');
    assert.ok(!/\b(INSERT|UPDATE|DELETE)\b\s+(INTO|public\.|FROM)/i.test(sql.replace(/--.*$/gm, '')), 'no rows change');
    // Scopes (Dec 2 2026): totals are split by who owes whom, and the player
    // accounts are counted only in the union's member clubs.
    assert.match(sql, /'by_side'/);
    for (const side of ['clubs_owe_union', 'union_owes_clubs', 'agents_owe_clubs']) assert.match(sql, new RegExp(`'${side}'`));
    assert.match(sql, /i\.breakdown->>'direction'='union owes club'/, 'direction comes from the invoice itself');
    assert.match(sql, /rp\.club_id IN \(SELECT uc\.club_id FROM public\.union_clubs uc WHERE uc\.union_id=u\.id\)/, 'player accounts are union member clubs only');
});

test('invoice totals split by who owes whom reconcile to the cent with the union Balance Board', async () => {
    const { opsHealthRows } = await import('../src/lib/dailyDigest/render.mjs');
    const { addRakebackInvoiceAttention } = await import('../src/lib/dailyDigest/assemble.mjs');
    // Live figures read from production on Dec 2 2026 8:47 PM Central.
    const ri = rakebackInvoicesFixture({
        union: { first_payout_ct: '4:18 AM', clubs: 3, agents: 25, player_accounts_closed: 1038, player_accounts_zero: 22 },
        invoices: {
            as_of_ct: 'Dec 2 8:47 PM', open_count: 34, open_remaining: 2058560.15, overdue_count: 31, overdue_remaining: 1963190.13, oldest_overdue_ct: 'Oct 15',
            by_side: {
                clubs_owe_union: { count: 23, remaining: 2038517.58, overdue: 20, overdue_remaining: 1943147.56 },
                union_owes_clubs: { count: 3, remaining: 969.3, overdue: 3, overdue_remaining: 969.3 },
                agents_owe_clubs: { count: 8, remaining: 19073.27, overdue: 8, overdue_remaining: 19073.27 },
            },
            groups: [
                { kind: 'union', side: 'clubs_owe_union', own_club: false, payer: 'The Felt Society', payee: 'Midway Union', open: 8, remaining: 870597.13, overdue: 7, overdue_remaining: 820895.38, oldest_due_ct: 'Oct 15' },
                { kind: 'union', side: 'union_owes_clubs', own_club: true, payer: 'Midway Union', payee: 'Midway Union', open: 3, remaining: 969.3, overdue: 3, overdue_remaining: 969.3, oldest_due_ct: 'Oct 29' },
            ],
        },
    });
    const d = fixture();
    addRakebackInvoiceAttention(d, ri);
    const byLabel = Object.fromEntries(opsHealthRows(d).map((r) => [r[0], r]));
    assert.equal(byLabel['Clubs Owe The Union'][1], '23 For 2,038,517.58', 'matches the Balance Board owed_to_union');
    assert.match(byLabel['Clubs Owe The Union'][2], /20 overdue for 1,943,147\.56; union square-ups; the same figure as the union Balance Board/);
    assert.equal(byLabel['Union Owes Clubs'][1], '3 For 969.30');
    assert.equal(byLabel['Agents Owe Clubs'][1], '8 For 19,073.27');
    assert.match(byLabel['Agents Owe Clubs'][2], /owed to the club and not to the union/);
    assert.equal(byLabel['All Open Invoices'][1], '34 For 2,058,560.15');
    assert.match(byLabel['All Open Invoices'][2], /every direction added together/);
    assert.equal(byLabel['All Open Invoices'][3], false, 'the mixed total is reference only; each side carries its own red');
    assert.equal(byLabel['Open Invoices'], undefined, 'no unlabeled total once sides are known');
    const sides = ri.invoices.by_side;
    assert.equal(Math.round((sides.clubs_owe_union.remaining + sides.union_owes_clubs.remaining + sides.agents_owe_clubs.remaining) * 100), 205856015);
    assert.ok(byLabel['- Midway Union Owes Its Own Club'], 'a self invoice names the house club instead of Midway Union Owes Midway Union');
    assert.match(d.attention.find((a) => a.rule === 'invoices_overdue').title, /Midway Union owes its own club 969\.30/);
    const rb = byLabel['Rakeback: Midway Union (Nov 23 to Nov 29)'][2];
    assert.match(rb, /clubs 426,919\.61 to 3 clubs; agents 4,166\.20 to 25 agents; players 320,723\.82 to 1,016 players/);
    assert.match(rb, /1,038 player rakeback accounts closed in Midway Union clubs, 22 of them owed nothing/);
});

test('Daily Update shows true $1 promo VIP revenue and VIP Signups / Renewals breakdown', async () => {
    const { dailyUpdateRows, vipSignupsRenewalsRow } = await import('../src/lib/dailyDigest/render.mjs');
    // 4 VIP signups on the $1 intro promo, 0 auto-renewals -> $4.00 revenue (not $80.00)
    const promoOnly = fixture({
        metrics: {
            ...fixture().metrics,
            sales: {
                revenue_usd: 4,
                diamond_packages: { count: 0, usd: 0 },
                // A payload still carrying the retired $10 count prints no note for it:
                // there is no $10 VIP price (Dan, 2026-12-25).
                vip_new: { count: 4, usd: 4, promo_count: 4, comeback_count: 3 },
                vip_renewals: { count: 0, usd: 0 },
                vip_lifetime: { count: 0, usd: 0 },
                merch: { count: 0, usd: 0 },
                refunds_usd: 0,
                disputes: 0,
            },
        },
    });
    const rows = dailyUpdateRows(promoOnly);
    const byLabel = Object.fromEntries(rows.map((r) => [r[0], r]));
    assert.deepEqual(byLabel.Revenue, ['Revenue', '$4.00', 'VIP signups $4.00']);
    assert.deepEqual(byLabel['VIP Signups / Renewals'], [
        'VIP Signups / Renewals',
        '4 / 0',
        '4 signups ($4.00; 4 $1 promo), 0 auto-renewals ($0.00)',
    ]);
    assert.equal(rows[0][0], 'Real Player Signups');
    assert.equal(rows[1][0], 'Revenue');
    assert.equal(rows[2][0], 'VIP Signups / Renewals');

    // Mixed day: 2 VIP signups ($1 promo) + 3 VIP auto-renewals ($20 each) + $100 diamond package = $162.00
    const mixed = fixture({
        metrics: {
            ...fixture().metrics,
            sales: {
                revenue_usd: 162,
                diamond_packages: { count: 1, usd: 100 },
                vip_new: { count: 2, usd: 2, promo_count: 2 },
                vip_renewals: { count: 3, usd: 60 },
                vip_lifetime: { count: 0, usd: 0 },
                merch: { count: 0, usd: 0 },
                refunds_usd: 0,
                disputes: 0,
            },
        },
    });
    const mixedRows = Object.fromEntries(dailyUpdateRows(mixed).map((r) => [r[0], r]));
    assert.deepEqual(mixedRows.Revenue, [
        'Revenue',
        '$162.00',
        'Diamond packages $100.00, VIP signups $2.00, VIP auto-renewals $60.00',
    ]);
    assert.deepEqual(mixedRows['VIP Signups / Renewals'], [
        'VIP Signups / Renewals',
        '2 / 3',
        '2 signups ($2.00; 2 $1 promo), 3 auto-renewals ($60.00)',
    ]);

    const html = buildHtml(mixed, { email: true });
    assert.ok(html.includes('VIP Signups / Renewals'));
    assert.ok(html.includes('VIP Auto-Renewals'));
    assert.ok(html.includes('3 ($60.00)'));
    assert.ok(html.includes('2 ($2.00)'));

    const text = buildText(mixed);
    assert.match(text, /Revenue: \$162\.00  \(Diamond packages \$100\.00, VIP signups \$2\.00, VIP auto-renewals \$60\.00\)/);
    assert.match(text, /VIP Signups \/ Renewals: 2 \/ 3  \(2 signups \(\$2\.00; 2 \$1 promo\), 3 auto-renewals \(\$60\.00\)\)/);

    // Historical snapshot without vip_renewals reports n/a honestly instead of fabricating 0
    const legacy = vipSignupsRenewalsRow({ sales: { vip_new: { count: 1, usd: 20 } } });
    assert.deepEqual(legacy, ['VIP Signups / Renewals', '1 / n/a', '1 signup ($20.00), auto-renewals not recorded for this day']);
});

test('chicagoDayUnixRange handles CST, CDT, spring-forward (23h) and fall-back (25h) accurately', async () => {
    const { chicagoDayUnixRange } = await import('../src/lib/dailyDigest/delivery.mjs');
    // CST winter day: 2026-12-21 00:00 CST = 06:00Z, 24h
    const cst = chicagoDayUnixRange('2026-12-21');
    assert.equal(cst.start, Date.UTC(2026, 11, 21, 6, 0, 0) / 1000);
    assert.equal(cst.end - cst.start, 86400);
    // CDT summer day: 2026-07-15 00:00 CDT = 05:00Z, 24h
    const cdt = chicagoDayUnixRange('2026-07-15');
    assert.equal(cdt.start, Date.UTC(2026, 6, 15, 5, 0, 0) / 1000);
    assert.equal(cdt.end - cdt.start, 86400);
    // Spring forward: 2026-03-08 (23 hours)
    const spring = chicagoDayUnixRange('2026-03-08');
    assert.equal(spring.end - spring.start, 23 * 3600);
    // Fall back: 2026-11-01 (25 hours)
    const fall = chicagoDayUnixRange('2026-11-01');
    assert.equal(fall.end - fall.start, 25 * 3600);
    assert.equal(chicagoDayUnixRange('bad-date'), null);
});

test('stripeDailySummary computes gross, fees, refunds, net settled and handles failures gracefully', async () => {
    const { stripeDailySummary } = await import('../src/lib/dailyDigest/delivery.mjs');
    const { addStripeReconciliationAttention } = await import('../src/lib/dailyDigest/assemble.mjs');

    // Missing key returns null cleanly
    const prevKey = process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_SECRET_KEY;
    try {
        assert.equal(await stripeDailySummary('2026-12-21'), null);
    } finally {
        if (prevKey !== undefined) process.env.STRIPE_SECRET_KEY = prevKey;
    }

    // Happy path with charges, refunds, and Stripe fees
    const mockFetch = async () => Response.json({
        has_more: false,
        data: [
            { id: 'txn_1', type: 'charge', amount: 100, fee: 33 },
            { id: 'txn_2', type: 'charge', amount: 2000, fee: 88 },
            { id: 'txn_3', type: 'refund', amount: -100, fee: 0 },
        ],
    });
    const ok = await stripeDailySummary('2026-12-21', { fetchImpl: mockFetch, apiKey: 'sk_test_fixture' });
    assert.equal(ok.gross_usd, 21);
    assert.equal(ok.refunds_usd, 1);
    assert.equal(ok.fees_usd, 1.21);
    assert.equal(ok.net_usd, 18.79);
    assert.equal(ok.charge_count, 2);
    assert.equal(ok.refund_count, 1);
    assert.equal(ok.truncated, false);

    // Reconciliation: matching revenue raises nothing; >= $1.00 mismatch raises warning
    const dMatch = fixture({ attention: [], metrics: { ...fixture().metrics, sales: { ...fixture().metrics.sales, revenue_usd: 21 } } });
    addStripeReconciliationAttention(dMatch, ok);
    assert.equal(dMatch.attention.length, 0);

    const dDrift = fixture({ attention: [], metrics: { ...fixture().metrics, sales: { ...fixture().metrics.sales, revenue_usd: 4 } } });
    addStripeReconciliationAttention(dDrift, ok);
    assert.equal(dDrift.attention.length, 1);
    assert.equal(dDrift.attention[0].rule, 'stripe_revenue_mismatch');
    assert.match(dDrift.attention[0].title, /\$21\.00.*\$4\.00.*\$17\.00/);

    // HTTP error and truncated responses never crash or raise false mismatch alerts
    const errRes = await stripeDailySummary('2026-12-21', { fetchImpl: async () => new Response('err', { status: 500 }), apiKey: 'sk_test_fixture' });
    assert.match(errRes.error, /Stripe HTTP 500/);
    const dErr = fixture({ attention: [] });
    addStripeReconciliationAttention(dErr, errRes);
    assert.equal(dErr.attention.length, 0);
    addStripeReconciliationAttention(dErr, { ...ok, truncated: true });
    assert.equal(dErr.attention.length, 0);
});

test('VIP & revenue hardening suite renders Weekly/Monthly VIP rollups, MRR, Renewal Watch, net refunds, Stripe fees, promo human/horse split, and stays under Gmail clip limit with email/online/text parity', async () => {
    const { dailyUpdateRows, weeklyUpdateRows, monthlyUpdateRows, promoChipsRows } = await import('../src/lib/dailyDigest/render.mjs');
    const rich = fixture({
        stripe_summary: { gross_usd: 162, refunds_usd: 1, fees_usd: 5.12, net_usd: 155.88, charge_count: 5, refund_count: 1, truncated: false },
        week: {
            from: '2026-12-15', to: '2026-12-21', revenue_usd: 113, cash_rake: 200000, tournament_rake: 80000,
            rakeback_paid: 50000, signups: 60, vip_new_count: 13, vip_new_usd: 13, vip_renewals_count: 2, vip_renewals_usd: 40,
            hands: 100000, diamonds_given: 5000, diamonds_taken: 1000, minted: 0, burned: 0,
        },
        mtd: {
            days: 21, revenue_usd: 115, projected_revenue_usd: 169.76, cash_rake: 400000, tournament_rake: 200000,
            projected_rake: 900000, signups: 180, vip_new_count: 15, vip_new_usd: 15, vip_renewals_count: 3, vip_renewals_usd: 60,
            horse_net_bb: -100,
        },
        promo_chips: {
            total: 97682.6, sends: 1003, recipients: 1003, agent_total: 75, automated_total: 97607.6,
            agents: [{ agent: 'kingfish', total: 75, sends: 3, players: 3, recipients: [
                { player: 'Alice', horse: false, amount: 25, sends: 1 },
                { player: 'Bob', horse: false, amount: 50, sends: 2 },
            ] }],
            systems: [{ system: 'Midway Weekly Promo Distribution', total: 97607.6, sends: 1000, players: 1000, horses: 1000, recipients: [
                { player: 'horse1', horse: true, amount: 97607.6, sends: 1000 },
            ] }],
        },
        metrics: {
            ...fixture().metrics,
            sales: {
                revenue_usd: 162,
                diamond_packages: { count: 1, usd: 100 },
                vip_new: { count: 2, usd: 2, promo_count: 2 },
                vip_test_excluded: 1,
                vip_renewals: { count: 2, usd: 40, rewards_pending: 1, rewards_failed: 0 },
                vip_renewal_rewards_open: { pending: 1, failed: 0 },
                vip_past_due: 1,
                vip_payment_failed_events: 2,
                vip_active_breakdown: { card: 20, card_canceling: 1, lifetime: 19, other: 57, mrr_usd: 380 },
                vip_upcoming_7d: { renewing_count: 5, renewing_usd: 100, canceling_count: 1 },
                vip_promo_conversion: { matured: 10, converted: 7, canceled: 2, rate: 0.7 },
                commander_subscriptions: { count: 1, usd: 20 },
                vip_lifetime: { count: 0, usd: 0 },
                merch: { count: 0, usd: 0 },
                vip_cancelled: 1,
                refunds_usd: 1,
                disputes: 0,
            },
        },
    });

    const daily = Object.fromEntries(dailyUpdateRows(rich, { email: true }).map((r) => [r[0], r]));
    assert.match(daily.Revenue[2], /Commander \$20\.00/);
    assert.match(daily.Revenue[2], /after \$1\.00 refunds \(net \$161\.00\)/);
    assert.match(daily.Revenue[2], /Stripe fees \$5\.12, net settled \$155\.88/);
    assert.equal(daily['VIP Signups / Renewals'][1], '2 / 2');
    assert.match(daily['VIP Signups / Renewals'][2], /1 reward pending/);
    assert.match(daily['VIP Signups / Renewals'][2], /1 cancel/);
    assert.match(daily['VIP Signups / Renewals'][2], /20 card \(\$380\.00\/mo MRR\), 19 lifetime, 57 diamond\/comp/);
    assert.match(daily['VIP Signups / Renewals'][2], /1 test excluded/);
    assert.ok(daily['VIP Renewal Watch']);
    assert.equal(daily['VIP Renewal Watch'][1], '5 Due 7d ($100.00)');
    assert.doesNotMatch(daily['VIP Renewal Watch'][1], /Past-Due|Failed/);
    assert.match(daily['VIP Renewal Watch'][2], /7 of 10 renewed \(70%\)/);

    const promo = Object.fromEntries(promoChipsRows(rich, { email: true }).map((r) => [r[0], r]));
    assert.equal(promo['- Real Players / Horses'][1], '75 / 97,607.6');

    const weekly = Object.fromEntries(weeklyUpdateRows(rich).map((r) => [r[0], r]));
    assert.deepEqual(weekly['VIP Signups / Renewals'], ['VIP Signups / Renewals', '13 / 2', '13 signups ($13.00), 2 auto-renewals ($40.00)']);

    const monthly = Object.fromEntries(monthlyUpdateRows(rich).map((r) => [r[0], r]));
    assert.deepEqual(monthly['VIP Signups / Renewals'], ['VIP Signups / Renewals', '15 / 3', '15 signups ($15.00), 3 auto-renewals ($60.00)']);

    // Email vs Online vs Plain-Text parity and Gmail 102 KB clipping guard
    const emailHtml = buildHtml(rich, { email: true });
    const onlineHtml = buildHtml(rich, { email: false });
    const plain = buildText(rich);
    for (const token of [
        'VIP Signups / Renewals',
        'VIP Renewal Watch',
        'Commander Subscriptions',
        'Estimated Active VIP MRR',
        'Upcoming 7d VIP Renewals',
        '$1 Promo To $20 Renewal Rate',
        'VIP Renewal Rewards Pending / Failed',
        '- Real Players / Horses',
    ]) {
        assert.ok(emailHtml.includes(token), `email HTML missing ${token}`);
        assert.ok(onlineHtml.includes(token), `online HTML missing ${token}`);
        assert.ok(plain.includes(token), `plain text missing ${token}`);
    }
    for (const forbidden of ['VIP Past-Due / Payment Failed', 'Past-Due / 2 Failed']) {
        assert.ok(!emailHtml.includes(forbidden), `email HTML must not contain ${forbidden}`);
        assert.ok(!onlineHtml.includes(forbidden), `online HTML must not contain ${forbidden}`);
        assert.ok(!plain.includes(forbidden), `plain text must not contain ${forbidden}`);
    }
    assert.ok(!emailHtml.includes('—'), 'no em dashes in email HTML');
    assert.ok(Buffer.byteLength(emailHtml) < 102000, `email bytes ${Buffer.byteLength(emailHtml)} must stay under Gmail 102KB clip limit`);
});

test('declined cards and past-due counts never trigger VIP Renewal Watch or appear in the daily digest', async () => {
    const { dailyUpdateRows, vipRenewalWatchRow } = await import('../src/lib/dailyDigest/render.mjs');
    const declineOnly = fixture({
        metrics: {
            ...fixture().metrics,
            sales: {
                ...fixture().metrics.sales,
                vip_past_due: 2,
                vip_payment_failed_events: 4,
                vip_upcoming_7d: { renewing_count: 0, renewing_usd: 0, canceling_count: 0 },
                vip_renewal_rewards_open: { pending: 0, failed: 0 },
                vip_promo_conversion: { matured: 0, converted: 0, canceled: 0, rate: null },
            },
        },
    });
    assert.equal(vipRenewalWatchRow(declineOnly.metrics), null);
    const daily = Object.fromEntries(dailyUpdateRows(declineOnly, { email: true }).map((r) => [r[0], r]));
    assert.equal(daily['VIP Renewal Watch'], undefined);
    for (const out of [buildHtml(declineOnly, { email: true }), buildHtml(declineOnly, { email: false }), buildText(declineOnly)]) {
        assert.ok(!out.includes('VIP Renewal Watch'), 'declined cards must not render VIP Renewal Watch');
        assert.ok(!out.includes('VIP Past-Due'), 'declined cards must not render VIP Past-Due');
        assert.ok(!out.includes('Past-Due'), 'declined cards must not render Past-Due');
        assert.ok(!out.includes('4 Failed'), 'declined cards must not render Failed count');
    }
});

// 2026-12-24. On 2026-12-23 the webhook refused one 1.00 VIP payment (the member
// already held VIP), refunded it in full and cancelled the subscription. Stripe
// counted the charge as gross; the database rightly recorded no sale; the summary
// reported "Stripe gross charges ($24.00) differ from database revenue ($23.00) by
// $1.00". A refused and refunded payment is proven by its own refund and left out;
// anything unproven stays in the comparison.
test('a VIP payment the webhook refused and refunded is not reported as missing revenue', async () => {
    const { stripeDailySummary } = await import('../src/lib/dailyDigest/delivery.mjs');
    const { addStripeReconciliationAttention } = await import('../src/lib/dailyDigest/assemble.mjs');
    const { VIP_COMPENSATED_REFUND_REASONS } = await import('../src/lib/store/vipCompensatedRefundReasons.mjs');
    const digestWith = (revenue) => ({ attention: [], metrics: { sales: { revenue_usd: revenue } } });
    const charge = (n, cents, extra = {}) => ({
        id: `txn_c${n}`, type: 'charge', amount: cents, fee: 33,
        source: { id: `ch_${n}`, object: 'charge', amount: cents, amount_refunded: 0, refunded: false, ...extra },
    });
    const refund = (n, cents, reason, extra = {}) => ({
        id: `txn_r${n}`, type: 'refund', amount: -cents, fee: 0,
        source: {
            id: `re_${n}`, object: 'refund', amount: cents, charge: `ch_${n}`, status: 'succeeded',
            metadata: reason ? { smarter_poker_reason: reason } : {}, ...extra,
        },
    });
    // December 23 as it happened: twelve 1.00 VIP charges, four diamond packs worth 12.00.
    const dec23 = (first, rest = []) => [
        first, ...Array.from({ length: 11 }, (_, i) => charge(i + 2, 100)),
        charge(20, 500), charge(21, 300), charge(22, 200), charge(23, 200), ...rest,
    ];
    const calls = [];
    const serve = (rows, refunds = null) => async (url) => {
        calls.push(String(url));
        if (String(url).includes('/v1/refunds?')) {
            if (refunds === null) return new Response('err', { status: 500 });
            return Response.json({ has_more: false, data: refunds });
        }
        return Response.json({ has_more: false, data: rows });
    };
    const run = (rows, refunds) => stripeDailySummary('2026-12-23', { fetchImpl: serve(rows, refunds), apiKey: 'sk_test_fixture' });

    // The refund is in the same day's rows and carries the refusal reason.
    const refused = await run(dec23(
        charge(1, 100, { amount_refunded: 100, refunded: true }),
        [refund(1, 100, 'vip_acquisition_overlap')],
    ));
    assert.equal(refused.gross_usd, 24);
    assert.equal(refused.refunds_usd, 1);
    assert.equal(refused.compensated_usd, 1);
    assert.equal(refused.compensated_count, 1);
    assert.match(calls[0], /expand%5B%5D=data\.source/, 'the rows are read with their charge or refund');
    assert.equal(calls.filter((u) => u.includes('/v1/refunds?')).length, 0, 'no second read when the refund is already in hand');
    const quiet = digestWith(23);
    addStripeReconciliationAttention(quiet, refused);
    assert.equal(quiet.attention.length, 0, 'December 23 raises nothing');
    assert.equal(quiet.stripe_summary.compensated_count, 1, 'and the refused payment is still on the summary');

    // The same day with a sale the database missed is still reported, with the refused payment named.
    const short = digestWith(20);
    addStripeReconciliationAttention(short, refused);
    assert.equal(short.attention.length, 1);
    assert.equal(short.attention[0].rule, 'stripe_revenue_mismatch');
    assert.equal(short.attention[0].title,
        'Stripe gross charges ($23.00 after leaving out 1 refused and refunded VIP payment ($1.00)) differ from database revenue ($20.00) by $3.00');
    assert.equal(short.attention[0].detail.stripe_refused_and_refunded_usd, 1);

    // Refunded after midnight: the refund is not in the day's rows, so it is read from the charge.
    calls.length = 0;
    const late = await run(
        dec23(charge(1, 100, { amount_refunded: 100, refunded: true })),
        [{ id: 're_1', amount: 100, charge: 'ch_1', status: 'succeeded', metadata: { smarter_poker_reason: 'vip_intro_card_reused' } }],
    );
    assert.equal(late.compensated_usd, 1);
    assert.equal(calls.filter((u) => u.includes('/v1/refunds?charge=ch_1')).length, 1);

    // Unproven is never left out: an ordinary refund of a real sale, a refund with no
    // reason, a pending refund, a partial refund, a refund list that cannot be read.
    const unproven = [
        await run(dec23(charge(1, 100, { amount_refunded: 100, refunded: true }), [refund(1, 100, null)]), []),
        await run(dec23(charge(1, 100, { amount_refunded: 100, refunded: true }), [refund(1, 100, 'requested_by_customer')]), []),
        await run(dec23(charge(1, 100, { amount_refunded: 100, refunded: true }), [refund(1, 100, 'vip_acquisition_overlap', { status: 'pending' })]), []),
        await run(dec23(charge(1, 100, { amount_refunded: 50, refunded: false }), [refund(1, 50, 'vip_acquisition_overlap')]), []),
        await run(dec23(charge(1, 100, { amount_refunded: 100, refunded: true })), null),
        await run(dec23(charge(1, 100, { amount_refunded: 100, refunded: true })),
            [{ id: 're_1', amount: 100, charge: 'ch_other', status: 'succeeded', metadata: { smarter_poker_reason: 'vip_acquisition_overlap' } }]),
    ];
    for (const [i, summary] of unproven.entries()) {
        assert.equal(summary.compensated_usd, 0, `case ${i} is not left out`);
        const d = digestWith(23);
        addStripeReconciliationAttention(d, summary);
        assert.equal(d.attention.length, 1, `case ${i} is still reported`);
        assert.equal(d.attention[0].title, 'Stripe gross charges ($24.00) differ from database revenue ($23.00) by $1.00');
    }

    // A summary can never leave out more than Stripe took.
    const absurd = digestWith(23);
    addStripeReconciliationAttention(absurd, { ...refused, compensated_usd: 99 });
    assert.equal(absurd.attention.length, 1);

    // One list of refusal reasons: the webhook stamps them, the receipt check and this summary read them.
    const fs = await import('node:fs');
    const awards = fs.readFileSync(new URL('../src/lib/store/vipPromoAwards.mjs', import.meta.url), 'utf8');
    assert.match(awards, /from '\.\/vipCompensatedRefundReasons\.mjs'/);
    assert.doesNotMatch(awards, /'vip_acquisition_overlap',\s*\n\s*'vip_reactivation_overlap'/, 'no second copy of the list');
    const webhook = fs.readFileSync(new URL('../pages/api/store/webhooks/stripe.js', import.meta.url), 'utf8');
    for (const stamped of webhook.matchAll(/'(vip_(?:acquisition|reactivation)_overlap)'/g)) {
        assert.ok(VIP_COMPENSATED_REFUND_REASONS.includes(stamped[1]), `${stamped[1]} is a known refusal reason`);
    }
    const { VIP_DISCOUNTED_ADMISSION_DENIALS } = await import('../src/lib/store/vipDiscountedAdmission.mjs');
    for (const reason of Object.values(VIP_DISCOUNTED_ADMISSION_DENIALS)) {
        assert.ok(VIP_COMPENSATED_REFUND_REASONS.includes(reason), `${reason} is a known refusal reason`);
    }
});
