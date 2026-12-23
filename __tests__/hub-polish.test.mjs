import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HUB_DESTINATIONS } from '../src/lib/hub/navigation.mjs';
import { JOIN_CLUB_REMINDER, reminderHours, runJoinClubReminder } from '../src/lib/hub/joinClubReminder.mjs';
import { applySiteDisplay, followSiteDisplay } from '../src/lib/hub/siteDisplay.mjs';
import { DISPLAY_CHANGED } from '../src/lib/hub/display.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('every feature has a picture of its own: its card, or an icon', () => {
  const icons = new Set([...read('src/world/components/FeatureIcon.jsx').match(/FEATURE_ICONS = \{([\s\S]*?)\n\};/)[1].matchAll(/(?:^|[\s,])'?([a-z][a-z-]*)'?: [A-Z]/g)].map(match => match[1]));
  const cards = new Set([...read('src/orbs/manifest/registry.ts').matchAll(/\bid: '([a-z-]+)'/g)].map(match => match[1]));
  const missing = HUB_DESTINATIONS.map(item => item.id).filter(id => !icons.has(id) && !cards.has(id));
  assert.deepEqual(missing, []);
  assert.deepEqual([...icons].filter(id => cards.has(id) || !HUB_DESTINATIONS.some(item => item.id === id)), []);
});

test('display choices reach every page and go away when they are turned off', () => {
  const root = { dataset: {} };
  applySiteDisplay({ text: 'largest', contrast: true, still: true }, root);
  assert.deepEqual(root.dataset, { spText: 'largest', spContrast: 'on', spStill: 'on' });
  applySiteDisplay({ text: 'normal', contrast: false, still: false }, root);
  assert.deepEqual(root.dataset, {});
  const saved = { value: JSON.stringify({ text: 'large' }) };
  const browser = Object.assign(new EventTarget(), { localStorage: { getItem: () => saved.value }, document: { documentElement: root } });
  const stop = followSiteDisplay(browser);
  assert.equal(root.dataset.spText, 'large');
  saved.value = JSON.stringify({ contrast: true });
  browser.dispatchEvent(new Event(DISPLAY_CHANGED));
  assert.deepEqual(root.dataset, { spContrast: 'on' });
  stop();
  saved.value = 'null';
  browser.dispatchEvent(new Event('storage'));
  assert.deepEqual(root.dataset, { spContrast: 'on' });
  assert.match(read('src/components/ui/SiteSearch.jsx'), /useEffect\(\(\) => followSiteDisplay\(\), \[\]\)/);
  const added = [];
  const page = { getElementById: () => added[0] ?? null, createElement: () => ({}), head: { append: style => added.push(style) } };
  applySiteDisplay({ text: 'normal' }, { dataset: {}, ownerDocument: page });
  assert.equal(added.length, 0, 'nobody loads styles they did not ask for');
  for (let i = 0; i < 2; i++) applySiteDisplay({ text: 'large' }, { dataset: {}, ownerDocument: page });
  assert.equal(added.length, 1);
  assert.match(added[0].textContent, /text-size-adjust: 112%/);
});

function database({ profiles, members = [], reminded = [], fail }) {
  const saved = [];
  const asked = {};
  const from = table => {
    const filters = {};
    const answer = () => {
      if (fail === table) return { error: { message: 'down' } };
      if (table === 'profiles') return { data: profiles.filter(row => row.created_at >= filters.gte && row.created_at < filters.lt) };
      return { data: (table === 'club_members' ? members : reminded).filter(id => filters.in.includes(id)).map(user_id => ({ user_id })) };
    };
    const query = { select: () => query, order: () => query, limit: () => query,
      gte: (_, value) => (filters.gte = value, query), lt: (_, value) => (filters.lt = value, query), in: (_, value) => (filters.in = value, query),
      eq: (column, value) => (asked[column] = value, query), insert: async row => { saved.push(row); return {}; },
      then: (ok, no) => Promise.resolve(answer()).then(ok, no) };
    return query;
  };
  return { from, saved, asked };
}
const now = Date.parse('2026-12-22T18:00:00Z');
const joined = days => new Date(now - days * 86_400_000).toISOString();
const person = (id, days = 3.5, more = {}) => ({ id, username: id, email: id + '@gmail.com', is_horse: false, created_at: joined(days), ...more });

test('only a real player, on day three, with no club, is reminded, and only once', async () => {
  const db = database({
    profiles: [person('new'), person('early', 2.9), person('late', 4.1), person('member'), person('told'), person('horse', 3.5, { is_horse: true }), person('probe', 3.5, { email: 'x@probe.smarter.poker' })],
    members: ['member'], reminded: ['told'],
  });
  assert.deepEqual(await runJoinClubReminder(db, { now }), { checked: 3, clubless: 2, sent: 1, failed: 0 });
  assert.equal(db.asked.type, JOIN_CLUB_REMINDER);
  assert.equal(db.saved.length, 1);
  assert.equal(db.saved[0].user_id, 'new');
  assert.equal(db.saved[0].action_url, '/hub/club-arena/clubs-list?join=true');
  for (const word of (db.saved[0].title + ' ' + db.saved[0].message).split(/\s+/)) assert.match(word, /^[A-Z]/);
});

test('if membership or earlier reminders cannot be read, nobody is messaged', async () => {
  for (const fail of ['profiles', 'club_members', 'notifications']) {
    const db = database({ profiles: [person('new')], fail });
    await assert.rejects(runJoinClubReminder(db, { now }), /down/);
    assert.deepEqual(db.saved, []);
  }
  const many = database({ profiles: Array.from({ length: 60 }, (_, index) => person('p' + index)) });
  assert.equal((await runJoinClubReminder(many, { now, limit: 40 })).sent, 40);
});

test('the reminder never reaches a phone at night, in winter or summer', async () => {
  const at = text => Date.parse(text);
  for (const night of ['2026-12-23T09:17:00Z', '2026-12-23T15:59:00Z', '2026-12-24T02:00:00Z', '2026-07-02T01:00:00Z']) {
    assert.equal(reminderHours(at(night)), false, night);
    const db = database({ profiles: [person('new')], fail: 'profiles' });
    assert.deepEqual(await runJoinClubReminder(db, { now: at(night) }), { waiting: 'daytime' });
    assert.deepEqual(db.saved, []);
  }
  for (const day of ['2026-12-23T16:00:00Z', '2026-12-24T01:59:00Z', '2026-07-02T00:59:00Z', '2026-07-01T15:00:00Z']) assert.equal(reminderHours(at(day)), true, day);
});

// Owner, 2026-12-22: the directory's buttons, categories, steps and panels were
// flat hairline boxes beside chrome-framed search and result rows.
test('the Hub and its directory keep the painted chrome frame, never a flat box', () => {
  const blocks = path => [...read(path).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => [match[1].trim(), match[2]]);
  const framed = {
    'src/world/components/HubDirectory.module.css': ['.top button,\n.none > button', '.directory .box input', '.chips button', '.row', '.checklist', '.task', '.task div button'],
    'src/world/components/HubPanels.module.css': ['.panel, .trouble', '.choices button', '.looking', '.looking input', '.looking button', '.sent'],
    'src/world/HubTools.module.css': ['.search,\n.explore', '.views::before', ".views button[aria-pressed='true']"],
    'src/world/HubCardNavigation.module.css': ['.arrow'],
    'src/world/HubCardGrid.module.css': ['.plain'],
  };
  for (const [path, selectors] of Object.entries(framed)) {
    for (const selector of selectors) {
      const rules = blocks(path).filter(([name]) => name === selector).map(([, body]) => body).join('\n');
      assert.match(rules, /border-image: url\('\/images\/smarterdesign\/chrome-[a-z0-9-]+\.webp'\)/, path + ' ' + selector);
    }
  }
});
