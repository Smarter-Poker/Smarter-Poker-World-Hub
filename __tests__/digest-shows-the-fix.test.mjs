// Which fix closed it (Dan, 2026-11-07): each critical alert type in the
// grouped digest item shows how many of its own records are verified fixed and
// the fix that closed them. A quiet alert is never counted as fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractVerifiedRecovery,
  loadAlertFixes,
  pushAttention,
  summarizeAlertFixes,
  canonicalAlertFixes,
} from '../src/lib/dailyDigest/assemble.mjs';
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

test('extractVerifiedRecovery accepts live-verified deploy twins and rejects unverified or forged twins', () => {
  const sha = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
  const original = {
    id: 500,
    source: 'worldhub.deploy-monitor',
    alertname: 'VercelDeploymentFailed',
    event_key: 'deploy-key-1',
    last_received_at: '2026-12-16T21:00:00.000Z',
  };
  const validTwin = {
    id: 501,
    source: 'worldhub.deploy-monitor',
    alertname: 'VercelDeploymentFailed',
    event_key: 'deploy-key-1:resolved',
    status: 'resolved',
    received_at: '2026-12-16T21:05:00.000Z',
    payload: {
      resolves: 'deploy-key-1',
      verified_recovery: {
        health_verified: true,
        commit_sha: sha,
        deployment_id: 'dpl-1',
        deployment_url: 'https://hub.vercel.app',
        health_status: 'ok',
        health_commit_match: true,
        verified_at: '2026-12-16T21:05:00.000Z',
      },
    },
  };

  const proof = extractVerifiedRecovery(validTwin, original);
  assert.ok(proof);
  assert.equal(proof.commit_sha, sha);
  assert.equal(proof.reference, `verified deploy ${sha}`);

  // Reject unverified / forged shapes fail-closed.
  const invalidTwins = [
    { ...validTwin, payload: { ...validTwin.payload, verified_recovery: { ...validTwin.payload.verified_recovery, health_verified: false } } },
    { ...validTwin, payload: { ...validTwin.payload, verified_recovery: { ...validTwin.payload.verified_recovery, health_verified: 'true' } } },
    { ...validTwin, payload: { ...validTwin.payload, verified_recovery: { ...validTwin.payload.verified_recovery, commit_sha: '' } } },
    { ...validTwin, payload: { ...validTwin.payload, verified_recovery: { ...validTwin.payload.verified_recovery, commit_sha: 'not-a-sha' } } },
    { ...validTwin, payload: { ...validTwin.payload, verified_recovery: { ...validTwin.payload.verified_recovery, health_commit_match: false } } },
    { ...validTwin, payload: { ...validTwin.payload, verified_recovery: { ...validTwin.payload.verified_recovery, health_status: 'degraded' } } },
    { ...validTwin, payload: { ...validTwin.payload, resolves: 'other-key' } },
    { ...validTwin, source: 'other.source' },
    { ...validTwin, alertname: 'OtherAlert' },
    { ...validTwin, status: 'firing' },
    { ...validTwin, payload: { ...validTwin.payload, verified_recovery: { ...validTwin.payload.verified_recovery, verified_at: '2026-12-16T20:59:00.000Z' } } },
  ];
  for (const bad of invalidTwins) {
    assert.equal(extractVerifiedRecovery(bad, original), null);
  }
});

test('dailyDigest distinguishes verified deploy recovery proofs from unverified self-recoveries without mutating operational_alert_events', async () => {
  const sha = 'deadbeef1234567890abcdef1234567890abcdef';
  const origVerified = {
    id: 601,
    source: 'worldhub.deploy-monitor',
    alertname: 'VercelDeploymentFailed',
    event_key: 'key-verified',
    status: 'firing',
    investigation_status: 'new',
    investigation: {},
    received_at: '2026-12-16T20:00:00.000Z',
    last_received_at: '2026-12-16T20:00:00.000Z',
  };
  const origUnverified = {
    id: 602,
    source: 'worldhub.deploy-monitor',
    alertname: 'VercelDeploymentFailed',
    event_key: 'key-unverified',
    status: 'firing',
    investigation_status: 'new',
    investigation: {},
    received_at: '2026-12-16T20:10:00.000Z',
    last_received_at: '2026-12-16T20:10:00.000Z',
  };
  const twinVerified = {
    id: 701,
    source: 'worldhub.deploy-monitor',
    alertname: 'VercelDeploymentFailed',
    event_key: 'key-verified:resolved',
    status: 'resolved',
    received_at: '2026-12-16T20:05:00.000Z',
    payload: {
      resolves: 'key-verified',
      verified_recovery: {
        health_verified: true,
        commit_sha: sha,
        deployment_id: 'dpl-ok',
        deployment_url: 'https://hub.vercel.app',
        health_status: 'ok',
        health_commit_match: true,
        verified_at: '2026-12-16T20:05:00.000Z',
      },
    },
  };
  const twinUnverified = {
    id: 702,
    source: 'worldhub.deploy-monitor',
    alertname: 'VercelDeploymentFailed',
    event_key: 'key-unverified:resolved',
    status: 'resolved',
    received_at: '2026-12-16T20:15:00.000Z',
    payload: {
      resolves: 'key-unverified',
      verified_recovery: {
        health_verified: false,
        commit_sha: sha,
        deployment_id: 'dpl-unverified',
        health_status: 'unreachable',
        health_commit_match: false,
        verified_at: '2026-12-16T20:15:00.000Z',
      },
    },
  };

  // Read-only Supabase stub: any write method fails the test immediately.
  const makeReadOnlySb = (allRows) => ({
    from(table) {
      assert.equal(table, 'operational_alert_events');
      const forbid = (op) => () => { assert.fail(`loadAlertFixes must never call ${op} on operational_alert_events`); };
      return {
        insert: forbid('insert'),
        update: forbid('update'),
        upsert: forbid('upsert'),
        delete: forbid('delete'),
        select() {
          return {
            in(col, values) {
              const filtered = allRows.filter((r) => values.includes(r[col]));
              return {
                eq(eqCol, eqVal) {
                  return Promise.resolve({ data: filtered.filter((r) => r[eqCol] === eqVal), error: null });
                },
                then(resolve, reject) {
                  return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
                },
              };
            },
          };
        },
      };
    },
  });

  const sb = makeReadOnlySb([origVerified, origUnverified, twinVerified, twinUnverified]);

  // 1. Canonical proof with ONLY live-verified deploy recovery promotes cleanly to fixed with deployed commit SHA.
  const verifiedDigest = {
    day: '2026-12-16',
    metrics: {},
    attention_status: { fixed: 0, in_progress: 0, recovered: 1, not_picked_up: 0, tracked: 0 },
    attention: [{
      rule: 'critical_alert_rising',
      severity: 'critical',
      status: 'recovered',
      title: '1 critical alert type is new this week or doubled: VercelDeploymentFailed (1, 0 the day before)',
      resolution: '0 of 1 linked original alert records are resolved or reviewed; 1 recovered on their own, cause not yet verified fixed; historical daily counts are retained.',
      detail: { source_events: [{ alertname: 'VercelDeploymentFailed', expected_count: 1, event_ids: [601] }] },
      canonical_alert_proof: {
        version: 1,
        linkage_complete: true,
        groups: [{
          alertname: 'VercelDeploymentFailed',
          event_ids: [601],
          total: 1,
          reviewed: 0,
          verified: 0,
          fixes: [],
          proofs: [{
            event_id: 601,
            reviewed: false,
            verified: false,
            kind: null,
            reference: null,
            recovered: true,
            recovery: 'Recovered at Dec 16 02:05 PM Chicago (resolved event 701 from worldhub.deploy-monitor); cause not yet verified fixed',
          }],
        }],
      },
    }],
  };

  await loadAlertFixes(sb, verifiedDigest);
  assert.equal(verifiedDigest.attention[0].status, 'fixed');
  assert.equal(verifiedDigest.attention_status.fixed, 1);
  assert.equal(verifiedDigest.attention_status.recovered, 0);
  assert.deepEqual(verifiedDigest.attention[0].fixes, [{
    alertname: 'VercelDeploymentFailed',
    total: 1,
    verified: 1,
    fixes: [`verified deploy ${sha}`],
  }]);
  for (const rendered of [attentionHtml(verifiedDigest), buildText(verifiedDigest)]) {
    assert.ok(rendered.includes(`verified deploy ${sha}`), rendered);
    assert.ok(!rendered.includes('cause not yet verified fixed'), rendered);
    assert.ok(rendered.includes('Resolved Or Reviewed'), rendered);
  }

  // 2. Unverified self-recovery (health_verified: false) MUST remain open and say "cause not yet verified fixed".
  const unverifiedDigest = {
    day: '2026-12-16',
    metrics: {},
    attention_status: { fixed: 0, in_progress: 0, recovered: 1, not_picked_up: 0, tracked: 0 },
    attention: [{
      rule: 'critical_alert_rising',
      severity: 'critical',
      status: 'recovered',
      title: '1 critical alert type is new this week or doubled: VercelDeploymentFailed (1, 0 the day before)',
      resolution: '0 of 1 linked original alert records are resolved or reviewed; 1 recovered on their own, cause not yet verified fixed; historical daily counts are retained.',
      detail: { source_events: [{ alertname: 'VercelDeploymentFailed', expected_count: 1, event_ids: [602] }] },
      canonical_alert_proof: {
        version: 1,
        linkage_complete: true,
        groups: [{
          alertname: 'VercelDeploymentFailed',
          event_ids: [602],
          total: 1,
          reviewed: 0,
          verified: 0,
          fixes: [],
          proofs: [{
            event_id: 602,
            reviewed: false,
            verified: false,
            kind: null,
            reference: null,
            recovered: true,
            recovery: 'Recovered at Dec 16 02:15 PM Chicago (resolved event 702 from worldhub.deploy-monitor); cause not yet verified fixed',
          }],
        }],
      },
    }],
  };

  await loadAlertFixes(sb, unverifiedDigest);
  assert.equal(unverifiedDigest.attention[0].status, 'recovered');
  assert.equal(unverifiedDigest.attention_status.recovered, 1);
  assert.equal(unverifiedDigest.attention_status.fixed, 0);
  assert.deepEqual(unverifiedDigest.attention[0].fixes, [{
    alertname: 'VercelDeploymentFailed',
    total: 1,
    verified: 0,
    fixes: [],
    recovered: 1,
  }]);
  for (const rendered of [attentionHtml(unverifiedDigest), buildText(unverifiedDigest)]) {
    assert.ok(rendered.includes('Recovered (Fix Unverified)'), rendered);
    assert.ok(rendered.includes('cause not yet verified fixed'), rendered);
    assert.ok(!rendered.includes(`verified deploy ${sha}`), rendered);
  }

  // 3. Mixed cohort via fallback summarizeAlertFixes + loadAlertFixes keeps item open while surfacing the verified SHA.
  const mixedDigest = {
    day: '2026-12-16',
    metrics: {},
    attention_status: { fixed: 0, in_progress: 0, recovered: 1, not_picked_up: 0, tracked: 0 },
    attention: [{
      rule: 'critical_alert_rising',
      severity: 'critical',
      status: 'recovered',
      title: '1 critical alert type is new this week or doubled: VercelDeploymentFailed (2, 0 the day before)',
      resolution: '0 of 2 linked original alert records are resolved or reviewed; 2 recovered on their own, cause not yet verified fixed; historical daily counts are retained.',
      detail: { source_events: [{ alertname: 'VercelDeploymentFailed', expected_count: 2, event_ids: [601, 602] }] },
    }],
  };

  await loadAlertFixes(sb, mixedDigest);
  assert.equal(mixedDigest.attention[0].status, 'recovered');
  assert.deepEqual(mixedDigest.attention[0].fixes, [{
    alertname: 'VercelDeploymentFailed',
    total: 2,
    verified: 1,
    fixes: [`verified deploy ${sha}`],
    recovered: 1,
  }]);
  const [mixedLine] = alertFixLines(mixedDigest.attention[0]);
  assert.equal(
    mixedLine,
    `VercelDeploymentFailed: 1 of 2 verified fixed (Fix: verified deploy ${sha}). 1 of 2 recovered (cause not yet verified fixed)`,
  );
  for (const rendered of [attentionHtml(mixedDigest), buildText(mixedDigest)]) {
    assert.ok(rendered.includes(`verified deploy ${sha}`), rendered);
    assert.ok(rendered.includes('cause not yet verified fixed'), rendered);
    assert.ok(rendered.includes('Recovered (Fix Unverified)'), rendered);
  }
});
