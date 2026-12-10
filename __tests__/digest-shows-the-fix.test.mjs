// Which fix closed it (Dan, 2026-11-07): each critical alert type in the
// grouped digest item shows how many of its own records are verified fixed and
// the fix that closed them. A quiet alert is never counted as fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pushAttention, summarizeAlertFixes, canonicalAlertFixes } from '../src/lib/dailyDigest/assemble.mjs';
import { alertFixLines, attentionHtml, buildText, cleanClip, formatFixList } from '../src/lib/dailyDigest/render.mjs';

const groups = [
  { alertname: 'Tournament.atomic_finish_refused', expected_count: 2, event_ids: [1, 2] },
  { alertname: 'TableStoppedDealing', expected_count: 2, event_ids: [3, 4] },
];
const rows = [
  { id: 1, investigation_status: 'verified_fixed', fixing_pr: '#9570 d5e322b9' },
  { id: 2, investigation_status: 'verified_fixed', fixing_pr: '#9580 107f9cc0' },
  { id: 3, investigation_status: 'new', fixing_pr: null },
  { id: 4, investigation_status: 'informational', fixing_pr: '#1 claimed but not verified' },
];

function canonicalDrillFixture(proofs, alertname = 'EngineCrashAlarmDrill') {
  const source = [{ alertname, expected_count: proofs.length, event_ids: proofs.map(row => row.event_id) }];
  const proof = { version: 1, linkage_complete: true, groups: [{
    alertname, event_ids: source[0].event_ids, total: proofs.length,
    reviewed: proofs.filter(row => row.reviewed).length,
    verified: proofs.filter(row => row.verified).length,
    fixes: [...new Set(proofs.filter(row => row.verified).map(row => row.reference))], proofs,
  }] };
  return { source, proof };
}

test('reviewed original drills remain historical records without claiming production outages were fixed', () => {
  const { source, proof } = canonicalDrillFixture([455204, 455208].map(event_id => ({
    event_id, kind: 'synthetic_drill', reviewed: true, verified: false, recovered: false,
    reference: 'Reviewed synthetic drill: intentional crash alarm qualification',
  })));
  const fixes = canonicalAlertFixes(source, proof);
  assert.deepEqual(fixes, [{ alertname: 'EngineCrashAlarmDrill', total: 2, verified: 0, fixes: [], synthetic: 2,
    reviewed_synthetic: 2, synthetic_reviews: ['Reviewed synthetic drill: intentional crash alarm qualification'] }]);
  const item = { title: 'Historical original alerts', status: 'fixed', fixes };
  const line = alertFixLines(item)[0];
  assert.match(line, /^EngineCrashAlarmDrill: 2 of 2 synthetic drills reviewed/);
  assert.doesNotMatch(line, /verified fixed|no verified fix|recovered/);
  for (const rendered of [attentionHtml({ attention: [item] }), buildText({ day: '2026-12-09', metrics: {}, attention: [item] })]) {
    assert.match(rendered, /2 of 2 synthetic drills reviewed/);
    assert.doesNotMatch(rendered, /0 of 2 verified fixed/);
  }
});

test('unreviewed source drills stay unreviewed and a drill-like name alone is insufficient', () => {
  for (const [kind, expected] of [['synthetic_drill', '0 of 1 synthetic drills reviewed (review pending)'], ['unverified', '0 of 1 verified fixed (no verified fix yet)']]) {
    const { source, proof } = canonicalDrillFixture([{ event_id: 1, kind, reviewed: false, verified: false }]);
    assert.equal(alertFixLines({ fixes: canonicalAlertFixes(source, proof) })[0], `EngineCrashAlarmDrill: ${expected}`);
  }
});

test('mixed cohorts keep production repairs and synthetic reviews separate', () => {
  const { source, proof } = canonicalDrillFixture([
    { event_id: 1, kind: 'synthetic_drill', reviewed: true, verified: false, reference: 'Reviewed synthetic drill: fixture' },
    { event_id: 2, kind: 'verified_fix', reviewed: true, verified: true, reference: '#901' },
    { event_id: 3, kind: 'unverified', reviewed: false, verified: false, recovered: true, recovery: 'Original source recovered' },
  ], 'EngineUnreachable');
  const fixes = canonicalAlertFixes(source, proof);
  assert.equal(fixes[0].total, 3);
  assert.equal(fixes[0].verified, 1);
  assert.equal(fixes[0].recovered, 1);
  const line = alertFixLines({ fixes })[0];
  assert.match(line, /1 of 2 production alert records verified fixed \(Fix: #901\)\. 1 of 2 recovered/);
  assert.match(line, /1 of 1 synthetic drills reviewed/);
});

test('synthetic proof cannot also claim a production fix, recovery, or an unsupported review', () => {
  for (const invalid of [{ verified: true }, { recovered: true }, { reference: '' }]) {
    const { source, proof } = canonicalDrillFixture([{ event_id: 1, kind: 'synthetic_drill', reviewed: true, verified: false,
      reference: 'Reviewed synthetic drill: intentional test', ...invalid }]);
    assert.equal(canonicalAlertFixes(source, proof), null);
  }
});

test('only verified_fixed records count, with the fixes that closed them', () => {
  const fixes = summarizeAlertFixes(groups, rows);
  assert.deepEqual(fixes, [
    { alertname: 'Tournament.atomic_finish_refused', total: 2, verified: 2, fixes: ['#9570 d5e322b9', '#9580 107f9cc0'] },
    { alertname: 'TableStoppedDealing', total: 2, verified: 0, fixes: [] },
  ]);
});

test('the email shows one line per alert type and says when no fix is verified', () => {
  const it = { rule: 'critical_alert_rising', severity: 'critical', status: 'in_progress', title: 't', fixes: summarizeAlertFixes(groups, rows) };
  const lines = alertFixLines(it);
  assert.equal(lines[0], 'Tournament.atomic_finish_refused: 2 of 2 verified fixed (Fix: #9570 d5e322b9; #9580 107f9cc0)');
  assert.equal(lines[1], 'TableStoppedDealing: 0 of 2 verified fixed (no verified fix yet)');
  const html = attentionHtml({ attention: [it], attention_status: {} });
  assert.match(html, /0 of 2 verified fixed \(no verified fix yet\)/);
  assert.deepEqual(alertFixLines({ title: 'no groups' }), []);
});

test('multi-fix references render in full without mid-quote truncation (2026-11-25 VercelDeploymentFailed regression)', () => {
  const it = {
    rule: 'critical_alert_rising',
    severity: 'critical',
    status: 'fixed',
    title: '1 critical alert type is new this week or doubled: VercelDeploymentFailed (2, 0 the day before)',
    resolution: '2 of 2 linked original alert records are resolved or reviewed; historical daily counts are retained.',
    fixes: [{
      alertname: 'VercelDeploymentFailed',
      total: 2,
      verified: 2,
      fixes: [
        'Smarter-Poker-World-Hub#3011 (merged 2026-11-25T23:13Z, aca9e106)',
        'Smarter-Poker-World-Hub aca9e1063f "fix(wire): isolate emailImageProxy to getServerSideProps" (23:13Z)',
      ],
    }],
  };
  const [line] = alertFixLines(it);
  assert.ok(line.includes('"fix(wire): isolate emailImageProxy to getServerSideProps" (23:13Z)'), line);
  assert.equal((line.match(/"/g) || []).length % 2, 0, 'quotes must remain balanced');
  assert.equal((line.match(/\(/g) || []).length, (line.match(/\)/g) || []).length, 'parens must remain balanced');
});

test('overlong fix lists and resolutions clip on clean boundaries with balanced quotes and parens', () => {
  const many = [
    'Smarter-Poker-World-Hub#3011 (merged 2026-11-25T23:13Z, aca9e106)',
    'Smarter-Poker-World-Hub aca9e1063f "fix(wire): isolate emailImageProxy to getServerSideProps" (23:13Z)',
    'Smarter-Poker-World-Hub#3099 (merged 2026-11-26T01:00Z, deadbeef) "second very long commit message describing additional bundle isolation checks"',
  ];
  const formatted = formatFixList(many, 190);
  assert.ok(formatted.endsWith('; and 1 more'), formatted);
  assert.equal((formatted.match(/"/g) || []).length % 2, 0);

  const singleLong = 'Smarter-Poker-World-Hub aca9e1063f "fix(wire): isolate emailImageProxy to getServerSideProps in wire edition page for Webpack build" (23:13Z)';
  const clipped = cleanClip(singleLong, 80);
  assert.ok(clipped.length <= 83, clipped);
  assert.equal((clipped.match(/"/g) || []).length % 2, 0, clipped);
  assert.equal((clipped.match(/\(/g) || []).length, (clipped.match(/\)/g) || []).length, clipped);

  const text = buildText({
    day: '2026-11-25',
    day_label: 'Wednesday, Nov 25',
    metrics: {},
    attention: [{ rule: 'deploy_failed', severity: 'warning', status: 'fixed', title: '1 engine deploy attempt did not ship', resolution: `${singleLong} ${singleLong}` }],
    attention_status: { fixed: 1, in_progress: 0, not_picked_up: 0, tracked: 0 },
  });
  const resLine = text.split('\n').find((l) => l.includes('1 engine deploy attempt did not ship'));
  assert.ok(resLine && resLine.includes('...'), resLine);
  assert.equal((resLine.match(/"/g) || []).length % 2, 0, resLine);
});

test('pushAttention initializes and synchronizes attention_status even when absent', () => {
  const digest = { attention: [] };
  pushAttention(digest, { rule: 'tour_sources_stale', severity: 'warning', status: 'not_picked_up', title: 'stale' });
  pushAttention(digest, { rule: 'free_buy_funding_off', severity: 'critical', status: 'tracked', title: 'funding' });
  assert.equal(digest.attention.length, 2);
  assert.deepEqual(digest.attention_status, { fixed: 0, in_progress: 0, recovered: 0, not_picked_up: 1, tracked: 1 });
});

// SQL groups alert records by incident. Four recovered records can produce one recovered item.
test('a recovered digest item stays open and both email formats retain the recovery evidence', () => {
  const digest = {
    day: '2026-12-07', metrics: {},
    attention: [{ title: 'Reviewed alert', status: 'fixed' }],
    attention_status: { fixed: 1, in_progress: 0, not_picked_up: 0, tracked: 0 },
  };
  const resolution = '4 recovered on their own, cause not yet verified fixed';
  pushAttention(digest, { title: 'Critical host and scraper alerts', status: 'recovered', resolution });
  assert.equal(digest.attention_status.recovered, 1);
  assert.equal(digest.attention_status.not_picked_up, 0);
  const html = attentionHtml(digest);
  assert.match(html, /1 recovered without an open investigation, 0 not yet picked up/);
  for (const rendered of [html, buildText(digest)]) {
    const recovered = rendered.indexOf('Recovered (Fix Unverified)');
    assert.ok(recovered > rendered.indexOf('Still Open (1)'));
    assert.ok(rendered.indexOf('Resolved / Verified (1)') > recovered);
    assert.ok(rendered.includes(resolution));
    assert.ok(!rendered.includes('Not Yet Picked Up'));
  }
});
