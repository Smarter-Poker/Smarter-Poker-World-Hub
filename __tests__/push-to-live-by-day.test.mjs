// How long a finished change takes to reach players, from instants GitHub keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { byDay, changes, median, QUERY } from '../scripts/push-to-live.mjs';

const at = (clock, day = '26') => `2026-12-${day}T${clock}:00Z`;
const commit = ({ number, finished, tested, merged, live }) => ({
  deployments: { nodes: live ? [{ environment: 'Production', statuses: { nodes: [{ state: 'IN_PROGRESS', createdAt: merged }, { state: 'SUCCESS', createdAt: live }, { state: 'INACTIVE', createdAt: at('23:59') }] } }] : [] },
  associatedPullRequests: { nodes: [{ number, title: `change ${number}`, mergedAt: merged, commits: { nodes: [{ commit: {
    checkSuites: { nodes: [{ createdAt: finished }] },
    statusCheckRollup: { contexts: { nodes: [
      { conclusion: 'SUCCESS', completedAt: tested },
      { conclusion: 'FAILURE', completedAt: merged },
      { conclusion: 'SUCCESS', completedAt: at('22:30') },
      {},
    ] } },
  } }] } }] },
});

test('each stage runs from one instant to the next', () => {
  const [row] = changes([commit({ number: 1, finished: at('18:00'), tested: at('18:12'), merged: at('18:15'), live: at('18:25') })]);
  assert.deepEqual([row.testing, row.waiting, row.publishing, row.total], [12, 3, 10, 25]);
});

test('a change whose own build was skipped is live with the next build that holds it', () => {
  const rows = changes([
    commit({ number: 3, finished: at('18:20'), tested: at('18:29'), merged: at('18:30') }),
    commit({ number: 2, finished: at('18:10'), tested: at('18:19'), merged: at('18:20'), live: at('18:40') }),
    commit({ number: 1, finished: at('18:00'), tested: at('18:09'), merged: at('18:10') }),
  ]);
  assert.deepEqual(rows.map((row) => row.publishing), [null, 20, 30], 'newest first; the newest is not live yet');
});

test('a day is a Central day, and what is not live yet is counted apart', () => {
  const days = byDay(changes([
    commit({ number: 2, finished: at('07:00'), tested: at('07:10'), merged: at('07:10') }),
    commit({ number: 1, finished: at('05:00'), tested: at('05:10'), merged: at('05:10'), live: at('05:20') }),
  ]));
  assert.deepEqual(days.map((day) => [day.day, day.changes, day.notLive, day.total]), [['2026-12-25', 1, 0, 20], ['2026-12-26', 1, 1, null]]);
});

test('an instant GitHub did not give is never zero', () => {
  const row = commit({ number: 1, finished: at('18:00'), tested: null, merged: at('18:15'), live: at('18:25') });
  assert.equal(changes([row])[0].testing, null);
  assert.equal(median([null, null]), null);
  assert.equal(median([4, null, 2]), 3);
  assert.doesNotMatch(QUERY, /mutation/);
});
