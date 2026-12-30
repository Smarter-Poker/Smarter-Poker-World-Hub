// Host tools say only what the game really shows (2026-12-30).
//
// An audit found tools that invented figures (page views copied from the
// roster, two made-up tables), judged no-shows without reading a check-in,
// reported success for a print window that never opened and saves the server
// refused, or ended in a preview nothing could use. Each test drives the real
// component. HG_SOURCE_REF=origin/main shows the component tests failing on
// the code before the fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, mount, sourceOf, world } from './helpers/home-game-screen.mjs';
import { nightFloor } from '../src/lib/home-games/nightRoster.mjs';
import { computeFairMultiTableMove, findNoShowCandidates, buildPrintableKitHtml } from '../src/lib/home-games/phase5Upgrades.mjs';
import { applyScheduleDraft, mentionsTournament, readScheduleText, winningOption } from '../src/lib/home-games/scheduleDraft.mjs';
import { loadSetup, saveSetup, supplyListText, supplyPlan } from '../src/lib/home-games/hostSupplies.mjs';
import { houseRulesPatch, houseRulesSaved } from '../src/lib/home-games/hostSettings.mjs';

const TOOLS = 'src/components/home-games/GameNightPhase3Tools.jsx';
const HOUR = 3600000;
const at = (offset) => new Date(Date.now() + offset).toISOString();
const seat = (number, name, more = {}) => ({ seat: number, name, status: 'seated', guest: false, ...more });
const table = (number, seats, status = 'running') => ({ id: 't' + number, number, capacity: 9, status, seats });
const members = [
  { id: 'm-a', user_id: 'a', status: 'approved', profiles: { display_name: 'Avery' } },
  { id: 'm-b', user_id: 'b', status: 'approved', profiles: { display_name: 'Blair' } },
  { id: 'm-c', user_id: 'c', status: 'approved', profiles: { display_name: 'Casey' } },
];
const policy = { group_id: 'room', waitlist_priority_mode: 'regulars_first', noshow_grace_minutes: 20, rules_version: 3,
  rules_summary: 'Be Kind', subhost_scopes: ['checkin'] };

async function tools({ board, answers = {}, props = {}, open } = {}) {
  const base = {
    hg_waitlist_offer: { ok: true, can_manage: true, offers: [], waitlist: [{ user_id: 'x', name: 'Xan' }, { user_id: 'c', name: 'Casey' }],
      confirmed: [{ user_id: 'a', name: 'Avery', is_confirmed: true, bringing_guests: 1 }, { user_id: 'b', name: 'Blair', is_confirmed: true, bringing_guests: 0 }] },
    hg_group_policy: policy, hg_board: board, hg_potluck_manage: { ok: true, items: [] }, hg_subhost_handoff: { ok: true, active_subhosts: [] },
    hg_guest_sponsor_manage: { guests: [{ id: 'g1', guest_name: 'Sam', status: 'active' }] }, hg_subhost_audit_log: { entries: [] },
    hg_member_private_note: { ok: true, notes: [{ member_user_id: 'c', vip_regular: true, note: 'secret' }] },
    hg_waitlist_cascade_sweep: { expired_count: 1 },
  };
  const env = world({ server: (request) => {
    const given = answers[request.rpc];
    const own = typeof given === 'function' ? given(request) : given;
    return own || { status: 200, body: base[request.rpc] ?? {} };
  } });
  env.window.open = open || (() => null);
  const Tools = load(TOOLS, env, { clipboard: { safeCopyToClipboard: async () => true } }).default;
  const game = { id: 'night', title: 'Friday', scheduled_date: '2031-01-03', start_time: '19:00:00', status: 'in_progress', stakes: '$1/$2', game_type: 'nlhe' };
  const view = await mount(Tools, { gameId: 'night', groupId: 'room', userId: 'host', game, canManage: true, members, events: [],
    board: '/hub/home-games/friday-club', row: { game: 'night', staff: true, games: [game], counts: {}, zone: 'America/Chicago' }, ...props }, env);
  return { env, view, click: (label) => view.do(() => view.button(label).props.onClick()) };
}
const refused = { status: 403, body: { error: 'FORBIDDEN' } };

test('no figure is presented as page views, follows or a funnel', async () => {
  const { view } = await tools();
  try { assert.doesNotMatch(view.text(), /Funnel|Views|% Fill/); } finally { await view.close(); }
});

test('no-shows come from real check-ins and the server start, and exclude guests, late and unapproved players', async () => {
  const board = { events: [{ id: 'night', starts: at(-HOUR), tables: [table(1, [
    seat(1, 'Avery', { status: 'reserved', arrival: at(-HOUR) }), seat(2, 'Guest', { status: 'reserved', guest: true }),
    seat(3, 'Dana', { status: 'reserved', late: at(HOUR) }), seat(4, 'Eli'), seat(5, 'Fran', { status: 'reserved' }),
  ])], unassigned: [{ member: 'm-b', name: 'Blair', here: false }, { member: 'm-c', name: 'Casey', here: false }] }] };
  const { view, click } = await tools({ board });
  try {
    await click('Check No-Shows');
    assert.match(view.text(), /2 Not Checked In: Fran, Blair\./);
    assert.doesNotMatch(view.text(), /Not Checked In:[^.]*(Avery|Guest|Dana|Eli|Casey)/);
  } finally { await view.close(); }
  // Before the grace period ends nobody is a no-show.
  board.events[0].starts = at(-HOUR / 12);
  const early = await tools({ board });
  try {
    await early.click('Check No-Shows');
    assert.match(early.view.text(), /No-Shows Can Be Checked 20 Minutes After The Start/);
  } finally { await early.view.close(); }
});

test('a start without an offset is never read on the device clock', () => {
  const now = Date.parse('2031-01-04T06:00:00Z');
  assert.deepEqual(findNoShowCandidates([{ name: 'A' }], '2031-01-03T19:00:00', 20, now), []);
  assert.equal(findNoShowCandidates([{ name: 'A' }], '2031-01-04T01:00:00+00:00', 20, now).length, 1);
});

test('an unreadable lineup is an error, and a co-host is told who could not be checked', async () => {
  const lost = await tools({ answers: { hg_board: refused } });
  try {
    await lost.click('Check No-Shows');
    assert.match(lost.view.text(), /Could Not Read Live Check-Ins/);
  } finally { await lost.view.close(); }
  const { complete } = nightFloor({ events: [{ id: 'g', starts: at(0), tables: [], unassigned: null }] }, 'g');
  assert.equal(complete, false);
});

test('balancing uses the running tables, never a roster cut in half', async () => {
  const one = await tools({ board: { events: [{ id: 'night', starts: at(0), tables: [table(1, [seat(1, 'Avery')]), table(2, [], 'open_for_rsvp')] }] } });
  try {
    await one.click('Fair Table Balance');
    assert.match(one.view.text(), /Needs Two Running Tables With Seated Players\. Running Now: 1/);
  } finally { await one.view.close(); }
  const board = { events: [{ id: 'night', starts: at(0), tables: [table(1, [seat(1, 'Avery'), seat(4, 'Blair'), seat(8, 'Casey')]), table(2, [seat(2, 'Dana')])] }] };
  const two = await tools({ board });
  try {
    await two.click('Fair Table Balance');
    assert.match(two.view.text(), /Move One Player From Table 1 \(3 Seated\) To Table 2 \(1 Seated\)\. Choose The Player Due The Big Blind Next/);
    const button = two.view.root.findByProps({ 'aria-label': 'Button Seat At The Fuller Table' });
    await two.view.do(() => button.props.onChange({ target: { value: '3' } }));
    await two.click('Fair Table Balance');
    assert.match(two.view.text(), /Move Blair From Table 1/);
  } finally { await two.view.close(); }
  assert.equal(computeFairMultiTableMove([{ id: 1, players: [{}, {}, {}] }, { id: 2, players: [] }]).player, null, 'no button seat, no named player');
});

test('the kit is printed or the host is told it was not', async () => {
  const blocked = await tools();
  try {
    await blocked.click('Print Game-Night Kit');
    assert.match(blocked.view.text(), /Could Not Open The Print Window/);
    assert.doesNotMatch(blocked.view.text(), /Print Window Opened|Opened Printable/);
  } finally { await blocked.view.close(); }
  const written = []; let printed = 0; const asked = [];
  // A browser answers null whenever noopener is asked for.
  const open = (...args) => { asked.push(args); return /noopener|noreferrer/.test(args[2] || '') ? null
    : { document: { write: (html) => written.push(html), close() {} }, focus() {}, print() { printed += 1; } }; };
  const ok = await tools({ open });
  try {
    await ok.click('Print Game-Night Kit');
    assert.equal(printed, 1);
    assert.match(written[0], /https:\/\/smarter\.poker\/hg\/friday-club/);
    assert.equal(ok.view.root.findAll((n) => n.type === 'a' && /^webcal:/.test(n.props.href || ''))[0].props.href,
      'webcal://smarter.poker/api/public/home-games/friday-club/calendar.ics');
  } finally { await ok.view.close(); }
  const code = await tools({ open, props: { board: '/home-game/ABC123' } });
  try {
    await code.click('Print Game-Night Kit');
    assert.match(written[1], /https:\/\/smarter\.poker\/home-game\/ABC123/);
    assert.doesNotMatch(code.view.text(), /Subscribe Calendar Feed/);
  } finally { await code.view.close(); }
  assert.doesNotMatch(buildPrintableKitHtml({ groupName: 'Room' }), /https?:/, 'no link is better than one that checks nobody in');
});

test('JARVIS and Clone Next Week open the schedule form with a draft', async () => {
  const drafts = [];
  const { view, click } = await tools({ props: { onScheduleDraft: (draft) => drafts.push(draft),
    events: [{ id: 'night', max_players: 8, min_players: 5, buyin_min: 100, special_rules: 'No Straddles' }] } });
  try {
    await view.do(() => view.root.findByProps({ 'aria-label': 'Game To Draft' }).props.onChange({ target: { value: 'Friday 7pm PLO' } }));
    await view.do(() => view.root.findAll((n) => n.type === 'button' && [].concat(n.props.children).join('').trim() === 'Draft')[0].props.onClick());
    assert.equal(drafts[0].text, 'Friday 7pm PLO');
    await click('Clone Next Week');
    assert.deepEqual({ ...drafts[1].fields }, { title: 'Friday', scheduled_date: '2031-01-10', scheduled_time: '19:00', end_time: '', game_type: 'nlhe', stakes: '$1/$2',
      max_players: 8, min_players: 5, buyin_min: 100, buyin_max: '', food_drinks: '', allow_guests: false, guest_limit: 1, notes: 'No Straddles' });
    assert.match(view.text(), /Nothing Is Saved Until You Schedule/);
    await click('Try Dry-Run');
    await click('Clone Next Week');
    assert.equal(drafts.length, 2, 'the sandbox never opens a form that saves for real');
  } finally { await view.close(); }
});

test('the schedule form is filled once from a draft and keeps later typing', async () => {
  const env = world({ server: () => ({ status: 200, body: { templates: {} } }) });
  const Modal = load('src/components/home-games/manage/ScheduleEventModal.jsx', env, {
    plannerRpc: { planner: async () => ({ templates: {} }) },
    pnmToday: await import('../src/lib/poker-near-me/pnmToday.mjs'), requests: { makeIdemKey: () => 'key' },
  }).default;
  const React = (await import('react')).default;
  let set;
  function Page() {
    const [state, setState] = React.useState({ isOpen: true, initialDraft: { source: 'Poll Winner', text: '2031-01-10 8pm $2/$5 PLO' } });
    set = (next) => setState((old) => ({ ...old, ...next }));
    return React.createElement(Modal, { ...state, onClose() {}, group: { id: 'room', state: 'IL', timezone: 'America/Chicago', max_players: 9, default_stakes: '$1/$2' }, events: [] });
  }
  const view = await mount(Page, {}, env);
  const field = (id) => view.root.findByProps({ id });
  try {
    assert.equal(field('schedule-home-game-date').props.value, '2031-01-10');
    assert.equal(field('schedule-home-game-time').props.value, '20:00');
    assert.equal(field('schedule-home-game-stakes').props.value, '$2/$5');
    assert.match(view.text(), /Poll Winner · 2031-01-10 8pm/);
    assert.equal(env.requests.filter((r) => r.method === 'POST').length, 0, 'a draft never saves itself');
    await view.do(() => field('schedule-home-game-stakes').props.onChange({ target: { value: '$5/$5' } }));
    await view.do(() => set({ isOpen: false }));
    await view.do(() => set({ isOpen: true }));
    assert.equal(field('schedule-home-game-stakes').props.value, '$5/$5');
  } finally { await view.close(); }
});

test('schedule text: stated details only, dates are not stakes, and a poll needs one clear winner', () => {
  const today = '2026-12-30';
  assert.deepEqual(readScheduleText('Jan 9 at 7:30 PM', today), { scheduled_date: '2027-01-09', scheduled_time: '19:30' });
  assert.deepEqual(readScheduleText('1/2 or later', today), {});
  assert.deepEqual(readScheduleText('Tomorrow 12am 1/2 NLH', today), { scheduled_date: '2026-12-31', scheduled_time: '00:00', stakes: '1/2', game_type: 'nlhe' });
  assert.deepEqual(applyScheduleDraft({ stakes: '$1/$2', min_players: 6, max_players: 9 }, { text: '4 seats' }, today), { stakes: '$1/$2', min_players: 4, max_players: 4 });
  assert.equal(mentionsTournament('Friday Tourney'), true);
  assert.equal(winningOption({ options: [{ label: 'Fri', votes: 3 }, { label: 'Sat', votes: 1 }] }).label, 'Fri');
  assert.equal(winningOption({ options: [{ label: 'Fri', votes: 2 }, { label: 'Sat', votes: 2 }] }), null);
  assert.equal(winningOption({ options: [{ label: 'Fri', votes: 0 }] }), null);
});

test('the suggested waitlist order uses the real VIP flags', async () => {
  const { view } = await tools();
  try { assert.match(view.text(), /#1 Casey \(Regular\) \| #2 Xan/); } finally { await view.close(); }
});

test('every refused change says so and claims nothing', async () => {
  const writes = ({ args }) => (['read', 'list'].includes(args.p_action) ? null : refused);
  const { view, click, env } = await tools({ answers: { hg_group_policy: writes, hg_waitlist_cascade_sweep: refused, hg_guest_sponsor_manage: writes,
    hg_potluck_manage: writes, hg_subhost_handoff: writes } });
  try {
    await click('Save Policy');
    assert.match(view.text(), /Policy Not Saved/);
    await click('Sweep Expired');
    assert.match(view.text(), /Expired Offers Were Not Swept/);
    await click('Check In');
    assert.match(view.text(), /Guest Not Updated/);
    assert.ok(!env.requests.some((r) => r.args?.p_action === 'record'), 'a refused change is not logged as done');
    await view.do(() => view.root.findByProps({ placeholder: 'E.G., Pizza, Ice, Extra Chip Set' }).props.onChange({ target: { value: 'Ice' } }));
    await click('Add Item');
    assert.match(view.text(), /Item Not Added/);
    await view.do(() => view.root.findAllByType('select')[0].props.onChange({ target: { value: 'a' } }));
    await click('Delegate Tonight');
    assert.match(view.text(), /Sub-Host Access Was Not Granted/);
    assert.ok(view.root.findAllByProps({ role: 'alert' }).length);
  } finally { await view.close(); }
});

test('a policy that could not be read is never overwritten with defaults, and a save keeps sub-host scopes', async () => {
  const unread = await tools({ answers: { hg_group_policy: refused } });
  try {
    await unread.click('Save Policy');
    assert.ok(!unread.env.requests.some((r) => r.args?.p_action === 'update'));
    assert.match(unread.view.text(), /Could Not Read The Saved Policy/);
  } finally { await unread.view.close(); }
  const { view, env, click } = await tools();
  try {
    await click('Save Policy');
    const sent = env.requests.find((r) => r.args?.p_action === 'update').args.p_data;
    assert.deepEqual([...sent.subhost_scopes], ['checkin']);
    assert.equal(sent.rules_summary, 'Be Kind');
  } finally { await view.close(); }
});

async function rosterTools(server, props = {}) {
  const env = world({ server });
  const asked = [];
  const Panel = load('src/components/home-games/HostRosterPhase3Tools.jsx', env).default;
  const view = await mount(Panel, { groupId: 'room', isStaff: true, requestAction: (config) => asked.push(config),
    members: [...members, { id: 'm-guest', user_id: null, display_name: 'Roster Guest' }], ...props }, env);
  const pick = (id) => view.do(() => view.root.findAllByType('select')[0].props.onChange({ target: { value: id } }));
  return { env, view, asked, pick };
}
const note = { member_user_id: 'a', note: 'Private Words', tags: ['plo'], vip_regular: true };

test('the member picker shows real names, and removing access asks first and names the person', async () => {
  const { env, view, asked, pick } = await rosterTools(({ rpc }) => ({ status: 200, body: rpc === 'hg_member_private_note' ? { ok: true, notes: [note] }
    : rpc === 'hg_atomic_member_revoke' ? { target_user_id: 'a', offers_revoked: 1 } : { ok: true, requests: [] } }));
  try {
    assert.match(view.text(), /Avery \[VIP\]Blair/);
    assert.doesNotMatch(view.text(), /Roster Guest/);
    await pick('a');
    await view.do(() => view.button('Remove Special Access').props.onClick());
    assert.ok(!env.requests.some((r) => r.rpc === 'hg_atomic_member_revoke'), 'nothing happens before the confirmation');
    assert.match(asked[0].title, /Avery/);
    assert.match(asked[0].message, /Seat Offers, Sub-Host Access And Sponsored Guests.*VIP Early Access/);
    await view.do(() => asked[0].action());
    const sent = env.requests.find((r) => r.rpc === 'hg_atomic_member_revoke').args;
    assert.equal(sent.p_target_user, 'a');
    assert.doesNotMatch(JSON.stringify(sent), /Private Words/, 'the private note never reaches the shared activity log');
    assert.match(view.text(), /Special Access Removed For Avery: 1 Seat Offers/);
  } finally { await view.close(); }
});

test('note saves keep saved tags, report a refusal, and wait for the saved notes', async () => {
  let fail = true;
  const { env, view, pick } = await rosterTools(({ rpc, args }) => rpc === 'hg_member_private_note' && args.p_action === 'upsert' && fail ? refused
    : { status: 200, body: { ok: true, notes: [note], requests: [] } });
  const save = () => view.root.findAll((n) => n.type === 'button' && [].concat(n.props.children).join('').trim() === 'Save')[0];
  try {
    await pick('a');
    await view.do(() => save().props.onClick());
    assert.match(view.text(), /Note Not Saved/);
    assert.deepEqual([...env.requests.find((r) => r.args?.p_action === 'upsert').args.p_data.tags], ['plo']);
    fail = false;
    await view.do(() => save().props.onClick());
    assert.match(view.text(), /Saved Private Host Note/);
  } finally { await view.close(); }
  const unread = await rosterTools(({ rpc }) => (rpc === 'hg_member_private_note' ? refused : { status: 200, body: { ok: true, requests: [] } }));
  try {
    await unread.pick('a');
    assert.match(unread.view.text(), /Could Not Read Private Notes/);
    assert.equal(unread.view.root.findAll((n) => n.type === 'button' && [].concat(n.props.children).join('').trim() === 'Save')[0].props.disabled, true);
  } finally { await unread.view.close(); }
});

test('pasted names go to the working roster importer, and the dead season preview is gone', async () => {
  const sent = [];
  const { view } = await rosterTools(() => ({ status: 200, body: { ok: true, notes: [], requests: [] } }), { onImportNames: (text) => sent.push(text) });
  try {
    await view.do(() => view.root.findByProps({ 'aria-label': 'Names To Import' }).props.onChange({ target: { value: '- Jordan, PLO\nAlex' } }));
    await view.do(() => view.button('Review In Roster Importer').props.onClick());
    assert.deepEqual(sent, ['Jordan\nAlex']);
    assert.doesNotMatch(view.text(), /Season Standings|Ready For Invites/);
  } finally { await view.close(); }
  const env = world({ server: () => ({ status: 200, body: { people: [], zone: 'America/Chicago', added: 2, skipped: 0 } }) });
  const Roster = load('src/components/home-games/HomeRoster.jsx', env, { rosterImport: await import('../src/components/home-games/rosterImport.mjs') }).default;
  const roster = await mount(Roster, { groupId: 'room', pasted: { text: 'Jordan\nAlex' } }, env);
  try {
    const panel = roster.root.findAllByType('details')[0];
    const node = { open: true };
    await roster.do(() => panel.props.onToggle({ target: node, currentTarget: node }));
    assert.equal(roster.root.findAllByType('textarea')[0].props.value, 'Jordan\nAlex');
    await roster.do(() => roster.button('Preview Names').props.onClick());
    await roster.do(() => roster.button('Add ').props.onClick());
    assert.equal(env.requests.find((r) => r.args?.p_action === 'import').args.p_data.people.length, 2);
  } finally { await roster.close(); }
});

test('a replacement seat link opens the seat on the page it points to', async () => {
  const env = world({ server: () => ({ status: 200, body: { ok: true, swaps: [] } }) });
  let copied = '';
  const Panel = load('src/components/home-games/SeatSwapAndRollCall.jsx', env, { clipboard: { safeCopyToClipboard: async (text) => { copied = text; return true; } } }).default;
  env.navigator.clipboard = { writeText: async (text) => { copied = text; } };
  const view = await mount(Panel, { game: { id: 'night', tables: [] }, own: { mine: 'r' }, groupId: 'room' }, env);
  try {
    await view.do(() => view.button('Suggest A Replacement').props.onClick());
    const { eventId } = load('src/lib/home-games/alertRsvpIntent.mjs', env).readAlertRsvpIntent(new URL(copied).search) || {};
    assert.equal(eventId, 'night');
    assert.equal(new URL(copied).hash, '#lineup');
  } finally { await view.close(); }
  assert.match(sourceOf('pages/hub/commander/home-games/[id].js'), /router\.replace\(`[^`]*\?lineupEvent=\$\{encodeURIComponent\(oldSeatLink\)\}#lineup`\)/, 'links already shared still work');
});

test('house rules save every sibling setting under the revision that was read', async () => {
  const group = { id: 'room', updated_at: 'v1', settings: { home_calendar_v1: { anchor: '2027-01-01' }, other: 1, house_rules: { roll_call_hours: 0 } } };
  const rules = { roll_call_hours: 24 };
  assert.deepEqual(houseRulesPatch(group, rules), { expected_updated_at: 'v1', settings: { home_calendar_v1: { anchor: '2027-01-01' }, other: 1, house_rules: rules } });
  assert.equal(houseRulesPatch({ id: 'room', updated_at: 'v1' }, rules), null, 'unread settings are never replaced');
  assert.equal(houseRulesPatch({ ...group, updated_at: null }, rules), null);
  const saved = { success: true, group: { ...group, updated_at: 'v2', settings: { house_rules: rules } } };
  assert.equal(houseRulesSaved(saved, group, rules), true);
  assert.equal(houseRulesSaved({ ...saved, group: { ...saved.group, updated_at: 'v1' } }, group, rules), false, 'an unchanged revision saved nothing');
  assert.equal(houseRulesSaved({ success: true, group }, group, rules), false);
  assert.equal(houseRulesSaved(null, group, rules), false);

  const env = world();
  const Editor = load('src/components/home-games/HouseRulesPanel.jsx', env).default;
  let answer = false; const sent = [];
  const view = await mount(Editor, { value: {}, onSave: async (next) => { sent.push(next); return answer; } }, env);
  try {
    await view.do(() => view.root.findAllByType('select')[1].props.onChange({ target: { value: '24' } }));
    assert.equal(sent.length, 0, 'one save for all edits, not one per keystroke');
    await view.do(() => view.button('Save House Rules').props.onClick());
    assert.match(view.text(), /House Rules Not Saved/);
    assert.equal(view.root.findAllByType('select')[1].props.value, 24, 'the choice is kept for another try');
    answer = true;
    await view.do(() => view.button('Save House Rules').props.onClick());
    assert.match(view.text(), /House Rules Saved/);
  } finally { await view.close(); }
  assert.doesNotMatch(sourceOf('src/components/home-games/HouseRulesPanel.jsx'), /supabase/, 'no direct table write from the editor');
  assert.match(sourceOf('src/components/home-games/manage/SettingsTab.jsx'), /patchGroup\(token,patch\)/);
});

test('the host console offers Polls and schedules the winning choice', async () => {
  const night = { staff: true, people: [], upcoming: [], history: [], posts: [], polls: [
    { id: 'p', question: 'Next Game?', is_closed: true, options: [{ id: '1', label: 'Friday 7pm', votes: 4 }, { id: '2', label: 'Saturday', votes: 1 }] },
    { id: 'q', question: 'Tied?', options: [{ id: '3', label: 'NLH', votes: 1 }, { id: '4', label: 'PLO', votes: 1 }] }] };
  const env = world({ server: () => ({ status: 200, body: night }) });
  const drafts = [];
  const Community = load('src/components/home-games/HomeCommunity.jsx', env).default;
  const view = await mount(Community, { groupId: 'room', userId: 'host', manage: true, onScheduleDraft: (draft) => drafts.push(draft) }, env);
  try {
    await view.do(() => view.button('Polls').props.onClick());
    assert.match(view.text(), /Create Poll/);
    assert.equal(view.root.findAll((n) => n.type === 'button' && /Schedule This/.test([].concat(n.props.children).join(''))).length, 1);
    await view.do(() => view.button('Schedule This').props.onClick());
    assert.deepEqual({ ...drafts[0] }, { source: 'Poll Winner', text: 'Friday 7pm' });
  } finally { await view.close(); }
});

test('drafts reach the schedule form from every place that offers them', () => {
  const page = sourceOf('pages/hub/commander/home-games/[id]/manage.js');
  assert.equal(page.match(/onScheduleDraft=\{draftSchedule\}/g).length, 2);
  assert.match(page, /initialDraft=\{scheduleDraft\}/);
  assert.match(sourceOf('src/components/home-games/GameDesk.jsx'), /<GameNightPhase3Tools [^>]*onScheduleDraft=\{onScheduleDraft\}/);
  assert.match(sourceOf('src/components/home-games/manage/MembersTab.jsx'), /onScheduleDraft=\{onScheduleDraft\}/);
});

test('the setup checklist is kept per account and game, and a blocked store never breaks it', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  assert.equal(saveSetup('host', 'g1', { done: ['Count Chairs'], players: 8 }, storage), true);
  assert.deepEqual(loadSetup('host', 'g1', storage), { done: ['Count Chairs'], players: 8 });
  assert.deepEqual(loadSetup('host', 'g2', storage), { done: [], players: null });
  assert.deepEqual(loadSetup('other', 'g1', storage), { done: [], players: null });
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(saveSetup('host', 'g1', {}, blocked), false);
  assert.deepEqual(loadSetup('host', 'g1', blocked), { done: [], players: null });
});

test('the planner keeps ticked tasks after a remount and shows quantities', async () => {
  const data = new Map();
  const row = { staff: true, active: true, games: [{ id: 'g1', title: 'Friday', scheduled_date: '2031-01-03', status: 'scheduled' }], messages: [], helpers: [], links: [], visits: 0 };
  const env = world({ server: () => ({ status: 200, body: row }) });
  env.window.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const Planner = load('src/components/home-games/HomePlanner.jsx', env).default;
  const open = () => mount(Planner, { groupId: 'room', initialGame: 'g1' }, env);
  const first = await open();
  const box = (view) => view.root.findAll((n) => n.type === 'input' && n.props.type === 'checkbox')[0];
  await first.do(() => box(first).props.onChange({ target: { checked: true } }));
  await first.close();
  const second = await open();
  try {
    assert.equal(box(second).props.checked, true);
    await second.do(() => second.root.findByProps({ inputMode: 'numeric' }).props.onChange({ target: { value: '10' } }));
    assert.match(second.text(), /12 · Chairs, Including Two Spares/);
    assert.match(second.text(), /5 · Card Decks/);
  } finally { await second.close(); }
});

test('supply quantities scale by player count and refuse impossible ones', () => {
  const nine = supplyPlan(9), ten = supplyPlan(10);
  assert.equal(nine.tables, 1); assert.equal(ten.tables, 2);
  const of = (plan, name) => [...plan.equipment, ...plan.shopping].find(([item]) => item.startsWith(name))[1];
  assert.equal(of(nine, 'Card Decks'), 3); assert.equal(of(ten, 'Card Decks'), 5);
  assert.equal(of(nine, 'Poker Chips'), 675); assert.equal(of(nine, 'Large Pizzas'), 4);
  for (const bad of [null, 0, 1, 2.5, 101, 'x']) assert.equal(supplyPlan(bad), null);
  assert.match(supplyListText(nine), /Game Night List For 9 Players[\s\S]*- 11 · Chairs/);
});
