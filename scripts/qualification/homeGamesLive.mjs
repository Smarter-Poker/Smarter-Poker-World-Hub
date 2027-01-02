#!/usr/bin/env node
/**
 * HOME GAMES SIGNED-IN LIVE CHECK (2026-12-18)
 * ═══════════════════════════════════════════════════════════════════════════
 * Plays one game night on https://smarter.poker as the isolated QA host and
 * player (scripts/ci/home-games-qa-identity.mjs), through the same routes and
 * RPCs the screens call:
 *   1. the host schedules tomorrow's game in the private QA group;
 *   2. the game has a table (the host opens one if the schedule did not);
 *   3. the player claims Seat 5;
 *   4. the host's board shows Seat 5 taken and the player's board shows it
 *      as theirs, and the player's own Seat Reserved alert arrives (read
 *      through the player's session, within 15 seconds);
 *   4b. Stream The Room answers the host as host and the player as viewer
 *      (the read-only 'inspect' action: no camera, no stream, no alert);
 *   5. the player withdraws;
 *   6. both boards show Seat 5 open again;
 *   7. the host cancels the game (always attempted, also after a failure);
 *   8. the player saves an Illinois search, turns its alerts on, and the
 *      server's own minute sweep finishes a check of it (a first check is
 *      silent, so nobody is notified). The search is always removed;
 *   9. the host schedules a second game an hour from now, the player says yes
 *      and taps I'm Here (check-in opens two hours before a game), both boards
 *      show it once, only the host can take it back, and the host cancels;
 *  10. the player reads their own Ready To Host card;
 *  11. on one public bar night the player saves it, says I'm Going, asks for a town's
 *      news and turns both messages off, sees each come back, and takes all of it back.
 *      It never says I Went: that would tell real players a game was running.
 * The review request, demand alert and host invite are sent by the database
 * hours or weeks after a game, so the next workflow step plays those
 * (home-games-qa-identity.mjs host-loop-canary) and undoes every row.
 * It holds only the publishable key and the two minted sessions, never the
 * service credential. Nothing here moves a chip or a diamond, and the group is
 * private and unlisted, so no real player sees it.
 *
 * Why it exists: every Home Games proof ran on scratch PostgreSQL or mocks,
 * and its first run found that no account created since 2026-04-27 could
 * join any Home Game (ONBOARDING_REQUIRED; Club Arena #13644).
 *
 * USAGE: node scripts/qualification/homeGamesLive.mjs <sessions file>
 * (written by home-games-qa-identity.mjs mint-sessions). Exit 1 on any failed
 * step; the JSON report names it. Run by
 * .github/workflows/home-games-live-check.yml.
 * ═══════════════════════════════════════════════════════════════════════════
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const SITE_ORIGIN = 'https://smarter.poker';
export const AUTH_ORIGIN = 'https://kuklfnapbkmacvwxktbh.supabase.co';
export const QA_SEAT = 5;
export const QA_SEARCH = 'Release Check';

/** Tomorrow's date in Chicago, YYYY-MM-DD: always a future game, never today. */
export function tomorrowInChicago(now = new Date()) {
  // Advance the local calendar date even on a 23 or 25 hour day.
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
}

/** An hour from now on the Chicago clock, to the minute: inside the check-in window. */
export function anHourFromNowInChicago(now = new Date()) {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .format(new Date(now.valueOf() + 3600000)).split(' ');
  return { scheduled_date: parts[0], start_time: parts[1] };
}

/** The board's view of one game: every seat number taken, and the caller's own. */
// hg_board's `mine` is the viewer's own reservation id on their seat and null
// on every other seat; it is never a boolean.
export function seatsOf(board, gameId) {
  const game = (board?.events || []).find((e) => e.id === gameId);
  if (!game) return null;
  const seats = (game.tables || []).flatMap((t) => (t.seats || []).map((s) => ({ table: t.id, seat: s.seat, mine: typeof s.mine === 'string' ? s.mine : null })));
  assert.equal(new Set(seats.map(s=>JSON.stringify([s.table,s.seat]))).size,seats.length,'duplicate table seat');
  const owned=seats.map(s=>s.mine).filter(Boolean);
  assert.equal(new Set(owned).size,owned.length,'duplicate reservation');
  return { taken: seats.map((s) => s.seat), mine: seats.filter((s) => s.mine).map((s) => s.seat), reservations: seats.map((s) => s.mine).filter(Boolean) };
}

async function call(session, method, route, body) {
  const res = await fetch(`${SITE_ORIGIN}${route}`, {
    method,
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 200) }; }
  return { status: res.status, json };
}

const PUBLIC_NIGHTS = '/api/public/home-games/imported';
/** A player's own buttons on one public bar night, each read back from the server and then undone. */
export async function playPublicNight(player, ask = call) {
  const say = async (body, status = 200) => {
    const { status: got, json } = await ask(player, 'POST', PUBLIC_NIGHTS, body);
    assert.equal(got, status, `${body.action}: ${json?.error || got}`);
    return json;
  };
  const mine = async () => {
    const { status, json } = await ask(player, 'GET', PUBLIC_NIGHTS + '?saved=1');
    assert.equal(status, 200, 'the player cannot read their own saved games');
    return json;
  };
  const { json: list } = await ask(player, 'GET', PUBLIC_NIGHTS + '?state=FL&bars=1&limit=20');
  const night = (list?.listings || []).find((row) => row.starts && !row.off);
  assert.ok(night, 'no public Florida night has a next date');
  const before = await mine();
  const has = (answer) => (answer.going || []).some(([id]) => id === night.id);
  try {
    await say({ action: 'save', ids: [night.id] });
    const going = await say({ action: 'going', id: night.id });
    assert.ok(going.going === true && going.players >= 1 && going.on_date === night.starts.slice(0, 10), 'Going did not come back with its night');
    await say({ action: 'alert', city: 'Largo', state: 'FL', new_games: true, weekly: true });
    await say({ action: 'settings', remind: false, ask_after: false });
    const kept = await mine();
    assert.ok(has(kept), 'the player\'s own Going was not kept');
    assert.ok(kept.alert?.city === 'Largo' && kept.alert.new_games === true && kept.alert.weekly === true, 'the town alert was not kept');
    assert.deepEqual(kept.settings, { remind: false, ask_after: false }, 'the message switches were not kept');
    assert.ok((kept.listings || []).some((row) => row.id === night.id), 'the saved game was not kept');
    await say({ action: 'visit', id: night.id, prize: 'nothing we know' }, 400);
  } finally {
    await Promise.all([say({ action: 'notgoing', id: night.id }), say({ action: 'unalert' }), say({ action: 'unsave', ids: [night.id] }),
      say({ action: 'settings', remind: before.settings?.remind ?? true, ask_after: before.settings?.ask_after ?? true })]);
  }
  const after = await mine();
  assert.ok(!has(after) && !after.alert && !(after.listings || []).some((row) => row.id === night.id), 'something the player took back is still there');
  return { night: night.id };
}

export async function runHomeGamesLiveCheck({ sessions, createClient, anonKey, log = () => {}, sleepMs = 1000 }) {
  const { host, player, groupId } = sessions;
  assert.ok(host?.access_token && player?.access_token && groupId, 'the sessions file is incomplete');
  const client = (s) => createClient(AUTH_ORIGIN, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${s.access_token}` } },
  });
  const hostDb = client(host); const playerDb = client(player);
  const board = async (db) => {
    const { data, error } = await db.rpc('hg_board', { p_group_id: groupId });
    if (error) throw new Error(`hg_board refused: ${error.message}`);
    return data;
  };
  const steps = [];
  const step = async (name, fn) => {
    const started = Date.now();
    try {
      const detail = await fn();
      steps.push({ name, ok: true, ms: Date.now() - started, ...(detail ? { detail } : {}) });
      log(`ok ${name}`);
      return detail;
    } catch (error) {
      steps.push({ name, ok: false, ms: Date.now() - started, error: String(error.message || error).slice(0, 400) });
      log(`FAILED ${name}: ${error.message}`);
      throw error;
    }
  };
  let gameId = null; let cancelled = false; let failure = null;
  try {
    // A fixture can change after the sessions are minted. Refuse to schedule
    // anything until both the community and the actual Commander view agree.
    await step('private member view withholds address, invitations and owner history', async () => {
      const member = await call(player, 'GET', '/api/commander/home-games/groups/' + encodeURIComponent(groupId));
      const room = member.json?.group;
      assert.ok(member.status === 200 && room?.id === groupId && room.is_private === true &&
        member.json.my_membership?.status === 'approved', 'fixture is not private or membership changed');
      assert.ok(!Object.hasOwn(member.json, 'settings_history') &&
        ['invite_code','address','street_address','latitude','longitude','zip_code','arrival_instructions']
          .every(key => !room[key]), 'owner data reached a player');
      for (const [db, expectedOwner] of [[hostDb,true],[playerDb,false]]) {
        const { data, error } = await db.rpc('hg_night', { p_group: groupId });
        assert.ok(!error && data?.private === true && data.owner === expectedOwner &&
          data.staff === expectedOwner && Array.isArray(data.posts), 'community permissions changed');
      }
    });
    await step('ordinary player cannot read staff operations', async () => {
      const denied=await call(player,'GET','/api/admin/pnm-search-gaps?home=1');
      assert.ok([401,403].includes(denied.status) && !denied.json?.home,'staff report access was not denied');
    });
    // Always before tomorrow evening in the Chicago fixture, even on DST weekends.
    const deadline = new Date(Date.now() + 6 * 3600000).toISOString();
    gameId = await step('host schedules tomorrow', async () => {
      const r = await call(host, 'POST', '/api/commander/home-games/events', {
        group_id: groupId, scheduled_date: tomorrowInChicago(), start_time: '20:00', rsvp_closes_at: deadline,
        title: 'Release Check', min_players: 2, max_players: 10, game_type: 'nlhe', stakes: '1/2',
      });
      assert.equal(r.status, 201, `schedule returned ${r.status}: ${JSON.stringify(r.json).slice(0, 200)}`);
      assert.ok(r.json?.event?.id, 'schedule returned no game');
      return r.json.event.id;
    });
    // Keep this after the id assignment so failure still cancels the fixture.
    await step('player sees the saved RSVP deadline without location details', async () => {
      const result = await call(player, 'GET', '/api/commander/home-games/events/' + encodeURIComponent(gameId));
      const game = result.json?.event;
      assert.ok(result.status === 200 && game?.id === gameId, 'player cannot read the scheduled game');
      assert.equal(Date.parse(game.rsvp_closes_at), Date.parse(deadline), 'RSVP deadline changed on readback');
      for (const row of [game, game.commander_home_groups]) {
        assert.ok(['address','street_address','latitude','longitude','zip_code','arrival_instructions']
          .every(key => !row?.[key]), 'private game location reached a player');
      }
    });
    await step('only staff receive the game night roster', async () => {
      for (const [db,staff] of [[hostDb,true],[playerDb,false]]) {
        const {data,error} = await db.rpc('hg_waitlist_offer',{p_game:gameId,p_action:'read',p_data:{}});
        assert.ok(!error && data?.ok && data.can_manage === staff, 'unexpected roster permissions');
        assert.ok([data.confirmed,data.waitlist,data.offers].every(Array.isArray), 'incomplete roster response');
        if (!staff) assert.ok(!data.confirmed.length && !data.waitlist.length && !data.offers.length,
          'other players reached the new player view');
      }
    });
    await step('Phase 5 policies, potluck, sponsored guests, and waitlist sweep respond with role boundaries', async () => {
      const hPol = await hostDb.rpc('hg_group_policy', { p_group: groupId, p_action: 'read', p_data: {} });
      assert.ok(!hPol.error && hPol.data?.group_id === groupId && hPol.data?.is_staff === true, 'host policy read failed');
      const pPol = await playerDb.rpc('hg_group_policy', { p_group: groupId, p_action: 'read', p_data: {} });
      assert.ok(!pPol.error && pPol.data?.group_id === groupId && pPol.data?.is_staff === false, 'player policy read leaked staff role');
      const pot = await hostDb.rpc('hg_potluck_manage', { p_game: gameId, p_action: 'list', p_data: {} });
      assert.ok(!pot.error && pot.data?.ok && Array.isArray(pot.data?.items), 'potluck list failed');
      const guests = await hostDb.rpc('hg_guest_sponsor_manage', { p_game: gameId, p_action: 'list', p_data: {} });
      assert.ok(!guests.error && Array.isArray(guests.data?.guests), 'guest sponsor list failed');
      const sweep = await hostDb.rpc('hg_waitlist_cascade_sweep', { p_game: gameId });
      assert.ok(!sweep.error && sweep.data?.game_id === gameId, 'waitlist sweep failed for host');
      const playerSweep = await playerDb.rpc('hg_waitlist_cascade_sweep', { p_game: gameId });
      assert.ok(Boolean(playerSweep.error), 'non-staff player was allowed to run waitlist sweep');
    });
    const tableId = await step('the game has a table', async () => {
      const list = await call(host, 'GET', `/api/home-games/tables?gameId=${gameId}`);
      assert.equal(list.status, 200, `tables returned ${list.status}: ${JSON.stringify(list.json).slice(0, 200)}`);
      const rows = Array.isArray(list.json?.data) ? list.json.data : (list.json?.data?.tables || []);
      const existing = rows.find((t) => t?.id || t?.table_id);
      if (existing) return existing.id || existing.table_id;
      const made = await call(host, 'POST', '/api/home-games/tables', { gameId, maxSeats: 10, format: 'cash' });
      assert.equal(made.status, 201, `open table returned ${made.status}: ${JSON.stringify(made.json).slice(0, 200)}`);
      return made.json.tableId;
    });
    const reservationId = await step(`player claims Seat ${QA_SEAT}`, async () => {
      const r = await call(player, 'POST', '/api/home-games/seats/claim', { tableId, seatNumber: QA_SEAT });
      assert.equal(r.status, 201, `claim returned ${r.status}: ${JSON.stringify(r.json).slice(0, 200)}`);
      assert.ok(r.json?.reservationId, 'claim returned no reservation');
      return r.json.reservationId;
    });
    await step('host and player boards show the seat', async () => {
      const h = seatsOf(await board(hostDb), gameId);
      const p = seatsOf(await board(playerDb), gameId);
      assert.ok(h && h.taken.includes(QA_SEAT), `host board does not show Seat ${QA_SEAT} taken`);
      assert.deepEqual(p?.mine, [QA_SEAT], `player board does not show Seat ${QA_SEAT} as theirs`);
      assert.deepEqual(p.reservations, [reservationId], 'the player board carries another reservation');
      assert.deepEqual(h.mine, [], 'the host board shows the player\'s seat as the host\'s own');
    });
    await step('the player\'s Seat Reserved alert arrives', async () => {
      for (let i = 0; i < 15; i += 1) {
        const { data, error } = await playerDb.from('notifications').select('id, data')
          .contains('data', { game_id: gameId, alert_kind: 'reserved' }).limit(1);
        if (error) throw new Error(`notifications read refused: ${error.message}`);
        if (data?.length) return { notification: data[0].id };
        await new Promise((r) => setTimeout(r, sleepMs));
      }
      throw new Error('no Seat Reserved alert reached the player within 15 seconds');
    });
    await step('Stream The Room answers the host and the player', async () => {
      const h = await call(host, 'POST', '/api/live/room-camera', { action: 'inspect', group: groupId });
      assert.equal(h.status, 200, `host inspect returned ${h.status}: ${JSON.stringify(h.json).slice(0, 200)}`);
      assert.equal(h.json?.host, true, 'the host is not the room camera host');
      const p = await call(player, 'POST', '/api/live/room-camera', { action: 'inspect', group: groupId });
      assert.equal(p.status, 200, `player inspect returned ${p.status}: ${JSON.stringify(p.json).slice(0, 200)}`);
      assert.notEqual(p.json?.host, true, 'the player was given the camera host role');
    });
    await step('player withdraws', async () => {
      const r = await call(player, 'POST', `/api/home-games/seats/${reservationId}/release`, {});
      assert.ok(r.status >= 200 && r.status < 300, `release returned ${r.status}: ${JSON.stringify(r.json).slice(0, 200)}`);
    });
    await step('both boards show the seat open again', async () => {
      const h = seatsOf(await board(hostDb), gameId);
      const p = seatsOf(await board(playerDb), gameId);
      assert.ok(h && !h.taken.includes(QA_SEAT), `host board still shows Seat ${QA_SEAT} taken`);
      assert.deepEqual(p?.mine || [], [], 'player board still shows a seat as theirs');
    });
  } catch (error) {
    failure = error;
  } finally {
    if (gameId) {
      try {
        await step('host cancels the game', async () => {
          const r = await call(host, 'DELETE', `/api/commander/home-games/events/${gameId}`);
          assert.equal(r.status, 200, `cancel returned ${r.status}: ${JSON.stringify(r.json).slice(0, 200)}`);
        });
        cancelled = true;
      } catch (error) {
        failure = failure || error;
      }
    }
  }
  if (!failure) {
    let tonight = null;
    const here = async (db) => {
      const game = ((await board(db))?.events || []).find((e) => e.id === tonight);
      assert.ok(game, 'the board does not show the game');
      return game.here || null;
    };
    try {
      await step('a player checks in once, and only the host can take it back', async () => {
        const made = await call(host, 'POST', '/api/commander/home-games/events', {
          group_id: groupId, ...anHourFromNowInChicago(), title: 'Release Check Arrival', min_players: 2, max_players: 10, game_type: 'nlhe', stakes: '1/2',
        });
        assert.equal(made.status, 201, `schedule returned ${made.status}: ${JSON.stringify(made.json).slice(0, 200)}`);
        tonight = made.json?.event?.id;
        assert.ok(tonight, 'schedule returned no game');
        const early = await playerDb.rpc('hg_player_here', { p_game: tonight });
        assert.match(String(early.error?.message), /SEAT_REQUIRED/, 'a player with no reply checked in');
        const reply = await call(player, 'POST', `/api/commander/home-games/events/${tonight}/rsvp`, { response: 'yes' });
        assert.ok(reply.status >= 200 && reply.status < 300, `reply returned ${reply.status}: ${JSON.stringify(reply.json).slice(0, 200)}`);
        assert.equal(await here(playerDb), null, 'the player was here before the tap');
        const first = await playerDb.rpc('hg_player_here', { p_game: tonight });
        assert.ok(!first.error && first.data?.ok === true && first.data.here && first.data.already === false, `check in refused: ${first.error?.message}`);
        const second = await playerDb.rpc('hg_player_here', { p_game: tonight });
        assert.ok(second.data?.already === true && second.data.here === first.data.here, 'a second tap was recorded again');
        assert.ok(await here(playerDb), 'the player board does not show the arrival');
        const group = await call(player, 'GET', '/api/commander/home-games/groups/' + encodeURIComponent(groupId));
        const undo = { p_game: tonight, p_member: group.json?.my_membership?.id };
        assert.ok(undo.p_member, 'no fixture membership');
        const refused = await playerDb.rpc('hg_undo_arrival', undo);
        assert.match(String(refused.error?.message), /HOST_ONLY/, 'a player took an arrival back');
        const undone = await hostDb.rpc('hg_undo_arrival', undo);
        assert.ok(!undone.error && undone.data?.ok === true, `the host could not take it back: ${undone.error?.message}`);
        assert.equal(await here(playerDb), null, 'the arrival is still shown');
      });
      await step('the player reads their own Ready To Host card', async () => {
        const { data, error } = await playerDb.rpc('hg_host_invite', { p_dismiss: false });
        assert.ok(!error && data?.ok === true && Object.hasOwn(data, 'invite'), `the card did not answer: ${error?.message}`);
      });
    } catch (error) {
      failure = error;
    } finally {
      if (tonight) {
        try {
          await step('host cancels the check-in game', async () => {
            const r = await call(host, 'DELETE', `/api/commander/home-games/events/${tonight}`);
            assert.equal(r.status, 200, `cancel returned ${r.status}: ${JSON.stringify(r.json).slice(0, 200)}`);
          });
        } catch (error) { failure = failure || error; }
      }
    }
  }
  if (!failure) {
    let searchId = null;
    const searches = async (name, args) => {
      const { data, error } = await playerDb.rpc(name, args);
      if (error) throw new Error(`${name} refused: ${error.message}`);
      return data;
    };
    try {
      await step('the saved search sweep checks the player\'s search', async () => {
        const tripFrom = new Date(Date.now() + 86400000).toISOString().slice(0,10);
        const tripTo = new Date(Date.now() + 4 * 86400000).toISOString().slice(0,10);
        const saved = await searches('hg_save_search', { p_name: QA_SEARCH, p_value: {
          search: '', sortBy: 'default', prefs: {},
          filters: { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'IL', tripCity: 'Chicago', tripFrom, tripTo, tripStakes: '' },
        }, p_seen: [] });
        searchId = saved?.searches?.find((s) => s.name === QA_SEARCH)?.id;
        assert.ok(searchId, 'the saved search did not come back');
        const stored = (await searches('hg_my_saved_searches')).searches.find(row => row.id === searchId);
        assert.equal(stored?.value?.filters?.tripCity, 'Chicago');
        assert.equal(stored.value.filters.tripFrom, tripFrom);
        assert.equal(stored.value.filters.tripTo, tripTo);
        assert.ok(!stored.hasLocation, 'a destination search kept a home position');
        if (saved.alertsPaused) return { paused: true };
        await searches('hg_set_saved_search_alerts', { p_id: searchId, p_on: true });
        for (let i = 0; i < 36; i += 1) {
          const now = await searches('hg_my_saved_searches');
          if (now.searches.find((s) => s.id === searchId)?.checked === true) return { checked: true };
          await new Promise((r) => setTimeout(r, sleepMs * 5));
        }
        throw new Error('the minute sweep did not finish a check within three minutes');
      });
    } catch (error) {
      failure = error;
    } finally {
      if (searchId) {
        try { await step('player removes the search', async () => { await searches('hg_remove_saved_search', { p_id: searchId }); }); }
        catch (error) { failure = failure || error; }
      }
    }
  }
  if (!failure) {
    try {
      await step('host verifies membership and a player cannot verify', async () => {
        const group = await call(player, 'GET', '/api/commander/home-games/groups/' + encodeURIComponent(groupId));
        const membershipId = group.json?.my_membership?.id;
        assert.ok(group.status === 200 && membershipId && group.json.my_membership.status === 'approved', 'no approved fixture membership');
        const endpoint = '/api/home-games/membership-proof';
        const issue = await call(player, 'POST', endpoint, { action: 'issue', groupId, membershipId });
        assert.equal(issue.status, 200, 'membership issuance');
        assert.ok(issue.json?.success && /^[A-F0-9]{32}$/.test(issue.json.code) && issue.json.validMs > 0, 'invalid proof');
        const verify = { action: 'verify', groupId, membershipId, code: issue.json.code };
        const match = await call(host, 'POST', endpoint, verify);
        assert.equal(match.status, 200, 'host verification');
        assert.ok(match.json?.success && match.json.membershipId === membershipId, 'membership mismatch');
        const refused = await call(player, 'POST', endpoint, verify);
        assert.equal(refused.status, 403, 'ordinary member must not verify');
      });
    } catch (error) { failure = error; }
  }
  if (!failure) {
    try { await step('a player saves a public bar night, says Going, sets a town alert, and takes it all back', () => playPublicNight(player)); }
    catch (error) { failure = error; }
  }
  return { ok: !failure, gameId, cancelled, steps, failure: failure ? String(failure.message || failure) : null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const file = process.argv[2];
    assert.ok(file && fs.existsSync(file), 'usage: homeGamesLive.mjs <sessions file>');
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    assert.ok(anonKey?.trim(), 'NEXT_PUBLIC_SUPABASE_ANON_KEY is required');
    assert.ok(!process.env.SUPABASE_SERVICE_ROLE_KEY, 'the live step must not hold the service credential');
    const { createClient } = await import('@supabase/supabase-js');
    const sessions = JSON.parse(fs.readFileSync(file, 'utf8'));
    const report = await runHomeGamesLiveCheck({ sessions, createClient, anonKey, log: (m) => console.log(m) });
    if (process.env.HOME_GAMES_LIVE_REPORT) fs.writeFileSync(process.env.HOME_GAMES_LIVE_REPORT, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
    if (!report.ok) process.exitCode = 1;
  } catch (error) {
    console.error('HOME_GAMES_LIVE_CHECK_FAILED:', error.message);
    process.exitCode = 1;
  }
}
