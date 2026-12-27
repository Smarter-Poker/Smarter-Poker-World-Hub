// How long a finished change takes to reach players, from instants GitHub keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { byDay, changes, median, mostFailed, QUERY, tries } from '../scripts/push-to-live.mjs';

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

const push = (conclusions) => ({ commit: { statusCheckRollup: { contexts: { nodes: [...Object.entries(conclusions).map(([name, conclusion]) => ({ name, conclusion })), {}] } } } });
const REQUIRED = ['Unit', 'Required browser gates'];

test('a first try is the first push that got an answer', () => {
  const green = push({ Unit: 'SUCCESS', 'Required browser gates': 'SUCCESS', 'Not required': 'FAILURE' });
  const replaced = push({ Unit: 'SUCCESS', 'Required browser gates': 'CANCELLED' });
  // #4905: a newer push cancelled the parts, and the job that adds them up said FAILURE.
  const stopped = push({ Unit: 'SUCCESS', 'Browser: footer position': 'CANCELLED', 'Required browser gates': 'FAILURE' });
  const red = push({ Unit: 'SUCCESS', 'Browser: footer position': 'FAILURE', 'Required browser gates': 'FAILURE' });
  assert.deepEqual(tries([{ commit: {} }, replaced, stopped, green], REQUIRED), { firstTry: true, failedRuns: 0, failedChecks: [] });
  assert.deepEqual(tries([red, green], REQUIRED), { firstTry: false, failedRuns: 1, failedChecks: ['Browser: footer position'] }, 'the part is named, not the job that adds the parts up');
  const cutShort = push({ Unit: 'FAILURE', 'Required browser gates': 'CANCELLED' });
  assert.deepEqual(tries([cutShort, green], REQUIRED), { firstTry: false, failedRuns: 1, failedChecks: ['Unit'] }, 'pushing again before the rest finished does not undo a failure');
});

test('what cannot be told is not a pass', () => {
  assert.equal(tries([push({ Unit: 'SUCCESS' })], REQUIRED).firstTry, null, 'a required check that never reported');
  assert.equal(tries([push({ Unit: 'SUCCESS' })], []).firstTry, null, 'no list of required checks');
  assert.equal(tries(undefined, REQUIRED).firstTry, null);
});

test('a day counts its first tries, and the worst checks come first', () => {
  const change = (number, pushes) => {
    const row = commit({ number, finished: at('18:00'), tested: at('18:10'), merged: at('18:12'), live: at('18:20') });
    row.associatedPullRequests.nodes[0].tries = { nodes: pushes };
    return row;
  };
  const green = push({ Unit: 'SUCCESS', 'Required browser gates': 'SUCCESS' });
  const red = (name) => push({ Unit: 'SUCCESS', [`Browser: ${name}`]: 'FAILURE', 'Required browser gates': 'FAILURE' });
  const rows = changes([change(1, [green]), change(2, [red('B'), red('B'), green]), change(3, [red('A'), green]), change(4, [])], REQUIRED);
  const [day] = byDay(rows);
  assert.deepEqual([day.firstTry, day.failedRuns], [1 / 3, 3], 'the change with no answer is left out');
  assert.deepEqual(mostFailed(rows), [['Browser: B', 2], ['Browser: A', 1]]);
  assert.match(QUERY, /tries:commits\(first:15\)/);
});
