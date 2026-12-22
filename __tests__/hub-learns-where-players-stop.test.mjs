import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { navigationReport } from '../src/lib/admin/hubNavigation.mjs';
import { hubStuckRows, isHubStuckDay, loadHubStuck } from '../src/lib/dailyDigest/hubStuck.mjs';
import { buildHtml, buildText } from '../src/lib/dailyDigest/render.mjs';
import { TOUR_STEPS, validCount } from '../src/lib/hub/navigationCounts.mjs';

const host = readFileSync(new URL('../public/first-table/host.js', import.meta.url), 'utf8');
const kebab = name => name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());

test('every step of the tour has a name in the report, and nothing else is accepted', () => {
  const lines = vm.runInNewContext('(' + host.match(/const voiceLines = (\{[\s\S]*?\n  \});/)[1] + ')');
  assert.deepEqual(Object.keys(lines).map(kebab).sort(), Object.keys(TOUR_STEPS).sort());
  for (const end of ['done', 'skip', 'left']) assert.equal(validCount('tour', 'choose-cash', end), true);
  for (const [target, end] of [['choose-cash', 'card'], ['toString', 'done'], ['x', 'skip'], [undefined, 'left']]) assert.equal(validCount('tour', target, end), false);
});

test('only a new player is counted, once, and only when they allow it', () => {
  assert.match(host, /show\(owner, club, signal, onClose, lesson, Boolean\(claim\) && !lesson\)/);
  assert.match(host, /let counted = !firstVisit;/);
  assert.match(host, /if \(counted \|\| !line\) return;\s*counted = true;/);
  assert.match(host, /globalPrivacyControl === true \|\| navigator\.doNotTrack === '1'/);
  assert.match(host, /if \(n >= steps\.length\) \{\s*finish\(true\);/);
  assert.match(host, /get\('#skip'\)\.onclick = \(\) => finish\(\);/);
});

test('what the tour really sends is what the server accepts, one time per visit', () => {
  const code = host.match(/let counted = !firstVisit;\s*(function countEnd\(how\) \{[\s\S]*?\n    \})/)[1];
  const ends = [...host.matchAll(/countEnd\('(\w+)'\)/g)].map(match => match[1]);
  assert.deepEqual([...new Set(ends)], ['left']);
  assert.match(host, /countEnd\(done === true \? 'done' : 'skip'\)/);
  const run = (how, navigator = {}, firstVisit = true) => {
    const sent = [];
    vm.runInNewContext(`let counted = !firstVisit; ${code}; countEnd(how); countEnd(how);`, {
      firstVisit, how, line: 'chooseCash', Blob: class { constructor(parts) { this.body = parts.join(''); } },
      navigator: { ...navigator, sendBeacon: (url, blob) => sent.push([url, JSON.parse(blob.body)]) },
    });
    return sent;
  };
  for (const how of ['left', 'done', 'skip']) {
    const sent = run(how);
    assert.equal(sent.length, 1);
    const [url, { kind, target, source }] = sent[0];
    assert.equal(url, '/api/hub/navigation');
    assert.equal(target, 'choose-cash');
    assert.equal(validCount(kind, target, source), true);
  }
  assert.deepEqual([run('done', { doNotTrack: '1' }), run('done', { globalPrivacyControl: true }), run('done', {}, false)], [[], [], []]);
});

const rows = [
  { kind: 'tour', target: 'watch', source: 'done', total: 40 }, { kind: 'tour', target: 'choose-cash', source: 'skip', total: 9 },
  { kind: 'tour', target: 'choose-cash', source: 'left', total: 3 }, { kind: 'none', target: 'search', source: 'search', total: 7 },
  { kind: 'trouble', target: 'cannot-find', source: 'help', total: 20 }, { kind: 'explain', target: 'bankroll-manager', source: 'explain', total: 5 },
  { kind: 'explain', target: 'trivia', source: 'explain', total: 4 }, { kind: 'explain', target: 'news', source: 'explain', total: 1 },
];

test('the report separates finishing the tour from the step where it was left', () => {
  assert.deepEqual(navigationReport(rows).tour, { finished: 40, left: [{ name: 'Tap Cash Games', count: 12 }] });
});

function database(answer) {
  const asked = [];
  const query = table => { const q = new Proxy({}, { get: (_, name) => name === 'then'
    ? (ok, no) => Promise.resolve(answer[table]).then(ok, no) : (...args) => { asked.push([table, name, ...args]); return q; } }); return q; };
  return { asked, from: query };
}

test('Monday’s digest carries the five biggest, for the seven days that just ended', async () => {
  assert.equal(isHubStuckDay('2026-12-27'), true);
  for (const day of ['2026-12-26', '2026-12-28', 'x', null]) assert.equal(isHubStuckDay(day), false);
  assert.equal(await loadHubStuck(null, '2026-12-28'), null);
  const db = database({ hub_navigation_daily: { data: rows }, hub_looking_for: { data: [{ words: 'spin <b>wheel</b>' }] } });
  const week = await loadHubStuck(db, '2026-12-27');
  assert.deepEqual(db.asked.filter(call => ['gte', 'lte'].includes(call[1]) && call[0] === 'hub_navigation_daily').map(call => call[3]), ['2026-12-21', '2026-12-27']);
  assert.deepEqual(week.stuck.map(row => [row.what, row.count]), [['I Cannot Find A Feature', 20], ['Left The First Tour At Tap Cash Games', 12],
    ['Searches That Found Nothing', 7], ['What Is Bankroll Manager?', 5], ['What Is Trivia?', 4]]);
  const digest = { day: '2026-12-27', metrics: {}, attention: [], hub_stuck: week };
  const html = buildHtml(digest, {});
  assert.match(html, /Where Players Got Stuck This Week/);
  assert.match(html, /spin &lt;b&gt;wheel/);
  assert.match(html, /Nothing needs your attention\./);
  assert.match(buildText(digest, {}), /WHERE PLAYERS GOT STUCK THIS WEEK\nI Cannot Find A Feature: 20/);
  assert.doesNotMatch(buildHtml({ ...digest, hub_stuck: null }, {}), /Got Stuck/);
});

test('an unreadable week says so instead of saying nobody was stuck', async () => {
  const down = database({ hub_navigation_daily: { error: { message: 'boom' } }, hub_looking_for: { data: [] } });
  assert.deepEqual(await loadHubStuck(down, '2026-12-27'), { error: 'boom' });
  assert.equal(hubStuckRows({ hub_stuck: { error: 'boom' } })[0][1], 'Unavailable');
  assert.equal(hubStuckRows({ hub_stuck: { stuck: [], notes: [] } })[0][0], 'Nothing Reported');
  assert.deepEqual(hubStuckRows({}), []);
});
