#!/usr/bin/env node
/**
 * HOW LONG FROM "FINISHED" UNTIL PLAYERS HAVE IT, DAY BY DAY (2026-12-26).
 *
 *   node scripts/push-to-live.mjs            # the last 7 days, one line per day
 *   node scripts/push-to-live.mjs --days 14
 *   node scripts/push-to-live.mjs --list     # every change of the last day
 *
 * Every instant is one GitHub already keeps, so nothing has to run on a timer to
 * collect them and any past day can be asked for:
 *   finished    the last commit of the pull request reached GitHub (its first check began)
 *   testing     until the last check that passed before the merge ended
 *   waiting     from then until the merge
 *   publishing  from the merge until the first production build that holds it was live
 *   first try   the share of pull requests that passed on their first answer: the first push
 *               on which a required check failed, or on which every one of them passed. A
 *               push replaced by a newer one before either is not a try.
 *   failed runs pushes on which a required check failed, and under the table the checks
 *               that failed most: fix those first. A failure that somebody ran again on
 *               the same commit until it passed is not seen: GitHub keeps the last result.
 * An instant GitHub did not give is "n/m", never zero. A change still being built is
 * counted as "not live yet" and left out of the medians.
 *
 * Reads only. One request for 20 changes, and one for the list of required checks.
 * Exit 3: could not tell.
 * Club Arena has the same command: `node scripts/push-to-live.mjs --daily` there.
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const PAGE = 20;
const PUSHES = 15; // the first pushes of a pull request that are read
export const QUERY = `query($after:String){repository(owner:"Smarter-Poker",name:"Smarter-Poker-World-Hub"){
ref(qualifiedName:"refs/heads/main"){target{...on Commit{history(first:${PAGE},after:$after){pageInfo{hasNextPage endCursor}nodes{
oid committedDate deployments(last:10){nodes{environment statuses(last:10){nodes{state createdAt}}}}
associatedPullRequests(first:1){nodes{number title mergedAt tries:commits(first:${PUSHES}){nodes{commit{
statusCheckRollup{contexts(first:100){nodes{...on CheckRun{name conclusion}}}}}}}commits(last:1){nodes{commit{
checkSuites(first:1){nodes{createdAt}}
statusCheckRollup{contexts(first:100){nodes{...on CheckRun{conclusion completedAt}}}}}}}}}}}}}}}}`;

const time = (value) => (value ? Date.parse(value) : NaN);
const minutes = (from, to) => (Number.isFinite(from) && Number.isFinite(to) ? Math.max(0, (to - from) / 60_000) : null);

const PASSED = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);
const FAILED = new Set(['FAILURE', 'TIMED_OUT', 'STARTUP_FAILURE', 'ACTION_REQUIRED']);
/**
 * These only add up their parts, and the part is the answer. When a newer push stops a run,
 * its parts are cancelled and the sum still says FAILURE: nothing failed, it was replaced.
 */
const ADDS_UP = new Map([['Required browser gates', 'Browser: '], ['Pre-Deploy Safety Checks', 'Safety: ']]);

/** What the required checks said, push by push, oldest first. */
export function tries(commits, required) {
  let firstTry = null;
  let failedRuns = 0;
  const failedChecks = [];
  for (const { commit } of commits ?? []) {
    const runs = (commit.statusCheckRollup?.contexts?.nodes ?? []).filter((run) => run.name);
    const failures = runs.filter((run) => FAILED.has(run.conclusion));
    const replaced = ({ name }) => ADDS_UP.has(name) && !failures.some((run) => run.name.startsWith(ADDS_UP.get(name)));
    const answers = new Map(runs.map((run) => [run.name, FAILED.has(run.conclusion) && replaced(run) ? 'CANCELLED' : run.conclusion]));
    const asked = required.map((name) => answers.get(name));
    const failed = asked.some((conclusion) => FAILED.has(conclusion));
    if (failed) {
      failedRuns += 1;
      failedChecks.push(...failures.filter((run) => !ADDS_UP.has(run.name)).map((run) => run.name));
    }
    if (firstTry === null && (failed || (asked.length && asked.every((conclusion) => PASSED.has(conclusion))))) firstTry = !failed;
  }
  return { firstTry, failedRuns, failedChecks };
}

/** GitHub's newest-first history of main, as one row for each merged pull request. */
export function changes(history, required = []) {
  const rows = [];
  let live = NaN; // when the newest build seen so far went live: a later build holds every earlier commit
  for (const commit of history) {
    for (const { environment, statuses } of commit.deployments?.nodes ?? []) {
      if (!/^Production\b/.test(environment ?? '')) continue;
      for (const { state, createdAt } of statuses?.nodes ?? [])
        if (state === 'SUCCESS') live = Math.min(Number.isFinite(live) ? live : Infinity, time(createdAt));
    }
    const pull = commit.associatedPullRequests?.nodes?.[0];
    if (!pull?.mergedAt) continue;
    const merged = time(pull.mergedAt);
    const head = pull.commits?.nodes?.[0]?.commit;
    const finished = time(head?.checkSuites?.nodes?.[0]?.createdAt);
    const ends = (head?.statusCheckRollup?.contexts?.nodes ?? [])
      .filter((run) => run.conclusion === 'SUCCESS')
      .map((run) => time(run.completedAt))
      .filter((end) => end <= merged);
    const tested = ends.length ? Math.max(...ends) : NaN;
    rows.push({
      number: pull.number,
      title: pull.title,
      merged: pull.mergedAt,
      testing: minutes(finished, tested),
      waiting: minutes(tested, merged),
      publishing: minutes(merged, live),
      total: minutes(finished, live),
      ...tries(pull.tries?.nodes, required),
    });
  }
  return rows;
}

export function median(values) {
  const known = values.filter((value) => value !== null).sort((a, b) => a - b);
  if (!known.length) return null;
  const middle = known.length >> 1;
  return known.length % 2 ? known[middle] : (known[middle - 1] + known[middle]) / 2;
}

const share = (answers) => {
  const known = answers.filter((answer) => answer !== null);
  return known.length ? known.filter(Boolean).length / known.length : null;
};

/** The checks that failed on most pushes, the worst first. */
export function mostFailed(rows, count = 5) {
  const times = new Map();
  for (const name of rows.flatMap((row) => row.failedChecks)) times.set(name, (times.get(name) ?? 0) + 1);
  return [...times].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, count);
}

export const centralDay = (instant) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(instant));

export function byDay(rows) {
  const days = new Map();
  for (const row of rows) days.set(centralDay(row.merged), [...(days.get(centralDay(row.merged)) ?? []), row]);
  return [...days].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, all]) => {
    const live = all.filter((row) => row.publishing !== null);
    return {
      day,
      changes: all.length,
      notLive: all.length - live.length,
      ...Object.fromEntries(['testing', 'waiting', 'publishing', 'total'].map((key) => [key, median(live.map((row) => row[key]))])),
      slowest: live.length ? Math.max(...live.map((row) => row.total ?? 0)) : null,
      firstTry: share(all.map((row) => row.firstTry)),
      failedRuns: all.reduce((sum, row) => sum + row.failedRuns, 0),
    };
  });
}

function read(days) {
  const from = Date.now() - days * 86_400_000;
  const env = { ...process.env };
  const gh = (args) => JSON.parse(execFileSync('gh', args, { env, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }));
  const required = gh(['api', 'repos/Smarter-Poker/Smarter-Poker-World-Hub/rules/branches/main'])
    .filter((rule) => rule.type === 'required_status_checks')
    .flatMap((rule) => rule.parameters.required_status_checks.map((check) => check.context));
  const history = [];
  let after = null;
  for (let page = 0; page < 60; page += 1) {
    const args = ['api', 'graphql', '-f', `query=${QUERY}`, ...(after ? ['-f', `after=${after}`] : [])];
    const found = gh(args).data.repository.ref.target.history;
    history.push(...found.nodes);
    if (!found.pageInfo.hasNextPage || time(found.nodes.at(-1).committedDate) < from) break;
    after = found.pageInfo.endCursor;
  }
  return changes(history, required).filter((row) => time(row.merged) >= from);
}

const cell = (value) => (value === null ? 'n/m' : value.toFixed(1)).padStart(12);

function main(argv) {
  const list = argv.includes('--list');
  const days = list ? 1 : Number(argv[argv.indexOf('--days') + 1]) || 7;
  let rows;
  try {
    rows = read(days);
  } catch (error) {
    console.error(`Could not tell: GitHub did not answer (${String(error.stderr || error.message).split('\n')[0]}).`);
    process.exit(3);
  }
  const heads = ['testing', 'waiting', 'publishing', 'total'];
  if (list) {
    console.log(`${'change'.padEnd(8)}${heads.map((head) => head.padStart(12)).join('')}  title (minutes)`);
    for (const row of rows) console.log(`#${String(row.number).padEnd(7)}${heads.map((head) => cell(row[head])).join('')}  ${row.title.slice(0, 70)}`);
    return;
  }
  console.log(`${'day (Central)'.padEnd(14)}${'changes'.padStart(8)}${heads.map((head) => head.padStart(12)).join('')}${'slowest'.padStart(12)}${'first try'.padStart(11)}${'failed runs'.padStart(13)}  (median minutes)`);
  for (const day of byDay(rows))
    console.log(`${day.day.padEnd(14)}${String(day.changes).padStart(8)}${heads.map((head) => cell(day[head])).join('')}${cell(day.slowest)}${(day.firstTry === null ? 'n/m' : `${Math.round(day.firstTry * 100)}%`).padStart(11)}${String(day.failedRuns).padStart(13)}${day.notLive ? `  ${day.notLive} not live yet` : ''}`);
  const worst = mostFailed(rows);
  if (worst.length) console.log(`\nFailed most, in pushes:`);
  for (const [name, times] of worst) console.log(`${String(times).padStart(4)}  ${name}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
