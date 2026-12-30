import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as schedule from '../src/lib/home-games/hostSchedule.mjs';
import { publishPlannedHomeGameTournaments, submitHomeGameOccurrence } from '../src/lib/home-games/tournamentPublication.mjs';
import { setupFields, FIRST_SESSION, nextSetupSession, WIZARD_STEPS, RESULT_STEP, serverDraftFields, chooseDraft, readSetup, writeSetup } from '../src/lib/home-games/createDraft.mjs';

const source = readFileSync(new URL('../pages/hub/commander/home-games/create.js', import.meta.url), 'utf8');
const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const own = 'https://x.supabase.co/storage/v1/object/public/media/social-pages/' + owner + '/logo.png';

test('six named steps, then the result screen', () => {
  assert.deepEqual([...WIZARD_STEPS], ['Name', 'Describe', 'Schedule', 'Privacy', 'Invite', 'Ready']);
  assert.equal(RESULT_STEP, 7);
  for (let step = 1; step <= 6; step++) assert.match(source, new RegExp('\\{step === ' + step + ' && '));
  assert.match(source, /\{step === RESULT_STEP && createdGroup && \(/);
  assert.doesNotMatch(source, /setStep\(4\);\s*\n\s*return;/, 'an unknown creation outcome goes to the result screen, not Privacy');
});

test('a local draft resumes on any of the six steps', () => {
  const store = new Map();
  const local = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  for (const step of [1, 6]) {
    store.clear();
    const raw = writeSetup(local, owner, null, { step, operation: 'operation-0000001', pending: false, fields: { name: 'G' } });
    assert.equal(readSetup(owner, raw).step, step);
  }
  const bad = JSON.stringify({ owner, step: 7, operation: 'operation-0000001', pending: false, savedAt: Date.now(), fields: {} });
  assert.equal(readSetup(owner, bad), null);
});

test('the server draft keeps the description, city and own media, never a street address or foreign media', () => {
  const fields = serverDraftFields({ name: 'G', description: 'Friendly Game', city: 'Chicago', state: 'IL', address: '1 Private Rd',
    zip_code: '60601', approximate_lat: 41.9, profile_photo_url: own, cover_photo_url: 'https://evil.example/x.png' }, owner);
  assert.equal(fields.description, 'Friendly Game');
  assert.equal(fields.city, 'Chicago');
  assert.equal(fields.profile_photo_url, own);
  assert.equal(fields.cover_photo_url, undefined);
  assert.doesNotMatch(JSON.stringify(fields), /Private Rd|60601|approximate/);
  assert.equal(serverDraftFields({ profile_photo_url: own }, 'someone-else').profile_photo_url, undefined);
});

test('the server draft wins only when newer, and never over a pending local creation', () => {
  const server = { step: 3, fields: { name: 'Server' }, saved_at: '2026-12-17T12:00:00Z' };
  const older = { step: 2, fields: { name: 'Local' }, savedAt: Date.parse('2026-12-17T11:00:00Z'), pending: false };
  const newer = { ...older, savedAt: Date.parse('2026-12-17T13:00:00Z') };
  assert.equal(chooseDraft(older, server, owner).source, 'server');
  assert.equal(chooseDraft(older, server, owner).draft.fields.name, 'Server');
  assert.ok(Array.isArray(chooseDraft(null, server, owner).draft.fields.tables), 'server fields are normalised');
  assert.equal(chooseDraft(newer, server, owner).source, 'local');
  assert.equal(chooseDraft({ ...older, pending: true }, server, owner).source, 'local');
  assert.equal(chooseDraft(null, { ...server, step: 9 }, owner), null);
  assert.equal(chooseDraft(null, null), null);
});

test('Ready shows the player preview and the Host Terms, and terms are recorded before the create request', () => {
  const ready = source.slice(source.indexOf('{step === 6 && ('), source.indexOf('{/* An unidentified acknowledgement'));
  assert.match(ready, /\{playerPreview\}/);
  assert.match(ready, /HOST_TERMS\.map\(/);
  assert.match(ready, /HOST_TERMS_AGREEMENT/);
  assert.match(ready, /disabled=\{submitting \|\| uploadingLogo \|\| !formData\.profile_photo_url \|\| !termsAgreed\}/);
  assert.match(ready, />\s*Launch\s*</);
  const submit = source.slice(source.indexOf('async function handleSubmit'));
  const accept = submit.indexOf("await acceptHomeGameTerms(sb, 'host')");
  const post = submit.indexOf("fetch('/api/commander/home-games/groups'");
  assert.ok(accept > 0 && post > accept, 'hg_accept_terms runs before the create request');
  assert.match(submit, /trustCode === 'HOST_TERMS_REQUIRED'\) \{ setTermsAgreed\(false\); setStep\(6\); \}/);
  assert.match(submit, /trustCode === 'LISTING_TEXT_NOT_ALLOWED'\) setStep\(2\)/);
  assert.match(source, /import \{ HOST_TERMS, HOST_TERMS_TITLE, HOST_TERMS_AGREEMENT, acceptHomeGameTerms \} from '\.\.\/\.\.\/\.\.\/\.\.\/src\/lib\/home-games\/terms\.mjs';/);
});

test('the server draft is saved, loaded and cleared through the owner-only RPCs', () => {
  assert.match(source, /supabase\.rpc\('hg_setup_draft_load'\)/);
  assert.match(source, /supabase\.rpc\('hg_setup_draft_save',\s*\{p_draft:\{step,fields:serverDraftFields\(formData,owner\)\}\}\)/);
  const clears = source.match(/clearServerDraft\(\);/g) || [];
  assert.ok(clears.length >= 2, 'cleared after creation and on discard');
  assert.match(source, /storeSetup\('clear'\);\n\s*clearServerDraft\(\);/);
});

test('privacy lives on its own step and the description moved to Describe', () => {
  const privacy = source.slice(source.indexOf('{step === 4 && ('), source.indexOf('{step === 5 && ('));
  assert.match(privacy, /Who Can Join\?/);
  const describe = source.slice(source.indexOf('{step === 2 && ('), source.indexOf('{step === 3 && ('));
  assert.match(describe, /updateField\('description'/);
  assert.match(describe, /Group Logo/);
  const name = source.slice(source.indexOf('{step === 1 && !saved && ('), source.indexOf('{step === 2 && ('));
  assert.doesNotMatch(name, /description|Who Can Join/);
});

test('the form starts over only when a signed-in account leaves, never when the host becomes known', () => {
  const known = nextSetupSession(FIRST_SESSION, 'a');
  assert.deepEqual(known, { owner: 'a', form: FIRST_SESSION.form }, 'signing in keeps the form');
  assert.equal(nextSetupSession(known, 'a'), known);
  assert.equal(nextSetupSession(FIRST_SESSION, undefined), FIRST_SESSION);
  const out = nextSetupSession(known, null);
  assert.notEqual(out.form, known.form, 'signing out starts over');
  assert.notEqual(nextSetupSession(known, 'b').form, known.form, 'another account starts over');
  assert.equal(nextSetupSession(out, 'b').form, out.form);
  assert.match(source, /<SetupWizard key=\{form\} owner=\{owner\}\/>/);
  assert.doesNotMatch(source, /key=\{owner/);
});

const date = '2027-01-04';
const now = Date.parse('2027-01-05T02:30:00Z');
const zone = 'America/Los_Angeles';
const event = { scheduled_date: date, scheduled_time: '19:00', game_type: 'plo', max_players: 6, min_players: 3, allow_guests: true, guest_limit: 1 };
const setup = { state: 'CA', recurring: true, schedule_days: ['monday'], first_date: date, start_time: '19:00' };

test('both setup drafts keep an explicit room zone and still omit private location fields', () => {
  for (const clean of [setupFields, serverDraftFields]) {
    const draft = clean({ timezone: zone, approximate_lat: 0, address: 'Private', zip_code: '90210' });
    assert.equal(draft.timezone, zone);
    assert.doesNotMatch(JSON.stringify(draft), /Private|90210|approximate_lat/);
  }
});

test('setup validates the first occurrence in room time and requires weekly preferences', () => {
  const problem = values => schedule.setupScheduleProblem({ ...setup, ...values }, now);
  assert.equal(problem({}), null);
  assert.match(problem({ timezone: 'America/New_York' }), /future/i);
  assert.match(problem({ timezone: 'Typo/Timezone' }), /zone/i);
  assert.match(problem({ schedule_days: [] }), /day/i);
  assert.match(problem({ first_date: '2027-02-30' }), /date/i);
  assert.equal(problem({ recurring: false, schedule_days: [], first_date: '' }), null);
  assert.equal(problem({ end_time: '02:00' }), null, 'an overnight game is valid');
  assert.match(problem({ first_date: '2027-03-14', start_time: '02:30' }), /exist/i);
});

test('dated tournament rows cannot be silently lost, duplicated or partially published', () => {
  const plan = { name: 'Open', buy_in: 0, scheduled_date: date, scheduled_time: '21:00' };
  const problem = (...tournaments) => schedule.setupScheduleProblem({ ...setup, first_date: '', schedules_tournaments: true, tournaments }, now);
  assert.match(problem(), /tournament/i);
  assert.match(problem({ ...plan, name: ' ' }), /name/i);
  assert.match(problem({ ...plan, scheduled_time: '' }), /time/i);
  assert.match(problem({ ...plan, recurring: true, recurring_days: [] }), /day/i);
  assert.match(problem({ ...plan, entries_cap: 1 }), /entr/i);
  assert.match(problem({ ...plan, buy_in: -1 }), /buy-in/i);
  assert.match(problem({ ...plan, starting_stack: 3.5 }), /stack/i);
  assert.match(problem(plan, plan), /duplicate/i);
  assert.equal(problem({ ...plan, scheduled_date: '' }), null, 'undated plans remain supported');
  assert.equal(problem(plan), null);
});

test('templates omit the date check, not the table and guest limits', () => {
  const problem = values => schedule.eventProblem({ ...event, ...values }, zone, now);
  assert.equal(problem({}), null);
  assert.match(problem({ scheduled_time: '18:29' }), /future/i);
  assert.match(problem({ scheduled_time: '24:00' }), /time/i);
  assert.match(problem({ max_players: 101 }), /players/i);
  assert.match(problem({ min_players: 7 }), /minimum/i);
  assert.match(problem({ guest_limit: 6 }), /guest/i);
  assert.match(problem({ max_players: 20, guest_limit: 11 }), /guest/i);
  assert.equal(problem({ max_players: 20, guest_limit: 10 }), null);
  assert.equal(problem({ allow_guests: false, guest_limit: 12 }), null);
  assert.equal(schedule.templateProblem({ ...event, scheduled_date: '' }), null);
  assert.match(schedule.templateProblem({ ...event, guest_limit: 0 }), /guest/i);
});

test('one active game per room date includes the first game alongside tournament plans', () => {
  const plan = { name: 'Open', buy_in: 100, scheduled_date: date, scheduled_time: '22:00' };
  assert.match(schedule.setupScheduleProblem({ ...setup, schedules_tournaments: true, tournaments: [plan] }, now), /Duplicate Date/);
});

test('a missing buy-in cannot silently publish a free tournament, but explicit zero can', async () => {
  const sent = [];
  const sb = { rpc: async (_name, args) => {
    sent.push(args);
    return { data: owner };
  } };
  const plan = { name: 'Blank', scheduled_date: date, scheduled_time: '19:00', buy_in: '' };
  const result = await publishPlannedHomeGameTournaments(sb, owner, [plan, { ...plan, name: 'Free', buy_in: 0, scheduled_date: '2027-01-05' }]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].p_buy_in, 0);
  assert.deepEqual(result.unconfirmed, [{ name: 'Blank' }]);
  assert.equal(result.confirmed[0].date, '2027-01-05');
});

test('saved game with no confirmed host seat is never reported as a failed save', async () => {
  const result = await submitHomeGameOccurrence(async () => ({
    ok: true, json: async () => ({ event: { id: owner }, host_seat_confirmed: false }),
  }), {}, 'token', 'operation');
  assert.equal(result.status, 'confirmed');
  assert.equal(result.host_seat_confirmed, false);
});

test('the Commander wizard rechecks its schedule at Launch and carries the room into the first game', () => {
  const submit = source.slice(source.indexOf('async function handleSubmit'));
  assert.ok(submit.indexOf('setupScheduleProblem(formData)') >= 0);
  assert.ok(submit.indexOf('setupScheduleProblem(formData)') < submit.indexOf('await acceptHomeGameTerms'));
  assert.match(submit, /timezone: roomZone,/);
  assert.match(submit, /timezone=\{createdGroup.timezone \|\| roomZone\}/);
  assert.match(submit, /startProblem\(eventData.event_date, eventData.start_time, createdGroup.timezone/);
  assert.match(submit, /result.host_seat_confirmed === false/);
  assert.match(submit, /previewTable\?\.game_type === 'tournament'/);
});

test('direct host contact applies to wizard, templates, events and tournament notes', () => {
  const address = 'Come to 234 W 2nd Ave';
  for (const input of [address, 'https://maps.app.goo.gl/example', 'maps.apple.com/?q=here', 'google.com/maps/place']) {
    assert.match(schedule.locationProblem(null, input), /Contact The Host/);
    assert.match(schedule.tournamentProblem({ name: 'Weekly', buy_in: 0, description: input }), /Contact The Host/);
    assert.match(schedule.templateProblem({ ...event, notes: input }), /Contact The Host/);
    assert.match(schedule.eventProblem({ ...event, food_drinks: input }, zone, now), /Contact The Host/);
  }
  assert.match(schedule.setupScheduleProblem({ ...setup, city: address }, now), /City And State/);
  assert.match(schedule.setupScheduleProblem({ ...setup, state: '3A' }, now), /City And State/);
  assert.equal(schedule.locationProblem('Oak Lawn', '$100 Friday Buy-In', '4th place earns $25'), null);
  assert.match(source, /locationProblem\(eventData.title, eventData.description, eventData.stakes, eventData.notes\)/);
});

test('imported settings round-trip through both setup drafts without free text or privacy changes', async () => {
  const { hostImportChoices } = await import('../src/lib/home-games/hostAdImport.mjs');
  const review = hostImportChoices('Every Friday at 7:30 PM, $2/$4 PLO5, $100–$300 buy-in, 8-max. Call 555-1212 or email me@example.org. Make it public.', ['$1/$2']);
  assert.equal(review.problem, null);
  const settings = Object.assign({}, ...review.choices.map(choice => choice.fields));
  assert.deepEqual(settings, { game_type: 'plo5', stakes: 'Custom', custom_stakes: '$2/$4',
    min_buyin: 100, max_buyin: 300, max_players: 8, recurring: true, schedule_days: ['friday'], start_time: '19:30' });
  assert.doesNotMatch(JSON.stringify(review), /555|example|public/);
  for (const draft of [setupFields, serverDraftFields]) {
    const saved = draft({ name: 'Original', visibility: 'private', requires_approval: true, ...settings }, owner);
    assert.equal(saved.name, 'Original');
    assert.equal(saved.visibility, 'private');
    assert.equal(saved.requires_approval, true);
    assert.equal(schedule.setupScheduleProblem(saved), null);
    for (const [field, value] of Object.entries(settings)) assert.deepEqual(saved[field], value);
  }
  assert.deepEqual(hostImportChoices('$1/$2', ['$1/$2']).choices[0].fields, { stakes: '$1/$2', custom_stakes: '' });
});

test('invite review declines private locations, fees, oversized input and unsupported or conflicting claims', async () => {
  const { hostImportChoices, INVITE_LIMIT } = await import('../src/lib/home-games/hostAdImport.mjs');
  const { parseExistingInviteText } = await import('../src/lib/home-games/phase6Polish.mjs');
  for (const ad of ['', 'Contact me', '9 players usually', '2 seats left', 'Every other Friday at 7 PM',
    'Friday 7 PM', 'Every Friday 7 PM or 9 PM', 'Every Friday 25:00', 'Every Friday 13:00 PM',
    'PLO and NLHE', '$1/$2 or $2/$5', '$1/$2/$5', 'Buy-in $300-$100', '101-max', '9-max, 8-max', '$50 max', '$1 / $2 / $5',
    'NLH 234 W 2nd Ave', 'NLH https://maps.app.goo.gl/private', 'PLO $5 seat fee', 'NLH' + ' '.repeat(INVITE_LIMIT)]) {
    const result = hostImportChoices(ad, []);
    assert.deepEqual(result.choices, [], ad);
    assert.ok(result.problem, ad);
  }
  assert.equal(parseExistingInviteText('').safeNotes, '');
  assert.equal(parseExistingInviteText('Call 555-1212').safeNotes, '');
  assert.equal(parseExistingInviteText('PLO6 12 AM').startTime, '00:00');
  assert.equal(parseExistingInviteText('12 PM tournament').startTime, '12:00');
  assert.equal(parseExistingInviteText('PLO6 12 AM').gameType, 'PLO6');
  for (const clue of ['6-max', '8-max', '6 PM', '5:30 PM', '5 players']) {
    assert.equal(parseExistingInviteText('PLO ' + clue).gameType, 'PLO', clue);
  }
  assert.equal(parseExistingInviteText('PLO 8').gameType, null);
  assert.equal(parseExistingInviteText('Every Sunday at 20:15').startTime, '20:15');
  assert.equal(parseExistingInviteText('NLH no rake').gameType, 'NLH');
});

test('local calendar preview keeps eligible events distinct and preserves their explicit time zones', async () => {
  const { calendarReviews } = await import('../src/lib/home-games/hostCalendarImport.mjs');
  const calendar = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:first', 'DTSTART;TZID=America/Chicago:20270205T193000',
    'SUMMARY:Friendly Poker PLO', 'DESCRIPTION:$2/$4 8-ma', ' x. Contact me@example.org',
    'LOCATION:123 Main Street', 'URL:https://example.org/private', 'ATTENDEE:mailto:private@example.org',
    'BEGIN:VALARM', 'DESCRIPTION:NLH $2/$5', 'END:VALARM', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:second', 'DTSTART:20270212T021500Z', 'SUMMARY:NLH $1/$2', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:third', 'DTSTART:20270312T021500Z', 'SUMMARY:Team Meeting', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const result = calendarReviews(calendar, ['$1/$2'], now);
  assert.equal(result.problem, null);
  assert.equal(result.events.length, 2);
  assert.equal(result.skipped, 1);
  assert.doesNotMatch(JSON.stringify(result), /Main Street|example|private|VALARM|\$2\/\$5/i);
  const fields = result.events.map(event => Object.assign({}, ...event.choices.map(choice => choice.fields)));
  assert.deepEqual(fields, [
    { game_type: 'plo', stakes: 'Custom', custom_stakes: '$2/$4', max_players: 8,
      timezone: 'America/Chicago', first_date: '2027-02-05', start_time: '19:30' },
    { game_type: 'nlhe', stakes: '$1/$2', custom_stakes: '', timezone: 'UTC', first_date: '2027-02-12', start_time: '02:15' },
  ]);
  for (const settings of fields) assert.equal(schedule.setupScheduleProblem(serverDraftFields(settings, owner), now), null);
});

test('calendar import skips changed, cancelled, private, recurring, floating, stale and invalid events', async () => {
  const { calendarReviews, CALENDAR_LIMIT } = await import('../src/lib/home-games/hostCalendarImport.mjs');
  const { importHostFile } = await import('../src/lib/home-games/hostFileImport.mjs');
  const calendar = body => 'BEGIN:VCALENDAR\n' + body + '\nEND:VCALENDAR';
  const event = 'BEGIN:VEVENT\nUID:one\nSUMMARY:NLH\nDTSTART:20270212T021500Z\nEND:VEVENT';
  for (const raw of [
    '', 'x'.repeat(CALENDAR_LIMIT + 1), calendar(event + '\n' + event), calendar('METHOD:CANCEL\n' + event),
    ...['CLASS:PRIVATE', 'CLASS:CONFIDENTIAL', 'STATUS:CANCELLED', 'RRULE:FREQ=WEEKLY', 'DESCRIPTION:10% of the pot']
      .map(line => calendar(event.replace('SUMMARY:', line + '\nSUMMARY:'))),
    ...[':20210101T000000Z', ':20270212T021500', ':20270230T021500Z', ';VALUE=DATE:20270212',
      ';TZID=America/Chicago:20270314T023000', ';TZID=America/Chicago:20271107T013000',
      ';TZID=UTC:20270110T021500Z', ';TZID="UTC:20270110T021500', ';TZID=Invalid/Room:20270212T021500']
      .map(date => calendar(event.replace(':20270212T021500Z', date))),
    calendar(event.replace('END:VEVENT','END:VALARM')), calendar(Array(101).fill(event).join('\n')),
  ]) {
    const preview = calendarReviews(raw, [], now);
    assert.deepEqual(preview.events, []);
    assert.ok(preview.problem);
  }
  for (const input of ['https://example.org', new File(['<svg/>'], 'fake.png', { type: 'image/png' }),
    new File(['example'], 'data.html', { type: 'text/html' }), new File(['example'], 'data.ics')]) {
    assert.ok((await importHostFile(input, [])).problem);
  }
});

test('host import reads common buy-in, day, time, seat and blind shorthand without guessing', async () => {
  const { hostImportChoices } = await import('../src/lib/home-games/hostAdImport.mjs');
  const fields = ad => Object.assign({}, ...hostImportChoices(ad, ['$0.25/$0.50', '$1/$3']).choices.map(choice => choice.fields));
  assert.deepEqual(fields('Every tues 7 p.m., 9 max, $1,000 to $2,000 buy in, 1/3 Texas Holdem'), {
    game_type: 'nlhe', stakes: '$1/$3', custom_stakes: '', min_buyin: 1000, max_buyin: 2000, max_players: 9,
    recurring: true, schedule_days: ['tuesday'], start_time: '19:00' });
  assert.deepEqual(fields('$200 buy in'), { min_buyin: 200, max_buyin: 200 });
  assert.deepEqual(fields('25c/50c'), { stakes: '$0.25/$0.50', custom_stakes: '' });
  for (const ad of ['max $200 buy in', '$200 max buy in', '$300-$100 buy-in', '$100+$20 buy in', 'buy in 9 max',
    'fun in the sun', 'limit holdem', 'Omaha hi-lo', 'on 1/3 we play']) assert.deepEqual(fields(ad), {}, ad);
});

test('a CSV list becomes typed choices per row, and a renamed file is not a PDF', async () => {
  const { importHostFile } = await import('../src/lib/home-games/hostFileImport.mjs');
  const list = text => importHostFile(new File([text], 'games.csv'), ['$1/$3']);
  const result = await list('\ufeffGame,Blinds,Min Buy-In,Max Buy-In,Seats,Day,Time,Phone\nNLH,1/3,100,300,9,Tues,7 p.m.,555-1212\n,,,,,,,555-1213\n');
  assert.equal(result.skipped, 1);
  assert.equal(result.events.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /555/);
  assert.deepEqual(Object.assign({}, ...result.events[0].choices.map(choice => choice.fields)), {
    game_type: 'nlhe', stakes: '$1/$3', custom_stakes: '', min_buyin: 100, max_buyin: 300, max_players: 9,
    recurring: true, schedule_days: ['tuesday'], start_time: '19:00' });
  for (const text of ['Name,Phone\nAnn,555-1212', 'Game\n"NLH', 'Game\nPrivate']) assert.ok((await list(text)).problem);
  assert.ok((await importHostFile(new File(['<html>'], 'flyer.pdf', { type: 'application/pdf' }), [])).problem);
  assert.match(readFileSync(new URL('../src/lib/home-games/hostFileImport.mjs', import.meta.url), 'utf8'), /readPdf\(file\)/);
});

test('an import can be undone without losing what the host typed afterwards', async () => {
  const { load, world } = await import('./helpers/home-game-screen.mjs');
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const { default: HomeGameAdImport } = load('src/components/home-games/HomeGameAdImport.jsx', world());
  let values, edit;
  function Setup() {
    const [form, setForm] = React.useState({ name: 'Mine', game_type: 'plo', min_buyin: 50, max_buyin: 60 });
    values = form;
    edit = fields => setForm(old => ({ ...old, ...fields }));
    return React.createElement(HomeGameAdImport, { stakesOptions: [], values: form, onApply: edit });
  }
  let tree;
  await act(async () => { tree = create(React.createElement(Setup), { createNodeMock: () => ({ value: 'NLH, $200 buy in', focus() {} }) }); });
  const button = label => tree.root.findAll(node => node.type === 'button' && node.children.join('').includes(label))[0];
  const press = label => act(async () => { button(label).props.onClick(); });
  await press('Import My Game');
  await press('Review Details');
  for (let i = 0; i < 2; i++) await act(async () => { tree.root.findAllByProps({ type: 'checkbox' })[i].props.onChange({ target: { checked: true } }); });
  await press('Use Selected Settings');
  assert.deepEqual(values, { name: 'Mine', game_type: 'nlhe', min_buyin: 200, max_buyin: 200 });
  await act(async () => { edit({ max_buyin: 500, name: 'Renamed' }); });
  await press('Undo Import');
  assert.deepEqual(values, { name: 'Renamed', game_type: 'plo', min_buyin: 50, max_buyin: 500 });
  assert.equal(button('Undo Import'), undefined);
  await act(async () => { tree.unmount(); });
});
