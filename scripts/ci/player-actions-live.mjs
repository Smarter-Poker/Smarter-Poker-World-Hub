#!/usr/bin/env node
/**
 * THE THINGS A PLAYER SAVES, DONE FOR REAL AGAINST PRODUCTION
 *
 * On 2026-12-26 saving an article, declining a request, reporting a player and a
 * block that reaches messages had all been failing for weeks while the page said
 * they worked, because nothing ever did them signed in. This does each one as two
 * isolated test players, through the same database rules a browser meets (the
 * publishable key and the player's own session), reads each back, and undoes it.
 *
 * The two players are the existing password-less fixtures. Every row it writes is
 * between those two accounts. The service credential signs them in and, at the
 * start and the end, removes rows between the two of them and nothing else. A
 * report by a probe address pages nobody (fn_tell_staff_about_player_report).
 *
 *   node scripts/ci/player-actions-live.mjs <absolute report file>
 *
 * The report has the shape hub-live-reason.mjs reads. A step that could not run is
 * a failure, never a pass.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { decidePhoto, removePlayerPhotos } from '../../src/lib/poker-near-me/venuePhotos.mjs';
import { declineFriendship } from '../../src/lib/friends/declineFriendship.mjs';
import { AUTH_ORIGIN, mintVipMenuQaSession } from './vip-menu-qa-identity.mjs';
import { mintHomeGamesQaSession } from './home-games-qa-identity.mjs';

const SITE = 'https://smarter.poker';
const BLOCK_LISTS = ['blocked_users', 'user_blocks', 'messenger_blocked'];

const ok = ({ data, error }, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };
const both = (one, two, a, b) => `and(${one}.eq.${a},${two}.eq.${b}),and(${one}.eq.${b},${two}.eq.${a})`;

/** Rows between the two test players, and only those. */
export async function clearBetween(admin, a, b) {
  assert.ok(a && b && a !== b);
  for (const table of BLOCK_LISTS) ok(await admin.from(table).delete().or(both('blocker_id', 'blocked_id', a, b)), table);
  ok(await admin.from('friendships').delete().or(both('user_id', 'friend_id', a, b)), 'friendships');
  ok(await admin.from('social_follows').delete().or(both('follower_id', 'following_id', a, b)), 'social_follows');
  ok(await admin.from('user_reports').delete().eq('reporter_id', a).eq('reported_user_id', b), 'user_reports');
}

/** The test player's own saved nights and answers, left behind when a run was cut off. */
export async function clearNights(admin, player) {
  assert.ok(player);
  for (const table of ['pnm_game_votes', 'pnm_game_saves']) ok(await admin.from(table).delete().eq('user_id', player), table);
}
/** Runs started by hand spend this player's own photos for the day, and the next one would call a working page broken. */
export async function clearPhotoCount(admin, player) {
  assert.ok(player);
  ok(await admin.from('rate_limit_buckets').delete().eq('bucket_key', `pnm-venue-photo:${player}`), 'rate_limit_buckets');
}

// One grey dot, a whole PNG.
const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PHOTO_ROOM = 2893;

/** `first` and `second` are { id, token, db }: db is a client that holds only that player's session. */
/**
 * THE MONEY DOCUMENTS, READ ONLY (owner, 2026-12-31). Nothing here marks, sends or
 * changes an invoice. `admin` asks the database the same question the page asks, for
 * the real people on the newest documents; an outsider and a signed-out caller ask the
 * published address. No name or amount is printed.
 */
export function invoiceChecks({ admin, outsider, fetchImpl = fetch }) {
  const may = async (user, invoice) => ok(await admin.rpc('fn_accounting_issuer_authority', { p_user: user, p_invoice: invoice }), 'who may mark it paid');
  const unions = async () => ok(await admin.from('unions').select('id, owner_id, union_clubs(club_id, clubs(owner_id))').not('owner_id', 'is', null), 'unions').filter((u) => u.union_clubs?.length);
  return [
    ['Only The Account That Issued An Invoice Can Mark It Paid', async () => {
      let checked = 0;
      for (const union of await unions()) {
        const book = ok(await admin.rpc('fn_invoice_week_book', { p_user: union.owner_id, p_scope: union.id }), 'the week');
        for (const invoice of book.invoices) {
          assert.equal(await may(union.owner_id, invoice.invoice_id), true, 'the union cannot mark an invoice it issued');
          const club = union.union_clubs.find((c) => c.club_id === invoice.club_id)?.clubs?.owner_id;
          if (!club || ok(await admin.rpc('fn_is_union_overseer', { p_union_id: union.id, p_user_id: club }), 'union staff')) continue;
          assert.equal(await may(club, invoice.invoice_id), false, 'a club can mark the union\'s invoice paid');
          checked++;
        }
      }
      const bills = ok(await admin.from('settlement_invoices').select('id, club_id, source_credit_invoice_id').not('source_credit_invoice_id', 'is', null).order('created_at', { ascending: false }).limit(5), 'agent bills');
      for (const bill of bills) {
        const [credit] = ok(await admin.from('credit_invoices').select('agent_id').eq('id', bill.source_credit_invoice_id), 'the bill');
        const [agent] = credit ? ok(await admin.from('agents').select('user_id').eq('id', credit.agent_id), 'the agent') : [];
        if (!agent?.user_id) continue;
        assert.equal(await may(agent.user_id, bill.id), false, 'an agent can mark their own bill paid');
        checked++;
      }
      assert.ok(checked > 0, 'no invoice was there to check');
    }],
    ['Every Club And Agent Has Its Full Numbers For The Week', async () => {
      const all = await unions();
      assert.ok(all.length, 'no union to read');
      for (const union of all) {
        const book = ok(await admin.rpc('fn_invoice_week_book', { p_user: union.owner_id, p_scope: union.id }), 'the week');
        const missing = [...book.invoices.filter((i) => [i.rake, i.win_loss, i.rakeback, i.owed].some((n) => !Number.isFinite(Number(n ?? NaN)))),
          ...book.statements.filter((s) => [s.rake, s.win_loss, s.rakeback_earned, s.net_kept].some((n) => !Number.isFinite(Number(n ?? NaN))))];
        assert.equal(missing.length, 0, `${missing.length} documents are missing a number`);
        assert.ok(book.invoices.length >= 1 && book.statements.length >= 1, 'a week with no invoice or no statement');
      }
    }],
    ['Nobody Outside A Union Can Open Its Money, On The Published Site', async () => {
      const [union] = await unions();
      // Anybody may ask for their own history and gets their own rows, so ask for another's.
      const agentId = union.owner_id;
      for (const body of [{ action: 'week_book', scopeId: union.id }, { action: 'running_week', scopeId: union.id }, { action: 'history', scopeId: union.id },
        { action: 'history', scopeId: union.id, agentId }, { action: 'outstanding', clubId: union.union_clubs[0].club_id }, { action: 'balance_board', unionId: union.id }]) {
        for (const [who, token, want] of [['an outsider', outsider.token, 403], ['a signed-out caller', null, 401]]) {
          const answer = await fetchImpl(`${SITE}/api/messenger/receivables`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
          // The outstanding list answers everybody with what is theirs, so an outsider's is empty.
          if (body.action === 'outstanding' && token && answer.status === 200) {
            const { owed_to_club: owed, club_owes: owes, recently_paid: paid } = await answer.json();
            assert.deepEqual([owed, owes, paid], [[], [], []], 'an outsider was shown a club\'s invoices');
            continue;
          }
          assert.equal(answer.status, want, `${who} asking ${body.action} got HTTP ${answer.status}`);
        }
      }
    }],
  ];
}

export function playerActions({ first, second, fetchImpl = fetch }) {
  const refused = async (query) => { const { error } = await query; return Boolean(error); };
  return [
    ['Follow A Player And Unfollow Them', async () => {
      ok(await first.db.from('social_follows').insert({ follower_id: first.id, following_id: second.id }), 'follow');
      const gone = ok(await first.db.from('social_follows').delete().eq('follower_id', first.id).eq('following_id', second.id).select('id'), 'unfollow');
      assert.equal(gone.length, 1, 'the follow was not there to remove');
    }],
    ['Save An Article And Remove It', async () => {
      const [article] = ok(await first.db.from('poker_news').select('id').limit(1), 'news');
      assert.ok(article, 'there is no article to save');
      for (const table of ['news_bookmarks', 'news_read_later']) {
        const mine = () => first.db.from(table).delete().eq('user_id', first.id).eq('article_id', article.id).select('id');
        ok(await mine(), table);
        ok(await first.db.from(table).insert({ user_id: first.id, article_id: article.id }), table);
        assert.equal(ok(await mine(), table).length, 1, `${table} kept nothing`);
      }
    }],
    ['Decline A Friend Request', async () => {
      // Declining removes the friendship but keeps the bell entry. A second
      // request must refresh that same entry and still be actionable.
      for (let attempt = 0; attempt < 2; attempt++) {
        const [request] = ok(await first.db.from('friendships')
          .insert({ user_id: first.id, friend_id: second.id, status: 'pending' }).select('id'), 'request');
        const notices = ok(await second.db.from('notifications').select('data')
          .eq('user_id', second.id).eq('type', 'friend_request').eq('data->>sender_id', first.id), 'notice');
        assert.equal(notices.length, 1, 'expected one request notice');
        assert.equal(notices[0].data.friendship_id, request.id, 'notice points at a stale request');
        const { followed } = await declineFriendship(second.db, { requesterId: first.id, userId: second.id });
        assert.equal(followed, true, 'the request was not declined');
        assert.equal(ok(await second.db.from('friendships').select('id').eq('user_id', first.id).eq('friend_id', second.id), 'read').length, 0, 'the request is still there');
        ok(await first.db.from('social_follows').delete().eq('follower_id', first.id).eq('following_id', second.id), 'unfollow');
      }
    }],
    ['Report A Player', async () => {
      ok(await first.db.from('user_reports').insert({ reporter_id: first.id, reported_user_id: second.id, reason: 'Automatic Check Of The Report Button' }), 'report');
      assert.ok(ok(await first.db.from('user_reports').select('id').eq('reporter_id', first.id).eq('reported_user_id', second.id), 'read').length >= 1, 'the report was not kept');
    }],
    ['A Block Stops Messages, Requests And Follows, And Unblock Lifts It', async () => {
      ok(await first.db.from('blocked_users').insert({ blocker_id: first.id, blocked_id: second.id }), 'block');
      const answer = await fetchImpl(`${SITE}/api/messenger/start-conversation`, {
        method: 'POST', headers: { Authorization: `Bearer ${second.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ otherUserId: first.id }),
      });
      assert.equal(answer.status, 403, `a blocked player could start a conversation (HTTP ${answer.status})`);
      assert.ok(await refused(second.db.from('friendships').insert({ user_id: second.id, friend_id: first.id, status: 'pending' })), 'a blocked player could send a friend request');
      assert.ok(await refused(second.db.from('social_follows').insert({ follower_id: second.id, following_id: first.id })), 'a blocked player could follow');
      ok(await first.db.from('blocked_users').delete().eq('blocker_id', first.id).eq('blocked_id', second.id), 'unblock');
      ok(await second.db.from('social_follows').insert({ follower_id: second.id, following_id: first.id }), 'follow after unblock');
    }],
    // The published route reaches the database's own club claim as the player. Neither test
    // player is in a club, so the answer is that refusal, and nothing is written or paid.
    ['World Hub Reaches The Club Check-In Claim', async () => {
      const answer = await fetchImpl(`${SITE}/api/rewards/daily-login`, {
        method: 'POST', headers: { Authorization: `Bearer ${second.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'claim', lane: 'arena', item: 'arena-cobalt', date: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date()) }),
      });
      const { error } = await answer.json();
      assert.deepEqual([answer.status, error], [409, 'club_membership_required'], `the claim answered HTTP ${answer.status} ${error}`);
    }],
    // Poker Near Me: ask to be reminded about a real tournament two days out, read it back, cancel it.
    ['Set A Tournament Reminder And Cancel It', async () => {
      const ask = async (path, options = {}) => {
        const answer = await fetchImpl(`${SITE}${path}`, { ...options, headers: { Authorization: `Bearer ${first.token}`, 'Content-Type': 'application/json' } });
        const body = await answer.json().catch(() => ({}));
        assert.equal(answer.status, 200, `${options.method || 'GET'} answered HTTP ${answer.status} ${body.error || ''}`);
        return body;
      };
      const later = new Date(Date.now() + 2 * 86400000);
      const date = later.toISOString().slice(0, 10);
      const day = later.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
      const { tournaments = [] } = await ask(`/api/poker/daily-tournaments?day=${day}&compact=1`);
      const event = tournaments.find((row) => row.event_date === date && /^[0-9a-f-]{36}$/i.test(row.id) && /^\d{1,2}:\d\d ?[AP]M$/i.test(row.start_time || ''));
      assert.ok(event, `no dated tournament is listed for ${date}`);
      const api = '/api/poker/tournament-alerts?reminder';
      try {
        const set = await ask(api, { method: 'POST', body: JSON.stringify({ reminder: event.id }) });
        assert.ok(set.reminding === true && Date.parse(set.sends_at) > Date.now(), 'the reminder has no time to be sent');
        assert.ok((await ask(api)).reminders.includes(event.id), 'the reminder was not kept');
      } finally { await ask(`${api}=${event.id}`, { method: 'DELETE' }); }
      assert.ok(!(await ask(api)).reminders.includes(event.id), 'the reminder is still there');
    }],
    // A public poker night: save it, read it back, say it has closed, and take both back. "Still Running"
    // would keep a real listing alive for good, and one Closed hides nothing, so the night asked
    // about is one nobody has answered on.
    ['Save A Poker Night, Confirm It And Take Both Back', async () => {
      const api = '/api/public/home-games/imported';
      const ask = async (path, body) => {
        const answer = await fetchImpl(`${SITE}${api}${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${first.token}`, 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) });
        const said = await answer.json().catch(() => ({}));
        assert.equal(answer.status, 200, `${body?.action || 'the list'} answered HTTP ${answer.status} ${said.error || ''}`);
        return said;
      };
      const { listings = [] } = await ask('?bars=1&limit=50');
      const night = listings.filter((row) => row.contact?.kind !== 'home_group' && row.nights?.length && !row.votes)[0];
      assert.ok(night, 'no public poker night is listed');
      const ids = night.nights.map((one) => one.id);
      const saved = async () => (await ask('?saved=1')).listings.some((row) => row.nights.some((one) => ids.includes(one.id)));
      try {
        await ask('', { action: 'save', ids });
        assert.ok(await saved(), 'the poker night was not kept');
        assert.equal((await ask('', { action: 'vote', id: night.id, vote: 'closed' })).votes.closed, 1, 'the answer was not counted');
      } finally {
        await ask('', { action: 'vote', id: night.id, vote: 'none' });
        await ask('', { action: 'unsave', ids });
      }
      assert.ok(!(await saved()), 'the poker night is still saved');
    }],
    // A photo of a room is kept, waits for the owner, and is shown to nobody. The
    // run removes it afterwards with its file (removePlayerPhotos).
    ['Add A Room Photo That Nobody Sees Yet', async () => {
      const api = `${SITE}/api/poker/venue-photos`;
      const form = new FormData();
      form.append('venue_id', String(PHOTO_ROOM)); form.append('photo', new Blob([DOT], { type: 'image/png' }), 'room.png');
      const sent = await fetchImpl(api, { method: 'POST', headers: { Authorization: `Bearer ${first.token}` }, body: form });
      const saved = await sent.json().catch(() => ({}));
      assert.equal(sent.status, 201, `the photo answered HTTP ${sent.status} ${saved.error || ''}`);
      const seen = await (await fetchImpl(`${api}?venue_id=${PHOTO_ROOM}&check=${saved.id}`)).json();
      assert.equal(seen.success, true, 'the room photos could not be read');
      assert.ok(saved.id && !seen.photos.some((photo) => photo.id === saved.id), 'a photo nobody approved is shown');
    }],
  ];
}

/**
 * I WENT, AND A PHOTO OF THE NIGHT. I Went also says the game is running, which keeps a real
 * listing up for longer, so this needs the service client: it takes the answer away and puts
 * the listing's own end date back. The night asked about is one no player has answered on.
 */
export function wentCheck({ admin, first, fetchImpl = fetch }) {
  const auth = { Authorization: `Bearer ${first.token}` };
  const api = `${SITE}/api/public/home-games/imported`, photos = `${SITE}/api/poker/venue-photos`;
  const read = async (url, init) => { const answer = await fetchImpl(url, init); return [answer.status, await answer.json().catch(() => ({}))]; };
  return [['Say I Went, Add A Photo, And Have It Turned Down', async () => {
    const [, { listings = [] }] = await read(`${api}?bars=1&limit=50`);
    const night = listings.find((row) => row.contact?.kind !== 'home_group' && row.starts && !row.votes && !row.went);
    assert.ok(night, 'no public poker night without an answer is listed');
    const ends = async () => ok(await admin.from('pnm_game_imports').select('expires_at').eq('id', night.id).maybeSingle(), 'the listing').expires_at;
    const visits = async () => ok(await admin.from('pnm_game_visits').select('id, went_on, table_count, prize, again, photo_url, photo_status').eq('listing_id', night.id).eq('user_id', first.id), 'visits');
    const before = await ends();
    try {
      const [status, went] = await read(api, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'visit', id: night.id, tables: 3, prize: 'points', again: true }) });
      assert.equal(status, 200, `I Went answered HTTP ${status} ${went.error || ''}`);
      const [kept] = await visits();
      assert.deepEqual([kept?.went_on, kept?.table_count, kept?.prize, kept?.again], [went.went_on, 3, 'points', true], 'the answer was not kept');
      const form = new FormData();
      form.append('listing_id', night.id); form.append('photo', new Blob([DOT], { type: 'image/png' }), 'night.png');
      const [sent, photo] = await read(photos, { method: 'POST', headers: auth, body: form });
      assert.equal(sent, 201, `the photo answered HTTP ${sent} ${photo.error || ''}`);
      const [waiting] = await visits();
      assert.equal(waiting.photo_status, 'review', 'the photo is not waiting for a yes');
      const shown = async () => { const [code, seen] = await read(`${photos}?listing_id=${night.id}&check=${photo.id}-${Date.now()}`); assert.equal(code, 200, 'the photos could not be read'); return seen.photos.some((one) => one.id === photo.id); };
      assert.equal(await shown(), false, 'a photo nobody approved is shown');
      const decided = await decidePhoto(admin, { id: photo.id, decision: 'rejected', url: waiting.photo_url, game: true }, first.id);
      assert.equal(decided.id, photo.id, `the photo could not be turned down: ${decided.error || ''}`);
      assert.equal((await visits())[0].photo_status, 'hidden', 'a photo turned down is not hidden');
    } finally {
      for (const table of ['pnm_game_visits', 'pnm_game_votes']) ok(await admin.from(table).delete().eq('listing_id', night.id).eq('user_id', first.id), table);
      const after = await ends();
      if (after !== before) ok(await admin.from('pnm_game_imports').update({ expires_at: before }).eq('id', night.id).eq('expires_at', after), 'the end date');
    }
    assert.deepEqual([(await visits()).length, await ends()], [0, before], 'the check left something behind');
  }]];
}

/** Every step runs even when an earlier one fails, so one report names them all. */
export async function runSteps(steps) {
  const specs = [];
  for (const [title, step] of steps) {
    let error = null;
    try { await step(); } catch (caught) { error = caught; }
    console.log(`${error ? 'FAILED' : 'passed'}: ${title}${error ? ` (${error.message})` : ''}`);
    specs.push({ title, tests: [{ projectName: 'player', results: [error ? { status: 'failed', error: { message: error.message } } : { status: 'passed' }] }] });
  }
  return { suites: [{ specs }], failed: specs.filter((spec) => spec.tests[0].results[0].status === 'failed').length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2];
  assert.ok(out && path.isAbsolute(out), 'an absolute report file is needed');
  const { SUPABASE_SERVICE_ROLE_KEY: service, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey } = process.env;
  assert.ok(service?.trim() && anonKey?.trim(), 'SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_ANON_KEY are required');
  const { createClient } = await import('@supabase/supabase-js');
  const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
  const admin = createClient(AUTH_ORIGIN, service, { auth });
  const anon = () => createClient(AUTH_ORIGIN, anonKey, { auth });
  const player = async (mint) => {
    const client = anon();
    const { session, userId } = await mint(client);
    if (process.env.GITHUB_ACTIONS === 'true') console.log(`::add-mask::${session.access_token}\n::add-mask::${session.refresh_token}`);
    // verifyOtp leaves this client signed in as that player and nobody else.
    return { id: userId, token: session.access_token, db: client };
  };
  const first = await player((client) => mintVipMenuQaSession({ admin, anon: client }));
  const second = await player((client) => mintHomeGamesQaSession({ admin, anon: client, role: 'player' }));
  await clearBetween(admin, first.id, second.id);
  await clearNights(admin, first.id);
  await removePlayerPhotos(admin, first.id);
  await clearPhotoCount(admin, first.id);
  let report;
  try { report = await runSteps([...playerActions({ first, second }), ...wentCheck({ admin, first }), ...invoiceChecks({ admin, outsider: first })]); } finally {
    await clearBetween(admin, first.id, second.id);
    await clearNights(admin, first.id);
    await removePlayerPhotos(admin, first.id);
    for (const { db } of [first, second]) await db.auth.signOut({ scope: 'local' }).catch(() => {});
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  if (report.failed) process.exitCode = 1;
}
