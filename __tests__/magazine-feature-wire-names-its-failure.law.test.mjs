// Alert 462783 (2026-12-22): the magazine's daily refresh failed with "github
// Smarter-Poker/Smarter-Poker-Club-Arena: http 422; feature wire writer answered 400".
// GitHub refuses a search for a repository's old name, and the writer's own reason
// was thrown away.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_WIRE_REPOS, callWriter, fetchMergedPullRequests, runFeatureWire } from '../src/lib/magazine/featureWire.mjs';
import { ORG, REPOS as REPOSITORIES } from '../src/lib/security/providerAccountWatch.mjs';

const answer = (status, body) => ({ ok: status < 400, status, json: async () => body });
const write = (res) => callWriter({ system: 's', user: 'u', apiKey: 'k', fetchImpl: async () => res });

test('the feature wire searches every repository under its current name', async () => {
    const names = FEATURE_WIRE_REPOS.map((r) => `${r.owner}/${r.repo}`);
    assert.ok(names.includes(`${ORG}/Smarter-Poker-Club-Arena`));
    for (const name of names) assert.ok(REPOSITORIES.includes(name), `${name} is not a watched repository name`);

    // GitHub's rule: a search for a name that is not current is refused with 422.
    const fetchImpl = async (url) => {
        const q = new URL(url).searchParams.get('q');
        return REPOSITORIES.some((n) => q.startsWith(`repo:${n} `)) ? answer(200, { items: [] }) : answer(422, {});
    };
    const errors = [];
    for (const r of FEATURE_WIRE_REPOS) await fetchMergedPullRequests({ ...r, sinceDay: '2026-12-20', fetchImpl, errors });
    assert.deepEqual(errors, []);
    await fetchMergedPullRequests({ owner: 'Smarter-Poker', repo: 'Smarter-Poker-Club-Arena', key: 'x', sinceDay: '2026-12-20', fetchImpl, errors });
    assert.deepEqual(errors, ['github Smarter-Poker/Smarter-Poker-Club-Arena: http 422']);
});

test('a refused writer call carries the provider reason', async () => {
    const refusal = { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low.' } };
    await assert.rejects(write(answer(400, refusal)),
        { message: 'feature wire writer answered 400 (invalid_request_error: Your credit balance is too low.)' });
    await assert.rejects(write(answer(400, { error: { type: 't', message: 'x'.repeat(900) } })), (e) => e.message.length < 160);
    // No reason, an unreadable body and no answer still report the status.
    await assert.rejects(write(answer(500, {})), { message: 'feature wire writer answered 500' });
    await assert.rejects(write({ ok: false, status: 502, json: async () => { throw new Error('html'); } }),
        { message: 'feature wire writer answered 502' });
    await assert.rejects(write(null), { message: 'feature wire writer answered 0' });
});

test('the reason reaches the run summary the alert is built from', async () => {
    const pr = { number: 7, title: 'Add a hand replayer to the club lobby', body: '', user: { login: 'a' },
        labels: [], pull_request: { merged_at: '2026-12-22T10:00:00Z' } };
    const fetchImpl = async (url) => {
        if (url.includes('/search/issues')) return answer(200, { items: url.includes('World-Hub') ? [pr] : [] });
        if (url.includes('/files')) return answer(200, [{ filename: 'pages/hub/index.js' }]);
        return answer(400, { error: { type: 'invalid_request_error', message: 'Your credit balance is too low.' } });
    };
    const rows = { select: () => rows, eq: () => rows, in: () => rows, limit: async () => ({ data: [] }) };
    const out = await runFeatureWire({ from: () => rows }, { now: new Date('2026-12-22T23:20:00Z'), apiKey: 'k', fetchImpl });
    assert.deepEqual(out.errors, ['feature wire writer answered 400 (invalid_request_error: Your credit balance is too low.)']);
});
