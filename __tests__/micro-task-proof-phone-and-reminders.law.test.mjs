/**
 * LAW: a picture never costs a player their help ticket and is never public; a
 * task is sent only to the player's own phone; a reminder says what the next step
 * really pays and has a real switch.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { handle as stableAdmin } from '../pages/api/horses/stable-admin.js';
import { openTaskHelpTicket } from '../src/lib/offerwall/helpTicket.mjs';
import { PROOF_BUCKET, PROOF_KEEP_DAYS, PROOF_MAX_BYTES, deleteOldProofs, readProof } from '../src/lib/offerwall/proof.mjs';
import { PROOF_LINE } from '../src/lib/offerwall/proofLine.mjs';
import { historyTitle, namesPartnerPrize, sendTaskToPhone, taskWords } from '../src/lib/offerwall/sendToPhone.mjs';
import { alertWords } from '../src/lib/offerwall/bigOfferAlerts.mjs';
import { REMINDER_HOURS, chicagoDayAndHour, reminderWords } from '../src/lib/offerwall/taskReminders.mjs';
import { buildUserOfferHistory } from '../src/lib/offerwall/feed/aggregate.mjs';
import { gateDecision } from '../src/lib/push/push-gate.js';
import { groupedPushTypes } from '../src/lib/push/push-prefs.js';
import { CRON_SECRET, fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const PLAYER = '11111111-1111-4111-8111-111111111111';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const dataUrl = (bytes, mime = 'image/png') => ({ dataUrl: `data:${mime};base64,${bytes.toString('base64')}` });

/** Tickets, a task and a bucket in memory. */
function world({ tickets = [], storageDown = false, insertError = null } = {}) {
  const w = { tickets, files: new Map(), removed: [], audits: [] };
  const task = { id: 'offery:77', provider: 'offery', offer_id: '77', title: 'Match Game', category: 'games', payout_diamonds: 400 };
  const down = { message: 'storage is down', statusCode: '500' };
  w.db = {
    from(table) {
      const tests = [];
      let write = null;
      const source = { live_help_tickets: w.tickets, micro_task_offers: [task] }[table] || [];
      const run = () => {
        if (write?.insert) {
          if (insertError) return { data: null, error: insertError };
          w.tickets.push({ ...write.insert });
          return { data: [write.insert], error: null };
        }
        const hit = source.filter((row) => tests.every((ok) => ok(row)));
        if (write?.update) hit.forEach((row) => Object.assign(row, write.update));
        return { data: hit, error: null };
      };
      const q = {
        select: () => q, order: () => q, limit: () => q, like: () => q,
        eq: (name, value) => { tests.push((row) => row[name] === value); return q; },
        in: (name, values) => { tests.push((row) => values.includes(row[name])); return q; },
        insert: (row) => { write = { insert: row }; return q; },
        update: (row) => { write = { update: row }; return q; },
        maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] || null, error }; },
        then: (done, fail) => Promise.resolve().then(run).then(done, fail),
      };
      return q;
    },
    rpc: async (name, args) => { w.audits.push([name, args.p_action, args.p_target_id]); return { error: null }; },
    storage: { from(bucket) {
      assert.equal(bucket, PROOF_BUCKET);
      return {
        upload: async (name, bytes, options) => {
          if (storageDown) return { error: down };
          if (w.files.has(name)) return { error: { statusCode: '409', message: 'The resource already exists' } };
          assert.equal(options.upsert, false);
          w.files.set(name, { bytes, type: options.contentType, created_at: new Date().toISOString() });
          return { error: null };
        },
        remove: async (names) => { names.forEach((name) => { w.files.delete(name); w.removed.push(name); }); return { error: null }; },
        createSignedUrl: async (name, seconds) => (w.files.has(name) ? { data: { signedUrl: `https://signed/${name}?for=${seconds}` }, error: null } : { data: null, error: { message: 'Object not found' } }),
        list: async (_folder, { offset }) => (storageDown ? { data: null, error: down } : { data: offset ? [] : [...w.files].map(([name, file]) => ({ name, created_at: file.created_at })), error: null }),
      };
    } },
  };
  w.open = (proof, note = 'It never paid') => openTaskHelpTicket(w.db, { userId: PLAYER, provider: 'offery', offerId: '77', note, proof });
  return w;
}

test('a picture is stored under its ticket, privately, and staff are told it is there', async () => {
  const w = world();
  const { body } = await w.open(dataUrl(PNG));
  assert.equal(body.ok, true);
  assert.equal(body.proof.stored, true);
  assert.match(body.proof.note, /Only Our Staff Can Open It\. It Is Deleted 30 Days After Your Ticket Is Closed\.$/);
  const [ticket] = w.tickets;
  assert.deepEqual([...w.files.keys()], [ticket.id]);
  assert.equal(w.files.get(ticket.id).type, 'image/png');
  assert.ok(ticket.description.split('\n').includes(PROOF_LINE));
  assert.doesNotMatch(JSON.stringify(body), /signed|storage/, 'the player gets no address');

  assert.equal((await w.open()).body.proof, undefined, 'nothing is said about a picture nobody sent');
  assert.deepEqual((await w.open(dataUrl(PNG))).body.proof, { stored: false, error: 'This Ticket Already Has A Picture.' });
});

test('a refused or lost picture never loses the ticket, and the player is told', async () => {
  const large = Buffer.concat([PNG, Buffer.alloc(PROOF_MAX_BYTES)]);
  for (const [proof, words] of [
    [dataUrl(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), /JPEG, PNG Or WebP/],
    [dataUrl(Buffer.from('GIF89a-------')), /JPEG, PNG Or WebP/],
    [dataUrl(PNG, 'image/jpeg'), /JPEG, PNG Or WebP/],
    [{ dataUrl: 'https://example.com/a.png' }, /JPEG, PNG Or WebP/],
    [{}, /JPEG, PNG Or WebP/], ['x', /JPEG, PNG Or WebP/],
    [dataUrl(large), /Larger Than 3 MB/],
  ]) {
    const w = world();
    const { statusCode, body } = await w.open(proof);
    assert.deepEqual([statusCode, body.ok, w.tickets.length, w.files.size, body.proof.stored], [200, true, 1, 0, false]);
    assert.match(body.proof.error, words);
    assert.ok(!w.tickets[0].description.includes(PROOF_LINE));
  }
  assert.equal(readProof(dataUrl(PNG)).mime, 'image/png');
  const down = world({ storageDown: true });
  assert.deepEqual((await down.open(dataUrl(PNG))).body.proof, { stored: false, error: 'Your Picture Could Not Be Saved Right Now.' });
  assert.equal(down.tickets.length, 1);
  assert.match(read('pages/api/offerwall/help.js'), /sizeLimit: '4300kb'/, 'a 3 MB picture fits in the request');
});

test('a picture sent for a ticket that is already open is added to it, and one without a ticket is not kept', async () => {
  const w = world();
  await w.open();
  assert.equal((await w.open(dataUrl(PNG))).body.proof.stored, true);
  assert.equal(w.tickets.length, 1);
  assert.deepEqual([...w.files.keys()], [w.tickets[0].id]);
  assert.ok(w.tickets[0].description.endsWith(PROOF_LINE));

  const failed = world({ insertError: { code: '08000', message: 'down' } });
  assert.equal((await failed.open(dataUrl(PNG))).statusCode, 503);
  assert.deepEqual([failed.files.size, failed.removed.length], [0, 1]);
});

test('staff open a picture through a five minute link that is written to the audit log', async () => {
  const w = world();
  await w.open(dataUrl(PNG));
  const { id } = w.tickets[0];
  const ask = (permissions, body) => stableAdmin({ req: { method: 'POST', headers: {} }, op: { id: PLAYER, db: w.db, permissions }, db: w.db, body: { action: 'ticket_proof', ...body } });
  assert.deepEqual(await ask(['support.write'], { id }), { url: `https://signed/${id}?for=300` });
  assert.deepEqual(w.audits, [['fn_log_admin_action', 'ticket.proof_opened', id]]);
  await assert.rejects(ask(['console.read'], { id }), /Permission Required/);
  await assert.rejects(ask(['support.write'], { id: PLAYER }), /Has No Picture/);
  await assert.rejects(ask(['support.write'], { id: '../x' }), /Valid Ticket Id/);
  assert.match(read('src/components/horses/BugReportsPanel.jsx'), /action: 'ticket_proof'/);
});

test('a picture is deleted 30 days after its ticket is closed, or when the ticket is gone, and never on a failed read', async () => {
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
  const w = world({ tickets: [
    { id: id(1), status: 'open', updated_at: ago(90) }, { id: id(2), status: 'resolved', resolved_at: ago(PROOF_KEEP_DAYS - 1) },
    { id: id(3), status: 'resolved', resolved_at: ago(PROOF_KEEP_DAYS + 1) }, { id: id(4), status: 'closed', updated_at: ago(PROOF_KEEP_DAYS + 1) },
  ] });
  for (const n of [1, 2, 3, 4, 5]) w.files.set(id(n), { created_at: ago(100) });
  w.files.set(id(6), { created_at: ago(0) }); // stored a moment before its ticket
  assert.deepEqual(await deleteOldProofs(w.db, { dryRun: true }), { kept: 2, deleted: 0, due: 3 });
  assert.equal((await deleteOldProofs(w.db)).deleted, 3);
  assert.deepEqual([...w.files.keys()], [id(1), id(2), id(6)]);
  await assert.rejects(deleteOldProofs({ ...w.db, from: () => { const q = { select: () => q, in: () => q, limit: async () => ({ data: null, error: { message: 'down' } }) }; return q; } }), /could not be read/);
  assert.equal(w.files.size, 3);
  assert.match(read('pages/api/cron/cleanup-orphan-uploads.js'), /helpPictures = await deleteOldProofs\(supa, \{ dryRun \}\)/);
  const bucket = read('supabase/migrations/20261226001516_offerwall_help_ticket_proof_bucket.sql');
  assert.match(bucket, /'help-ticket-proof', 'help-ticket-proof', false/);
  assert.match(bucket, /AS RESTRICTIVE FOR ALL TO anon, authenticated/);
});

function phoneDb(devices, { error = null } = {}) {
  const asked = [];
  return { asked, from: (table) => {
    const q = {
      select: () => q, eq: (name, value) => { asked.push([table, name, value]); return q; },
      limit: async () => ({ data: error ? null : devices, error }),
      maybeSingle: async () => ({ data: { title: 'Pin Jam - Android - US' }, error: null }),
    };
    return q;
  } };
}

test('a task goes to the player\'s own phone, or the page gets the link to show as a code', async () => {
  const notices = [];
  const notify = async (_db, notice) => { notices.push(notice); return { ok: true, push: { sent: true } }; };
  const send = (db, options = {}) => sendTaskToPhone(db, { userId: PLAYER, offerId: 'offery:77' }, { notify, ...options });
  const link = '/hub/club-arena/promotions?view=micro&task=offery%3A77';
  const phone = phoneDb([{ transport: 'fcm' }]);
  assert.deepEqual(await send(phone), { statusCode: 200, body: { ok: true, sent: true, link } });
  assert.deepEqual([notices[0].userId, notices[0].url, notices[0].body], [PLAYER, link, 'Tap To Open Pin Jam.']);
  assert.ok(phone.asked.some(([table, name, value]) => table === 'push_subscriptions' && name === 'user_id' && value === PLAYER));
  assert.equal((await send(phoneDb([{ transport: 'webpush', user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)' }]))).body.sent, true);

  notices.length = 0;
  for (const db of [phoneDb([]), phoneDb([{ transport: 'webpush', platform: 'web', user_agent: 'Mozilla/5.0 (Macintosh)' }]), phoneDb([], { error: { message: 'down' } })]) {
    assert.deepEqual((await send(db)).body, { ok: true, sent: false, link });
  }
  assert.equal(notices.length, 0);
  // Pushes are switched off: the code is shown.
  assert.equal((await send(phone, { notify: async () => ({ ok: true, push: { sent: false, skipped: true } }) })).body.sent, false);
  assert.equal(await send(phone, { maySend: async () => false }), null);
  assert.equal((await sendTaskToPhone(phone, { userId: PLAYER, offerId: 'nothing' }, { notify })).statusCode, 400);
  assert.doesNotMatch(read('src/lib/offerwall/sendToPhone.mjs'), /sendSms|twilio/i, 'a text costs money');
});

test('the send to phone route takes the player from the session and counts in the database', async () => {
  const calls = [];
  const route = await loadRoute('pages/api/offerwall/send-to-phone.js', { doubles: {
    '../../../src/lib/supabaseServerClient': { createClient: () => ({}) },
    '../../../src/lib/rewards/auth': { requireAuth: async (req, res) => { if (req.headers.authorization) return PLAYER; res.status(401).json({}); return null; } },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} }, applyDurableRateLimit: async (_db, _res, limit) => { calls.push(limit); return true; } },
    '../../../src/lib/offerwall/sendToPhone.mjs': { TO_PHONE_PER_HOUR: 10, sendTaskToPhone: async (_db, input, { maySend }) => { calls.push(input); await maySend(); return { statusCode: 200, body: { ok: true, sent: true, link: '/x' } }; } },
  } });
  const ask = async (headers, method = 'POST') => { const res = fakeRes(); await route.default(fakeReq({ method, headers, body: { offerId: 'offery:77', userId: 'someone-else' } }), res); return res; };
  assert.equal((await ask({}, 'GET')).statusCode, 405);
  assert.equal((await ask({})).statusCode, 401);
  assert.equal(calls.length, 0);
  assert.equal((await ask({ authorization: 'Bearer x' })).body.sent, true);
  assert.deepEqual(calls, [{ userId: PLAYER, offerId: 'offery:77' }, { key: `micro-task-to-phone:u:${PLAYER}`, max: 10, windowSeconds: 3600 }]);
});

test('a reminder says the next step and what it pays, or nothing', () => {
  const offer = { title: 'Screwdom - Android - US', provider: 'offerwallgg', category: 'games', devices: ['android'], payoutDiamonds: 430,
    milestones: [{ id: 'a', title: 'Reach Level 5', payoutDiamonds: 1 }, { id: 'b', title: 'Reach Level 9', payoutDiamonds: 1429 }] };
  assert.deepEqual(reminderWords(offer), { title: 'You Are 1 Step From 1 Diamond', body: 'Reach Level 5 In Screwdom.' });
  assert.deepEqual(reminderWords(offer, new Set(['a'])), { title: 'You Are 1 Step From 1,429 Diamonds', body: 'Reach Level 9 In Screwdom.' });
  assert.equal(reminderWords({ ...offer, payoutDiamonds: 0, milestones: [] }), null);
  for (const words of Object.values(reminderWords({ ...offer, title: 'Win \u2014 Big' }))) assert.doesNotMatch(words, /[\u2013\u2014]/);
});

test('no notice repeats a prize the partner promises', () => {
  const task = (title, extra = {}) => ({ title, provider: 'offerwallgg', category: 'signups', devices: [], payoutDiamonds: 240, milestones: [], requirements: 'Enter Your Email', ...extra });
  for (const title of ['eBay $500 Gift Card', 'Win a Cash App Reward!', '250 Amazon giftcard', 'Venmo $750 voucher', '$1000 Apple Pay', 'Free Samples with valid Email!', 'Copper: Earn Cash & Rewards']) {
    assert.equal(taskWords(title), 'Your Micro Task', title);
    assert.equal(alertWords({ title, payout_diamonds: 1500 }).body, 'A New Micro Task Is Live. Never Pay To Earn Diamonds.', title);
    for (const offer of [task(title), task(title, { milestones: [{ id: 'a', title: 'Claim Your $500 Gift Card', payoutDiamonds: 9 }] })]) {
      const words = reminderWords(offer);
      assert.ok(words, title);
      assert.equal(namesPartnerPrize(`${words.title} ${words.body}`), false, words.body);
    }
  }
  for (const title of ['OneShot Pool', 'Coin Bank', 'Playback Rewards', 'Cash Tornado Slots', 'Spades', 'Pin Jam']) assert.equal(taskWords(title), title);
});

test('the Completed list never shows a partner prize beside what we paid', () => {
  const at = new Date().toISOString();
  const row = (id, title, n) => ({ provider: 'offerwallgg', offer_id: id, event: 'credit', transaction_id: id, diamonds: n, title, created_at: at });
  const { completed } = buildUserOfferHistory({ ledgerRows: [], catalogRows: [], now: Date.now(),
    activityRows: [row('1', 'eBay $500 Gift Card', 111), row('2', 'OneShot Pool', 14)] });
  assert.deepEqual(completed.map((item) => [item.title, item.diamonds]).sort((a, b) => a[1] - b[1]), [['OneShot Pool', 14], ['Micro Task', 111]]);
  assert.equal(historyTitle('Claim Your Bonus!'), 'Micro Task');
});

test('the reminder has its own switch in Settings, waits overnight and is held by it', () => {
  const type = groupedPushTypes().flatMap((group) => group.types).find((item) => item.key === 'micro_task_reminder');
  assert.equal(type.label, 'Micro Task Reminders');
  const at = (hour) => ({ now: new Date(`2026-12-26T${hour}:00:00Z`) });
  assert.equal(gateDecision({ prefs: null }, 'micro_task_reminder', at('23')).allowed, true, 'on until switched off');
  assert.equal(gateDecision({ prefs: null }, 'micro_task_reminder', at('06')).allowed, false, 'quiet at midnight Central');
  assert.equal(gateDecision({ prefs: { push_type_prefs: { micro_task_reminder: false } } }, 'micro_task_reminder', at('23')).allowed, false);
  assert.match(read('pages/hub/settings.js'), /<PushNotificationToggle/, 'the screen draws every registered switch');
});

test('Open Claw starts the reminders in the Central evening, winter and summer, and nothing else does', async () => {
  const line = /\('\/api\/cron\/live-reminders\?mode=micro-tasks', dict\(hour='([\d,]+)', minute=(\d+)\)\)/.exec(read('scripts/openclaw-cron-dispatcher.py'));
  assert.ok(line);
  for (const date of ['2026-12-26', '2026-07-04']) {
    for (const hour of line[1].split(',')) {
      const { hour: central } = chicagoDayAndHour(new Date(`${date}T${hour.padStart(2, '0')}:${line[2]}:00Z`));
      assert.ok(central >= REMINDER_HOURS[0] && central <= REMINDER_HOURS[1], `${date} ${hour}: ${central}`);
    }
  }
  assert.doesNotMatch(read('vercel.json'), /micro-tasks/);

  const runs = [];
  await withEnv({ CRON_SECRET, NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' }, async () => {
    const route = await loadRoute('pages/api/cron/live-reminders.js', { doubles: {
      '@supabase/supabase-js': { createClient: () => ({ rpc: async () => ({}), from: () => { throw new Error('the live reminders ran'); } }) },
      '../../../src/lib/cronHealth': { withCronHealth: (name, handler) => (req, res) => { runs.push(name); return handler(req, res); } },
      '../../../src/lib/notify': { notify: async () => ({}) },
      '../../../src/lib/offerwall/taskReminders.mjs': { runTaskReminders: async (_db, options) => { runs.push(options.dryRun); return { ok: true, sent: 0 }; } },
      '../../../src/lib/offerwall/comebackNudges.mjs': { runComebackNudges: async () => ({ ok: true, sentInApp: 0, sentSms: 0 }) },
      '../../../src/lib/growth/replyProbe.mjs': { runReplyProbe: async () => ({ state: null }) },
      '../../../src/lib/growth/outreachLetters.server.mjs': { sendApprovedLetters: async () => ({ sent: 0 }) },
      '../../../src/lib/growth/growthEventLifecycle.server.mjs': {
        runGrowthEventLifecycle: async (_db, options) => { runs.push(`growth:${Boolean(options?.dryRun)}`); return { ok: true, rollCallSent: 0, recapsSent: 0 }; },
        runHourlyPublicLeadHarvesterAndDigest: async (_db, options) => { runs.push(`harvester:${Boolean(options?.dry)}`); return { ok: true, digestSent: false, reason: 'zero_new_leads' }; },
        runMorningLeadOutreachPlaybook: async (_db, options) => { runs.push(`playbook:${Boolean(options?.dry)}`); return { ok: true, playbookSent: false }; },
      },
    }, real: ['../../../src/lib/operationalAlerts.mjs', '../../../src/lib/growth/pokerLeadEngine.mjs'] });
    const ask = async (query, authorization) => { const res = fakeRes(); await route.default(fakeReq({ query, headers: authorization ? { authorization } : {} }), res); return res.statusCode; };
    assert.equal(await ask({ mode: 'micro-tasks' }), 401);
    assert.equal(await ask({ mode: 'micro-tasks', dry: '1' }, `Bearer ${CRON_SECRET}`), 200);
    assert.equal(await ask({ mode: 'growth-events' }), 401);
    assert.equal(await ask({ mode: 'growth-events', dry: '1' }, `Bearer ${CRON_SECRET}`), 200);
    assert.equal(await ask({ mode: 'growth-harvester' }), 401);
    assert.equal(await ask({ mode: 'growth-harvester', dry: '1' }, `Bearer ${CRON_SECRET}`), 200);
    assert.equal(await ask({ mode: 'growth-morning-playbook' }), 401);
    assert.equal(await ask({ mode: 'growth-morning-playbook', dry: '1' }, `Bearer ${CRON_SECRET}`), 200);
    assert.equal(await ask({ mode: 'growth-ingest' }), 401);
    assert.equal(await ask({}, `Bearer ${CRON_SECRET}`), 500, 'without the mode it is the job it always was');
  });
  assert.deepEqual(runs, [
    'micro-task-reminders', 'micro-task-reminders', true,
    'growth-event-reminders', 'growth-event-reminders', 'growth:true',
    'growth-lead-harvester', 'growth-lead-harvester', 'harvester:true',
    'growth-morning-playbook', 'growth-morning-playbook', 'playbook:true',
    'growth-lead-ingest',
    'live-reminders',
  ]);
  const dispatcherSrc = read('scripts/openclaw-cron-dispatcher.py');
  assert.match(dispatcherSrc, /\/api\/cron\/live-reminders\?mode=growth-events/);
  assert.match(dispatcherSrc, /\/api\/cron\/live-reminders\?mode=growth-harvester/);
  assert.match(dispatcherSrc, /\/api\/cron\/live-reminders\?mode=growth-morning-playbook/);
});

test('the shared picture check reads a picture of any size without running out of stack', async () => {
  const { validateBase64Image } = await import('../src/lib/security/uploadValidation.mjs');
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(9 * 1024 * 1024, 7)]).toString('base64');
  for (const input of [`data:image/png;base64,${png}`, png]) assert.equal(validateBase64Image(input).mime, 'image/png');
  assert.equal(validateBase64Image(`data:image/png;base64,${png}`, { maxBytes: 1024 }).code, 'FILE_TOO_LARGE');
  assert.equal(validateBase64Image(`data:image/png;base64,${png}<`).code, 'INVALID_DATA_URI');
  assert.equal(validateBase64Image('data:image/png;base64,').code, 'INVALID_DATA_URI');
  assert.equal(validateBase64Image('data:image/svg+xml;base64,PHN2Zz4=').code, 'DISALLOWED_MIME');
});
