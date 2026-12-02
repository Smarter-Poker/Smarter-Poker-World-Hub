import test from 'node:test';
import assert from 'node:assert/strict';
import { attentionHtml, buildText } from '../src/lib/dailyDigest/render.mjs';

test('attentionHtml and buildText separate still-open items ahead of resolved/verified items', () => {
    const digest = {
        day: '2026-12-01',
        day_label: 'Monday, Dec 1',
        metrics: {},
        attention: [
            { rule: 'deploy_failed', severity: 'warning', status: 'fixed', title: '1 engine deploy attempt did not ship', resolution: 'Retried cleanly' },
            { rule: 'tour_sources_stale', severity: 'warning', status: 'not_picked_up', title: '1 tour schedule source stale' },
        ],
        attention_status: { fixed: 1, in_progress: 0, not_picked_up: 1, tracked: 0 },
    };
    const html = attentionHtml(digest);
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
    const digest = {
        day: '2026-12-01',
        day_label: 'Monday, Dec 1',
        metrics: {},
        attention: [
            { rule: 'drift_past_deadline', severity: 'warning', status: 'fixed', title: '3 drift incidents resolved', resolution: '3 of 3 verified resolved' },
        ],
        attention_status: { fixed: 1, in_progress: 0, not_picked_up: 0, tracked: 0 },
    };
    const html = attentionHtml(digest);
    assert.ok(html.includes('Needs Your Attention (1)'));
    assert.ok(html.includes('Resolved / Verified (1)'));
    assert.ok(html.includes('background:#0d1a12'));
    assert.ok(!html.includes('Still Open'));
});
