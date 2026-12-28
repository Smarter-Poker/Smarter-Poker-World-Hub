/**
 * One shared in-memory Home Game for browser specs.
 *
 * Several signed-in browser contexts are attached to the same room. Every
 * request a page makes is answered here from that one state: the seat RPCs
 * with the rules of hg_lineup_action (newest definition:
 * supabase/migrations/20261217183505_home_game_stale_move_is_refused.sql),
 * the board with the shape of hg_board (20261217031100_home_game_floor.sql),
 * and Supabase Realtime with a small Phoenix socket that sends the same
 * 'changed' broadcast hg_board_signal sends. The product components run
 * unmodified. Nothing leaves the local server and no session is real: the
 * token is fabricated and its socket is never forwarded.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { asJsonb } from '../../__tests__/helpers/jsonb.mjs';
import type { BrowserContext, Page, Route, WebSocketRoute } from '@playwright/test';

export const GROUP_ID = '22222222-2222-4222-8222-222222222222';
export const GAME_ID = '33333333-3333-4333-8333-333333333333';
export const TABLE_ID = '44444444-4444-4444-8444-444444444444';
export const PUBLIC_SLUG = 'fixture-home-game';
export const ZONE = 'America/Chicago';

export type Person = { id: string; name: string };
export const HOST: Person = { id: '11111111-1111-4111-8111-111111111101', name: 'Harper Host' };
export const ANA: Person = { id: '11111111-1111-4111-8111-111111111102', name: 'Ana Rivers' };
export const BEN: Person = { id: '11111111-1111-4111-8111-111111111103', name: 'Ben Stone' };
export const PEOPLE = [HOST, ANA, BEN];

type Reservation = { id: string; seat: number; user: string; arrival: string | null; late: string | null };
export type Change = { user: string; action: string; input: Record<string, any>; refused: string | null };
type Reply = { status: number; body: unknown };
type Link = { context: BrowserContext; person: Person | null; offline: boolean; dead: boolean; sockets: Set<WebSocketRoute>; board: number };

/** An accessible name, whole, in any capitalisation: labels are being moved to title case. */
export const called = (name: string) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

const dayIn = (days: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE }).format(new Date(Date.now() + days * 86_400_000));
const refuse = (code: string): never => { throw Object.assign(new Error(code), { refusal: code }); };

export class HomeGamesRoom {
  readonly date = dayIn(2);
  readonly capacity = 9;
  readonly start = new Date(`${this.date}T19:00:00-06:00`).toISOString();
  seats: Reservation[] = [];
  /** Times a player was marked as arrived. */
  arrivals = 0;
  replies = new Map<string, string>([[HOST.id, 'yes'], [ANA.id, 'yes'], [BEN.id, 'yes']]);
  /** Every seat change that reached the server, in order. */
  changes: Change[] = [];
  /** A change the server applied but whose answer never reached the phone. */
  loseNextAnswer = false;
  /** Saved searches per account, as the database functions keep them. */
  savedSearches = new Map<string, { id: string; name: string; value: any; seen: string[]; alerts: boolean; hasLocation: boolean; alertedAt: null }[]>();
  /** The staff switch for saved search alerts. */
  savedSearchAlertsPaused = false;
  private links = new Map<BrowserContext, Link>();
  private publicApi: Server | null = null;

  reserve(person: Person, seat: number) {
    const row = { id: randomUUID(), seat, user: person.id, arrival: null, late: null };
    this.seats.push(row);
    return row.id;
  }

  seatOf(person: Person) { return this.seats.find((s) => s.user === person.id) || null; }

  /** The database's one live update per change. */
  signal() {
    for (const link of this.links.values()) if (!link.offline) for (const ws of link.sockets) {
      ws.send(JSON.stringify([null, null, `realtime:hg-board-${GROUP_ID}`, 'broadcast', { type: 'broadcast', event: 'changed', payload: {} }]));
    }
  }

  /** A change made somewhere else (another device, or the other player). */
  elsewhere(person: Person, action: string, input: Record<string, any>) {
    this.apply(person.id, action, input);
    this.signal();
  }

  private apply(user: string, action: string, input: Record<string, any>) {
    const host = user === HOST.id;
    if (['move', 'release'].includes(action) && !host) refuse('HOST_ONLY');
    if (['yes', 'maybe', 'no'].includes(action)) {
      this.replies.set(user, action);
      if (action !== 'yes') this.seats = this.seats.filter((s) => s.user !== user);
      return;
    }
    if (action === 'claim') {
      const held = this.seats.find((s) => s.seat === input.seat);
      if (held && held.user !== user) refuse('SEAT_TAKEN');
      if (this.seats.some((s) => s.user === user && s.seat !== input.seat)) refuse('ALREADY_SEATED');
      if (!held) this.reserve(PEOPLE.find((p) => p.id === user)!, input.seat);
      this.replies.set(user, 'yes');
      return;
    }
    const row = this.seats.find((s) => s.id === input.reservation);
    if (!row || (row.user !== user && !host)) refuse('RESERVATION_INACTIVE');
    if (action === 'checkin') { if (!row!.arrival) { row!.arrival = new Date().toISOString(); this.arrivals += 1; } row!.late = null; }
    else if (action === 'late') {
      if (row!.user !== user || row!.arrival || row!.late) refuse('RESERVATION_INACTIVE');
      row!.late = new Date(Date.parse(this.start) + 15 * 60_000).toISOString();
    } else if (action === 'move') {
      if (input.from && (input.from.table !== TABLE_ID || input.from.seat !== row!.seat)) refuse('SEAT_CHANGED');
      if (this.seats.some((s) => s !== row && s.seat === input.seat)) refuse('SEAT_TAKEN');
      row!.seat = input.seat;
    } else if (action === 'release') {
      this.seats = this.seats.filter((s) => s !== row);
      this.replies.set(row!.user, 'no');
    } else refuse('UNKNOWN_ACTION');
  }

  /** One seat change as the server sees it: recorded, applied or refused, signalled. */
  change(user: string, action: string, input: Record<string, any>): Reply {
    const entry: Change = { user, action, input, refused: null };
    this.changes.push(entry);
    try {
      this.apply(user, action, input);
    } catch (error: any) {
      if (!error.refusal) throw error;
      entry.refused = error.refusal;
      return { status: 400, body: { code: 'P0001', message: error.refusal, details: null, hint: null } };
    }
    this.signal();
    return { status: 200, body: { ok: true, assigned: 0 } };
  }

  board(viewer: string) {
    const host = viewer === HOST.id;
    return {
      canReserve: true, preferred: null, placement: null,
      events: [{
        id: GAME_ID, title: 'Friday Night Holdem', date: this.date, time: '19:00:00', starts: this.start, host, closed: false,
        capacity: this.capacity, arrivalMinutes: null, offerMinutes: 10, paused: false, allocation: 'fifo', rolling: false, transfers: true,
        unassigned: host ? PEOPLE.filter((p) => this.replies.get(p.id) === 'yes' && !this.seatOf(p)).map((p) => ({ member: 'm-' + p.id, name: p.name, here: false })) : null,
        roster: null, exchange: null, nextNumber: 2, waiting: 0, interested: 0, interest: false,
        response: this.replies.get(viewer) || null, coming: [...this.replies.values()].filter((r) => r === 'yes').length,
        myQueue: null, queue: host ? [] : null,
        tables: [{
          id: TABLE_ID, number: 1, capacity: this.capacity, status: 'open_for_rsvp', layout: null, gameType: 'nlhe', stakes: '$1/$2', offers: [],
          seats: [...this.seats].sort((a, b) => a.seat - b.seat).map((s) => ({
            seat: s.seat, status: 'reserved', name: PEOPLE.find((p) => p.id === s.user)!.name, avatar: null,
            arrival: s.arrival, late: s.late, expires: null, onWay: false, away: null, guest: false, friend: false,
            ticket: host || s.user === viewer ? { eta: null, relief: false, access: false, deadline: null, confirmed: false, guestName: null } : null,
            manage: host ? s.id : null, mine: s.user === viewer ? s.id : null, shared: s.user === viewer ? false : null,
          })),
        }],
      }],
    };
  }

  private desk(viewer: string, game: string | null) {
    const staff = viewer === HOST.id;
    const yes = [...this.replies.values()].filter((r) => r === 'yes').length;
    return {
      ok: true, staff, owner: staff, zone: ZONE, game, people: [], pending: staff ? [] : null, profile: null, help: [], awards: null, items: [], season: null,
      games: [{ id: GAME_ID, title: 'Friday Night Holdem', scheduled_date: this.date, start_time: '19:00:00', status: 'scheduled', game_type: 'nlhe', stakes: '$1/$2' }],
      counts: staff && game ? { yes, minimum: 4, max: this.capacity, checked: this.seats.filter((s) => s.arrival).length, waiting: 0, reply: yes, unanswered: 0, late: this.seats.filter((s) => s.late).length, tables: 0, started: null, playing: 0 } : null,
      start: this.start, decision: new Date(Date.parse(this.start) - 180 * 60_000).toISOString(), minutes: 180, confirmed: null, published: null, recap: null, card: null,
      metrics: staff ? { completed: 0, cancelled: 0, queue: 0, promoted: 0, average: null, attendanceByCapacity: null, formats: null, times: null } : null,
      recent: staff ? { members: 3, new: 3, inactive30: 0, inactive60: 0, inactive90: 0, returning: 0 } : null,
    };
  }

  private nights(viewer: string) {
    const spot = this.seats.find((s) => s.user === viewer);
    return {
      events: [{
        id: GAME_ID, group_id: GROUP_ID, title: 'Friday Night Holdem', host_id: HOST.id, scheduled_date: this.date, start_time: '19:00:00', end_time: null,
        status: 'scheduled', game_type: 'nlhe', stakes: '$1/$2', timezone: ZONE, zone: ZONE, name: 'Fixture Home Game', club_code: 'FIXTURE1',
        my_rsvp: this.replies.get(viewer) || null, my_confirmed: true, arrived: !!spot?.arrival, queue: null, deadline: null, past: false,
        commander_home_groups: { name: 'Fixture Home Game', timezone: ZONE }, coming: 3, friends: 0,
        spot: spot ? { table: 1, seat: spot.seat, status: 'reserved' } : null, playing: 0, open: this.capacity - this.seats.length,
      }],
      rooms: [{ id: GROUP_ID, name: 'Fixture Home Game', code: 'FIXTURE1', pending: false }], invitations: [],
    };
  }

  group() {
    return {
      id: GROUP_ID, owner_id: HOST.id, updated_at: '2026-12-27T00:00:00Z', name: 'Fixture Home Game', description: 'A Friendly Weekly Game.', club_code: 'FIXTURE1', timezone: ZONE, is_active: true, is_private: true,
      default_game_type: 'nlhe', default_stakes: '$1/$2', max_players: 9, city: 'Austin', state: 'TX', requires_approval: true, member_count: 3, settings: {},
    };
  }

  private rpc(link: Link, name: string, args: any): unknown {
    const viewer = link.person?.id || '';
    if (name === 'hg_board') { link.board += 1; return this.board(viewer); }
    if (name === 'hg_game_desk') return this.desk(viewer, args.p_game);
    if (name === 'hg_my_nights') return this.nights(viewer);
    if (name === 'hg_continuity') return { until: null, source: null, matchingLayouts: 0, prior: `${this.date}T19:00:00`, canMove: true, away: 0 };
    if (name === 'hg_planner') return {
      success: true, templates: {}, visits: 1, links: [], messages: [], helpers: [], venues: {}, active: true,
      staff: viewer === HOST.id, owner: viewer === HOST.id,
      games: [{ id: GAME_ID, title: 'Friday Night Holdem', scheduled_date: this.date, status: 'scheduled' }],
    };
    if (name === 'rpc_hg_list_tournaments') return [];
    if (name === 'hg_group_savers') return { total: 3, savers: [{ user_id: ANA.id, display_name: ANA.name, avatar_url: null, created_at: '2026-01-01T00:00:00Z' }] };
    if (name === 'hg_my_saved_searches' || name === 'hg_save_search' || name === 'hg_import_saved_searches' || name === 'hg_remove_saved_search'
      || name === 'hg_mark_saved_search_seen' || name === 'hg_set_saved_search_alerts') return this.saved(viewer, name, args);
    return null;
  }

  /** The saved search functions: every call answers with the account's whole list. */
  private saved(viewer: string, name: string, args: any) {
    const list = this.savedSearches.get(viewer) || [];
    this.savedSearches.set(viewer, list);
    const radius = (value: any) => value?.filters?.radius != null && value.filters.radius !== '' && value.filters.radius !== 'Any';
    let imported: number | undefined;
    if (name === 'hg_save_search') {
      const old = list.find((s) => s.name === args.p_name);
      if (old) Object.assign(old, { value: args.p_value, seen: args.p_seen });
      else list.unshift({ id: randomUUID(), name: args.p_name, value: args.p_value, seen: args.p_seen, alerts: false, hasLocation: false, alertedAt: null });
    }
    if (name === 'hg_import_saved_searches') {
      imported = 0;
      for (const item of args.p_items) if (list.length < 8 && !list.some((s) => s.name === item.name)) {
        list.push({ id: randomUUID(), name: item.name, value: item.value, seen: item.events, alerts: false, hasLocation: false, alertedAt: null });
        imported += 1;
      }
    }
    if (name === 'hg_remove_saved_search') list.splice(0, list.length, ...list.filter((s) => s.id !== args.p_id));
    const target = list.find((s) => s.id === args.p_id);
    if (name === 'hg_mark_saved_search_seen' && target) target.seen = [...new Set([...args.p_seen, ...target.seen])];
    if (name === 'hg_set_saved_search_alerts' && target) {
      target.alerts = args.p_on === true;
      target.hasLocation = target.alerts && radius(target.value) && args.p_lat != null;
    }
    // Key order as jsonb returns it, not as the page sent it.
    return { limit: 8, alertsPaused: this.savedSearchAlertsPaused, searches: list.map((s) => ({ ...s, value: asJsonb(s.value) })), ...(imported == null ? {} : { imported }) };
  }

  private async answer(link: Link, route: Route, origin: string) {
    if (link.offline || link.dead) return route.abort('internetdisconnected');
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
      route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', ...headers }, body: JSON.stringify(body) });
    if (request.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    }
    const seatChange = async (action: string, input: Record<string, any>, shape: (reply: Reply) => unknown = (r) => r.body) => {
      const reply = this.change(link.person!.id, action, input);
      if (this.loseNextAnswer) { this.loseNextAnswer = false; return route.abort('connectionreset'); }
      return json(shape(reply), reply.status);
    };
    if (path.startsWith('/auth/v1/') && !link.person) return json({ code: 401, msg: 'not signed in' }, 401);
    if (path.startsWith('/auth/v1/')) return json(path.endsWith('/user') ? userOf(link.person!) : sessionOf(link.person!));
    if (path === '/rest/v1/rpc/hg_lineup_action') {
      const { p_action, p_input } = request.postDataJSON();
      return seatChange(p_action, p_input || {});
    }
    if (path.startsWith('/rest/v1/rpc/')) return json(this.rpc(link, path.split('/').pop()!, request.postDataJSON() || {}));
    if (path.startsWith('/rest/v1/')) return json([], 200, { 'content-range': '*/0' });
    if (url.origin === origin && path === '/api/home-games/seats/claim') {
      const body = request.postDataJSON();
      return seatChange('claim', { table: body.tableId, seat: body.seatNumber }, (r) => r.status === 200
        ? { success: true, reservationId: this.seatOf(link.person!)!.id } : { success: false, error: (r.body as any).message, message: 'That Seat Was Taken' });
    }
    if (url.origin === origin && path.startsWith('/api/commander/')) {
      if (path === '/api/commander/home-games/groups' && request.method() === 'GET') return json({ groups: [this.group()] });
      if (path === `/api/commander/home-games/groups/${GROUP_ID}`) return json({ success: true, group: this.group() });
      if (path === `/api/commander/home-games/groups/${GROUP_ID}/members`) {
        return json({ success: true, members: PEOPLE.map((p) => ({ id: 'm-' + p.id, user_id: p.id, status: 'approved', role: p.id === HOST.id ? 'owner' : 'member', joined_at: '2026-01-01T00:00:00Z', profiles: { display_name: p.name, avatar_url: null } })) });
      }
      if (path === '/api/commander/home-games/events') {
        return json({ success: true, events: [{ id: GAME_ID, group_id: GROUP_ID, title: 'Friday Night Holdem', scheduled_date: this.date, start_time: '19:00:00', status: 'scheduled', format: 'cash', game_type: 'nlhe', stakes: '$1/$2', max_players: 9, rsvp_yes: 3 }] });
      }
      return json({ success: true, data: { transactions: [] } });
    }
    if (url.origin === origin && path === '/api/public/home-games/' + PUBLIC_SLUG) {
      return json({ success: true, data: { group: { id: GROUP_ID } } });
    }
    if (url.origin === origin && path.startsWith('/api/')) return json({ success: true, data: [], groups: [], notifications: [], count: 0 });
    // The public page is rendered on the server from its own API, whose address
    // it takes from the forwarded host. Pointing that at the fixture keeps the
    // server render off every database too.
    if (url.origin === origin && this.publicApi && request.isNavigationRequest()) {
      const { port } = this.publicApi.address() as AddressInfo;
      return route.continue({ headers: { ...request.headers(), 'x-forwarded-host': `127.0.0.1:${port}`, 'x-forwarded-proto': 'http' } });
    }
    if (url.origin === origin) return route.continue();
    return route.abort();
  }

  private socket(link: Link, ws: WebSocketRoute) {
    if (link.offline || link.dead) { void ws.close({ code: 4000, reason: 'offline' }); return; }
    link.sockets.add(ws);
    ws.onClose((code, reason) => { link.sockets.delete(ws); void ws.close({ code, reason }); });
    ws.onMessage((raw) => {
      if (typeof raw !== 'string') return;
      const [join, ref, topic, event, payload] = JSON.parse(raw);
      const changes = (payload?.config?.postgres_changes || []).map((c: object, i: number) => ({ ...c, id: i + 1 }));
      ws.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'ok', response: event === 'phx_join' ? { postgres_changes: changes } : {} }]));
    });
  }

  /** Serves this room's public listing to the server-rendered public page. */
  async publish() {
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ success: true, data: this.listing() }));
    });
    await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
    this.publicApi = server;
  }

  async close() {
    const server = this.publicApi;
    this.publicApi = null;
    if (server) await new Promise((done) => { server.close(done); server.closeAllConnections(); });
  }

  private listing() {
    return {
      page: { id: 'page-1', slug: PUBLIC_SLUG, name: 'Fixture Home Game', description: 'A Friendly Weekly Game.', avatar_url: null, cover_url: null, city: 'Austin', state: 'TX', country: 'US', follower_count: 12, post_count: 1, view_count: 40, created_at: '2026-01-01T00:00:00Z' },
      group: {
        id: GROUP_ID, name: 'Fixture Home Game', host_verified: true, description: 'A Friendly Weekly Game In North Austin. New Players Welcome.', tagline: 'Friendly Weekly Game', default_game_type: 'nlhe', default_stakes: '$1/$2',
        typical_buyin_min: 100, typical_buyin_max: 400, max_players: 9, frequency: 'weekly', typical_day: 'Friday', typical_time: '19:00:00', member_count: 14, games_hosted: 22, club_code: 'FIXTURE1',
        website_url: 'https://example.invalid/a-long-website-address-for-a-home-game', created_at: '2026-01-01T00:00:00Z',
      },
      host: { id: HOST.id, display_name: HOST.name, avatar_url: null },
      upcoming_games: [
        { id: GAME_ID, title: 'Friday Night Holdem', description: 'Doors Open At Six Thirty.', game_type: 'nlhe', stakes: '$1/$2', format: 'cash', scheduled_date: this.date, start_time: '19:00:00', max_players: 9, min_players: 4, allow_guests: true, guest_limit: 1, rsvp_yes: 3, rsvp_seats: 3, status: 'scheduled', neighborhood: 'North Austin' },
        { id: '55555555-5555-4555-8555-555555555555', title: 'Saturday Deepstack Tournament', game_type: 'nlhe', stakes: '$60', format: 'tournament', structure: 'freezeout', starting_stack: 20000, buyin_min: 60, buyin_max: 60, scheduled_date: dayIn(3), start_time: '14:00:00', max_players: 18, rsvp_yes: 5, status: 'scheduled' },
      ],
      posts: [{ id: 'post-1', content: 'Seats Are Going Fast This Week.', content_type: 'text', like_count: 2, comment_count: 0, created_at: '2026-12-01T00:00:00Z', author: { id: HOST.id, display_name: HOST.name } }],
    };
  }

  /** Attaches this browser context, signed in as this person or signed out, and answers everything it asks. */
  async attach(context: BrowserContext, person: Person | null, baseURL: string) {
    const link: Link = { context, person, offline: false, dead: false, sockets: new Set(), board: 0 };
    this.links.set(context, link);
    await context.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => this.socket(link, ws));
    if (person) await context.addInitScript(({ session, origin }) => {
      // A map, share iframe or blocked navigation has no fixture session.
      if (location.origin !== origin || window.top !== window) return;
      localStorage.setItem('smarter-poker-auth', JSON.stringify(session));
      localStorage.setItem(`sp_firstrun_notif_v2_${session.user.id}`, String(Date.now()));
    }, { session: sessionOf(person), origin: new URL(baseURL).origin });
    await context.route('**/*', (route) => this.answer(link, route, new URL(baseURL).origin));
    return context.newPage();
  }

  private link(page: Page) {
    const link = this.links.get(page.context());
    if (!link) throw new Error('This page is not attached to the room');
    return link;
  }

  /** Boards this person's phone has fetched so far. */
  reads(page: Page) { return this.link(page).board; }

  /** The phone loses its signal: no request, no socket, navigator.onLine false. */
  async goOffline(page: Page) {
    const link = this.link(page);
    link.offline = true;
    await page.context().setOffline(true);
    for (const ws of [...link.sockets]) await ws.close({ code: 4000, reason: 'offline' });
    link.sockets.clear();
  }

  async goOnline(page: Page) {
    this.link(page).offline = false;
    await page.context().setOffline(false);
  }

  /** Bars on the screen, but no request gets an answer. Open sockets stay open and the browser still says online. */
  loseService(page: Page) { this.link(page).dead = true; }

  /** The phone says it is online again but nothing gets through yet. */
  async goOnlineWithoutService(page: Page) {
    this.loseService(page);
    await this.goOnline(page);
  }

  serviceReturns(page: Page) { this.link(page).dead = false; }
}

function userOf(person: Person) {
  return {
    id: person.id, aud: 'authenticated', role: 'authenticated', email: `${person.name.split(' ')[0].toLowerCase()}@example.invalid`,
    created_at: '2026-01-01T00:00:00.000Z', email_confirmed_at: '2026-01-01T00:00:00.000Z',
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: { full_name: person.name },
  };
}

function sessionOf(person: Person) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: person.id, role: 'authenticated', aud: 'authenticated', exp: expires_at })}.local-fixture-only`,
    refresh_token: 'local-fixture-only', token_type: 'bearer', expires_in: 3600, expires_at, user: userOf(person),
  };
}
