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
 * An instant GitHub did not give is "n/m", never zero. A change still being built is
 * counted as "not live yet" and left out of the medians.
 *
 * Reads only. About one GraphQL point for 40 changes. Exit 3: could not tell.
 * Club Arena has the same command: `node scripts/push-to-live.mjs --daily` there.
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const PAGE = 40;
export const QUERY = `query($after:String){repository(owner:"Smarter-Poker",name:"Smarter-Poker-World-Hub"){
ref(qualifiedName:"refs/heads/main"){target{...on Commit{history(first:${PAGE},after:$after){pageInfo{hasNextPage endCursor}nodes{
oid committedDate deployments(last:10){nodes{environment statuses(last:10){nodes{state createdAt}}}}
associatedPullRequests(first:1){nodes{number title mergedAt commits(last:1){nodes{commit{
checkSuites(first:60){nodes{createdAt checkRuns(first:30){nodes{conclusion completedAt}}}}}}}}}}}}}}}}`;

const time = (value) => (value ? Date.parse(value) : NaN);
const minutes = (from, to) => (Number.isFinite(from) && Number.isFinite(to) ? Math.max(0, (to - from) / 60_000) : null);

/** GitHub's newest-first history of main, as one row for each merged pull request. */
export function changes(history) {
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
    const suites = pull.commits?.nodes?.[0]?.commit?.checkSuites?.nodes ?? [];
    const finished = Math.min(...suites.map((suite) => time(suite.createdAt)).filter(Number.isFinite));
    const ends = suites
      .flatMap((suite) => suite.checkRuns?.nodes ?? [])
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
    };
  });
}

function read(days) {
  const from = Date.now() - days * 86_400_000;
  const env = { ...process.env };
  const history = [];
  let after = null;
  for (let page = 0; page < 60; page += 1) {
    const args = ['api', 'graphql', '-f', `query=${QUERY}`, ...(after ? ['-f', `after=${after}`] : [])];
    const found = JSON.parse(execFileSync('gh', args, { env, encoding: 'utf8', maxBuffer: 1 << 28 })).data.repository.ref.target.history;
    history.push(...found.nodes);
    if (!found.pageInfo.hasNextPage || time(found.nodes.at(-1).committedDate) < from) break;
    after = found.pageInfo.endCursor;
  }
  return changes(history).filter((row) => time(row.merged) >= from);
}

const cell = (value) => (value === null ? 'n/m' : value.toFixed(1)).padStart(10);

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
    console.log(`${'change'.padEnd(8)}${heads.map((head) => head.padStart(10)).join('')}  title (minutes)`);
    for (const row of rows) console.log(`#${String(row.number).padEnd(7)}${heads.map((head) => cell(row[head])).join('')}  ${row.title.slice(0, 70)}`);
    return;
  }
  console.log(`${'day (Central)'.padEnd(14)}${'changes'.padStart(8)}${heads.map((head) => head.padStart(10)).join('')}${'slowest'.padStart(10)}  (median minutes)`);
  for (const day of byDay(rows))
    console.log(`${day.day.padEnd(14)}${String(day.changes).padStart(8)}${heads.map((head) => cell(day[head])).join('')}${cell(day.slowest)}${day.notLive ? `  ${day.notLive} not live yet` : ''}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
