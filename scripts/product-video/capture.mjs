#!/usr/bin/env node
/**
 * Film the real product pages for the three product demo videos.
 *
 *   npx next dev --webpack -p 3471      (with placeholder Supabase values)
 *   CHROMIUM=/path/to/chrome node scripts/product-video/capture.mjs <slug> [...]
 *
 * Every picture is the product's own page, drawn by its own components, after
 * real taps on its own controls. Nothing signs in anywhere and nothing leaves
 * this machine: the calculator needs no account, and the Toke Tracker and Home
 * Games pages answer from in-memory sample records (the Home Games room is the
 * browser specs' shared fixture, e2e/fixtures/homeGamesRoom.ts). Every sample
 * room and person is named "Sample ...", and the video labels it Sample Data.
 *
 * Writes .cache/product-video/<slug>/<shot>.jpg and shots.json (where each
 * control is), which render.mjs turns into the film.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = createRequire(import.meta.url)('playwright');
const ORIGIN = process.env.PRODUCT_VIDEO_ORIGIN || 'http://localhost:3471';
// Optional folder of @fontsource packages, for a machine that cannot reach Google Fonts.
const FONTS = process.env.PRODUCT_VIDEO_FONTS || '';
const WIDTH = 460;

// ------------------------------------------------------------- the browser ---

/** Keep every request on this machine. The Arena deck comes from public/cards, the same house deck. */
async function localOnly(route) {
  const request = route.request();
  const url = new URL(request.url());
  const card = url.pathname.match(/cards\/4color\/([a-z]+)_(\w+)\.webp/);
  if (card) return route.fulfill({ contentType: 'image/png', body: readFileSync(join(ROOT, 'public', 'cards', `${card[1]}_${card[2]}.png`)) });
  if (url.pathname.startsWith('/__fonts/')) return route.fulfill({ contentType: 'font/woff2', body: readFileSync(join(FONTS, url.pathname.slice(9))) });
  if (url.origin !== ORIGIN) return route.abort();
  // The dev server's worker bundle uses eval, which the page's policy refuses.
  if (/worker/i.test(url.pathname) && url.pathname.endsWith('.js')) {
    const response = await route.fetch({ timeout: 200_000 });
    const headers = { ...response.headers() };
    delete headers['content-security-policy'];
    return route.fulfill({ response, headers });
  }
  return route.continue();
}

function fontCss() {
  if (!FONTS) return '';
  const faces = [['Rajdhani', 'rajdhani', [500, 600, 700]], ['Inter', 'inter', [400, 500, 600, 700, 800]], ['Roboto Condensed', 'roboto-condensed', [400, 600, 700, 800]]];
  return faces.flatMap(([family, pkg, weights]) => weights.flatMap((w) => [family, `${family} Fallback`].map((name) =>
    `@font-face{font-family:"${name}";font-weight:${w};src:url(/__fonts/${pkg}/files/${pkg}-latin-${w}-normal.woff2) format("woff2")}`))).join('');
}

const openContext = async (browser) => {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: 1700 }, deviceScaleFactor: 3, reducedMotion: 'reduce', serviceWorkers: 'block', bypassCSP: true, timezoneId: 'America/Chicago' });
  await context.addInitScript((css) => addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    // The dev server's own badge and the caret are not part of the product.
    style.textContent = `nextjs-portal{display:none!important}*{caret-color:transparent!important}${css}`;
    document.body.appendChild(style);
  }), fontCss());
  return context;
};

function camera(page, slug) {
  const folder = join(ROOT, '.cache', 'product-video', slug);
  mkdirSync(folder, { recursive: true });
  const shots = {};
  const boxOf = async (locator) => {
    const box = await locator.first().boundingBox();
    if (!box) throw new Error(`${slug}: nothing to film at ${locator}`);
    return box;
  };
  return {
    /** Photograph the page. `focus` frames these controls; `tap` is the control pressed next. */
    async shot(name, { focus, tap = null }) {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      const boxes = [];
      for (const locator of focus) boxes.push(await boxOf(locator));
      const x = Math.min(...boxes.map((b) => b.x)); const y = Math.min(...boxes.map((b) => b.y));
      const frame = { x, y, w: Math.max(...boxes.map((b) => b.x + b.width)) - x, h: Math.max(...boxes.map((b) => b.y + b.height)) - y };
      const t = tap && await boxOf(tap);
      await page.screenshot({ path: join(folder, `${name}.jpg`), type: 'jpeg', quality: 92 });
      shots[name] = { focus: frame, tap: t && { x: t.x + t.width / 2, y: t.y + t.height / 2 } };
      console.log(slug, name, JSON.stringify(shots[name].focus));
    },
    done(facts = {}) { writeFileSync(join(folder, 'shots.json'), JSON.stringify({ width: WIDTH, height: 1700, facts, shots }, null, 2)); },
  };
}

// --------------------------------------------------- PLO5 and PLO6 odds ---

const SUIT = { s: 'Spades', h: 'Hearts', d: 'Diamonds', c: 'Clubs' };

async function filmCalculator(browser) {
  const context = await openContext(browser);
  await context.route('**/*', localOnly);
  const page = await context.newPage();
  const film = camera(page, 'plo5-plo6-odds-calculator');
  const open = async (query = '') => {
    await page.goto(`${ORIGIN}/tools/poker-odds-calculator${query}`, { timeout: 240_000 });
    await page.waitForTimeout(4000);
    const bar = page.getByRole('button', { name: /dismiss|close/i }).filter({ visible: true });
    if (await bar.count()) await bar.first().click();
  };
  const panel = (name) => page.locator('.odds-panel').filter({ hasText: name }).first();
  const status = page.getByText(/^(Exact|Estimated) Equity/).first();
  const trigger = page.locator('.odds-game-trigger');
  const pick = async (code) => {
    const dialog = page.locator('dialog[open]').first();
    await dialog.getByRole('button', { name: new RegExp(`^${SUIT[code.at(-1)]}`) }).first().click();
    await dialog.getByRole('button', { name: new RegExp(`\\b${code.slice(0, -1)} Of ${SUIT[code.at(-1)]}`) }).first().click();
  };
  await open();
  await film.shot('open', { focus: [page.locator('.odds-masthead'), trigger], tap: trigger });
  await trigger.click();
  const plo5 = page.getByRole('menuitemradio', { name: 'PLO-5 Card' });
  await film.shot('menu', { focus: [trigger, page.locator('#odds-game-menu')], tap: plo5 });
  await plo5.click();
  const slot = page.getByRole('button', { name: 'Pick A Card For Hero' }).first();
  await film.shot('empty', { focus: [panel('Hero'), panel('Villain 1')], tap: slot });
  await slot.click();
  const dialog = page.locator('dialog[open]').first();
  await film.shot('picker', { focus: [dialog] });
  for (const code of ['As', 'Ks', 'Qh']) await pick(code);
  await film.shot('picking', { focus: [dialog] });
  for (const code of ['Jh', '10d', 'Ah', 'Ad', '9c', '8c', '7d']) await pick(code);
  if (await dialog.isVisible()) await page.keyboard.press('Escape');
  await page.getByText(/^Estimated Equity/).first().waitFor();
  const preflop = await status.innerText();
  await film.shot('preflop', { focus: [panel('Hero'), panel('Villain 1'), status], tap: null });
  await film.shot('board-empty', { focus: [panel('Board'), panel('Hero')], tap: page.getByRole('button', { name: /^Pick A Card For .*Board/ }) });
  await page.getByRole('button', { name: /^Pick A Card For .*Board/ }).first().click();
  for (const code of ['Kh', 'Qs', '4d']) await pick(code);
  await page.keyboard.press('Escape');
  await page.getByText(/^Exact Equity/).first().waitFor();
  await film.shot('flop', { focus: [panel('Board'), panel('Hero')] });
  await film.shot('flop-result', { focus: [panel('Hero'), panel('Villain 1'), status] });
  const flop = { status: await status.innerText(), hero: await panel('Hero').innerText(), villain: await panel('Villain 1').innerText() };
  await open('?game=plo6&h0=As,Ks,Qs,Jh,10h,9d&h1=Ah,Ad,8c,7c,6d,5d&h2=Kd,Kc,10c,9c,4s,3s&h3=8h,8s,7h,6s,5s,4c&board=Js,10s,2h');
  await page.getByText(/^Exact Equity/).first().waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await film.shot('plo6-top', { focus: [trigger, panel('Board'), panel('Hero')] });
  await film.shot('plo6-all', { focus: [panel('Villain 1'), panel('Villain 2'), panel('Villain 3')] });
  film.done({ preflop, flop, plo6: { status: await status.innerText(), hero: await panel('Hero').innerText() } });
  await context.close();
}

// ------------------------------------------------------- the Toke Tracker ---

const DEALER = '00000000-0000-4000-8000-000000000001';
const LIVE = { id: '7d38bc95-acdd-4a1d-8422-b48b11cbd206', user_id: DEALER, status: 'active', venue_name: 'Sample Room A', start_date: '2026-12-23', hourly_rate: 12 };
const EVENTS = [['a1', 'Sample Room A', '2026-08-14', [32, 41, 28, 55, 37, 44]], ['a2', 'Sample Room B', '2026-09-11', [60, 38, 52, 47]], ['a3', 'Sample Room A', '2026-10-09', [29, 46, 35, 50, 42]],
  ['a4', 'Sample Room C', '2026-11-06', [85, 64, 72, 58, 90]], ['a5', 'Sample Room B', '2026-12-04', [44, 39, 51, 48, 36, 57]]];

async function filmTokeTracker(browser) {
  const context = await openContext(browser);
  const user = { id: DEALER, role: 'authenticated', email: 'sample@example.invalid', user_metadata: {} };
  const events = EVENTS.map(([key, venue, date]) => ({ ...LIVE, id: `902e421d-386a-4ec9-816b-245a238fea${key}`, venue_name: venue, start_date: date, status: 'completed' }));
  const past = events.flatMap((event, i) => EVENTS[i][3].map((toke, j) => ({
    id: `past-${i}-${j}`, gig_id: event.id, user_id: DEALER, down_type: i === 3 ? 'tournament' : 'cash', game_type: i === 1 ? 'PLO' : 'Holdem', table_number: String(j + 3), toke_amount: toke,
    started_at: new Date(Date.parse(`${event.start_date}T18:00:00Z`) + j * 1_800_000).toISOString(), ended_at: new Date(Date.parse(`${event.start_date}T18:30:00Z`) + j * 1_800_000).toISOString(),
  })));
  // Two sample downs already dealt this shift, so the third is the one filmed.
  const start = Date.now() - 75 * 60_000;
  const live = [38, 45].map((toke, j) => ({ id: `live-${j}`, gig_id: LIVE.id, day_id: 'sample-day', user_id: DEALER, down_type: 'cash', game_type: 'Holdem', cash_stakes: '1/3', cash_variant: 'Holdem', table_number: String(j + 4), toke_amount: toke, down_multiplier: 1,
    started_at: new Date(start + j * 1_800_000).toISOString(), ended_at: new Date(start + (j + 1) * 1_800_000).toISOString() }));
  await context.addInitScript((user) => {
    // A fabricated local session: it is never sent anywhere but the answers below.
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const body = btoa(JSON.stringify({ sub: user.id, role: user.role, exp })).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    localStorage.setItem('smarter-poker-auth', JSON.stringify({ access_token: `e30.${body}.fixture`, refresh_token: 'fixture', expires_at: exp, expires_in: 3600, token_type: 'bearer', user }));
    sessionStorage.setItem('sp_auth_confirmed', '1');
    localStorage.setItem(`sp_firstrun_notif_v2_${user.id}`, String(Date.now()));
  }, user);
  await context.routeWebSocket(/realtime/, () => {});
  await context.route('**/*', localOnly);
  await context.route('**/auth/v1/**', (route) => route.fulfill({ json: user }));
  await context.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await context.route('**/rest/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split('/').pop();
    const one = /object/.test(request.headers().accept || '');
    const by = (name) => url.searchParams.get(name)?.replace(/^eq\./, '');
    if (request.method() !== 'GET') {
      if (table !== 'toke_downs') return route.fulfill({ json: [] });
      const data = request.postDataJSON() || {};
      if (request.method() === 'POST') {
        const row = { id: `live-${live.length}`, ended_at: null, ...(Array.isArray(data) ? data[0] : data) };
        live.push(row);
        return route.fulfill({ status: 201, json: one ? row : [row] });
      }
      const row = live.find((down) => down.id === by('id'));
      if (row) Object.assign(row, data);
      return route.fulfill({ json: row ? (one ? row : [row]) : [] });
    }
    if (table === 'profiles') return route.fulfill({ json: { id: DEALER, settings: {} } });
    if (table === 'toke_gigs') {
      if (by('id')) return route.fulfill({ json: [...events, LIVE].filter((event) => event.id === by('id')) });
      return route.fulfill({ json: by('status') === 'active' ? [LIVE] : events });
    }
    if (table === 'toke_downs') {
      let rows = by('gig_id') === LIVE.id ? live : past.filter((down) => !url.searchParams.get('gig_id')?.startsWith('eq.') || down.gig_id === by('gig_id'));
      if (url.searchParams.get('ended_at') === 'is.null') rows = rows.filter((down) => !down.ended_at);
      return route.fulfill({ json: rows });
    }
    if (table === 'toke_gig_days') return route.fulfill({ json: [{ id: 'sample-day', gig_id: LIVE.id, day_number: 1, ended_at: null }] });
    return route.fulfill({ json: [] });
  });
  const page = await context.newPage();
  const film = camera(page, 'poker-dealer-toke-tracker');
  const visit = async (path) => { await page.goto(`${ORIGIN}/hub/toke-tracker${path}`, { timeout: 240_000 }); await page.waitForTimeout(5000); };
  const button = (name) => page.getByRole('button', { name, exact: true });

  await visit('/shift');
  const heading = page.getByRole('heading', { name: 'Shift Tracker' }).first();
  await film.shot('shift-top', { focus: [heading, page.getByText('Venue Intel').first()] });
  const live1 = page.locator('.sd-panel').filter({ hasText: 'Live Event' }).first();
  await film.shot('shift', { focus: [live1] });
  await film.shot('shift-add', { focus: [heading], tap: button('Add + · Down') });
  await button('Add + · Down').click();
  const add = page.getByRole('dialog', { name: 'Add Down' });
  await add.getByLabel('Stakes').selectOption('2/5');
  await film.shot('add-down', { focus: [add], tap: add.getByLabel('Table Number') });
  await add.getByLabel('Table Number').fill('6');
  const begin = add.getByRole('button', { name: 'Start Down' });
  await film.shot('add-down-filled', { focus: [add], tap: begin });
  await begin.click();
  await add.waitFor({ state: 'hidden' });
  await page.waitForTimeout(1000);
  // The down was dealt for its half hour before the dealer rotates.
  live.at(-1).started_at = new Date(Date.now() - 14 * 60_000).toISOString();
  await visit('/shift');
  const end = button('End');
  await film.shot('running', { focus: [live1], tap: end });
  await end.click();
  const ending = page.getByRole('dialog', { name: 'End Down' });
  await ending.getByLabel('Tokes Received ($)').fill('52');
  await film.shot('end-down', { focus: [ending], tap: ending.getByRole('button', { name: 'End Down' }) });
  await ending.getByRole('button', { name: 'End Down' }).click();
  await page.waitForTimeout(1500);
  await film.shot('ended', { focus: [live1] });

  await visit('/analytics');
  const overview = page.locator('.sd-panel').filter({ hasText: 'Career Tokes' }).first();
  await film.shot('analytics', { focus: [overview] });
  await film.shot('analytics-chart', { focus: [page.getByRole('region', { name: 'Earnings Breakdown' })] });
  await visit('/venues');
  await film.shot('venues', { focus: [page.getByRole('region', { name: 'Venue Performance' })] });
  await visit('/vault?tab=tax');
  await film.shot('tax', { focus: [page.locator('#tax-summary-title'), page.locator('#tax-summary-print-root').getByText('$472.00').filter({ visible: true })], tap: page.getByRole('button', { name: 'Print Or Save Tax Summary As PDF' }) });
  film.done({ career: await page.locator('#tax-summary-print-root').innerText() });
  await context.close();
}

// ----------------------------------------------------------- Home Games ---

/** Two halves, so a small machine can restart its dev server between them. */
async function filmHomeGames(browser, half) {
  const fixture = await import('../../e2e/fixtures/homeGamesRoom.ts');
  const { HOST, ANA, BEN, GROUP_ID, GAME_ID, PUBLIC_SLUG, HomeGamesRoom } = fixture;
  HOST.name = 'Sample Host'; ANA.name = 'Player A'; BEN.name = 'Player B';
  const room = new HomeGamesRoom();
  // Say "Sample" where the test fixture says "Fixture", and claim no audience.
  const wrap = (name, change) => { const real = room[name].bind(room); room[name] = (...args) => { const value = real(...args); change(value); return value; }; };
  wrap('group', (g) => { g.name = 'Sample Home Game'; g.club_code = 'SAMPLE'; });
  wrap('nights', (n) => { for (const e of n.events) { e.name = e.commander_home_groups.name = 'Sample Home Game'; e.club_code = 'SAMPLE'; } n.rooms[0].name = 'Sample Home Game'; });
  wrap('listing', (l) => {
    Object.assign(l.page, { name: 'Sample Home Game', follower_count: 0, view_count: 0, post_count: 0 });
    Object.assign(l.group, { name: 'Sample Home Game', club_code: 'SAMPLE', website_url: null, member_count: 3, games_hosted: 0 });
    l.posts = [];
  });
  room.reserve(BEN, 2);
  await room.publish();
  const visit = async (person, path) => {
    const context = await openContext(browser);
    const page = await room.attach(context, person, ORIGIN);
    if (FONTS) await context.route('**/__fonts/**', localOnly);
    await page.goto(`${ORIGIN}${path}`, { timeout: 240_000 });
    await page.waitForTimeout(7000);
    return page;
  };
  const slug = 'home-poker-games';
  const folder = join(ROOT, '.cache', 'product-video', slug);
  const file = join(folder, 'shots.json');
  const all = half === 'host' && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).shots : {};
  const take = async (page, plan) => {
    const c = camera(page, slug);
    await plan(c);
    c.done();
    Object.assign(all, JSON.parse(readFileSync(join(folder, 'shots.json'), 'utf8')).shots);
  };
  const centre = (locator) => locator.first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const lineup = (page) => page.getByRole('region', { name: 'Game Lineup' });
  const seats = (page) => lineup(page).getByRole('group', { name: /^Table 1 Seats/i });
  const seat = (page, n) => seats(page).getByRole('button', { name: new RegExp(`^Seat ${n},`, 'i') });
  const exact = (name) => new RegExp(`^${name}$`, 'i');

  if (half === 'player') {
  const listing = await visit(null, `/hub/home-games/${PUBLIC_SLUG}`);
  await take(listing, async (c) => {
    const upcoming = listing.getByText('Friday Night Holdem', { exact: true }).last();
    await c.shot('listing', { focus: [listing.getByText('Verified Host').first(), listing.getByRole('button', { name: /^Message Host$/i }).first()] });
    await upcoming.scrollIntoViewIfNeeded();
    await listing.evaluate(() => window.scrollBy(0, 700));
    await c.shot('schedule', { focus: [listing.getByText('Friday Night Holdem', { exact: true }).last(), listing.getByText('Max Players').last()] });
  });
  await listing.context().close();

  const player = await visit(ANA, '/hub/my-poker-nights');
  await take(player, async (c) => {
    const rsvp = player.getByRole('button', { name: /^RSVP And Pick A Seat$/i });
    await c.shot('nights', { focus: [player.getByText(/Friday Night Holdem · Sample Home Game/).first(), rsvp], tap: rsvp });
    await rsvp.click();
    await seats(player).waitFor();
    await centre(seats(player));
    await c.shot('table', { focus: [seats(player)], tap: seat(player, 5) });
    await seat(player, 5).click();
    const dialog = player.getByRole('dialog');
    await c.shot('lock', { focus: [dialog], tap: dialog.getByRole('button', { name: exact('Lock It Up') }) });
    await dialog.getByRole('button', { name: exact('Lock It Up') }).click();
    await player.waitForTimeout(1500);
    await centre(seats(player));
    await c.shot('locked', { focus: [seats(player)] });
  });
  await player.context().close();
  } else {
  room.reserve(ANA, 5);

  const host = await visit(HOST, `/hub/commander/home-games/${GROUP_ID}/manage?tab=night&lineupEvent=${GAME_ID}`);
  await take(host, async (c) => {
    const counts = [host.getByText(/^\d+\s*Confirmed$/).first(), host.getByText(/^\d+\s*Running Late$/).first()];
    await c.shot('desk', { focus: [host.getByText('NLHE · $1/$2').first(), ...counts] });
    await host.getByText('Host Seat Controls', { exact: true }).click();
    const row = lineup(host).locator('summary').filter({ hasText: 'Table 1 · Seat 5 · Player A' });
    await centre(row);
    await row.click();
    const box = row.locator('xpath=..');
    const arrive = box.getByRole('button', { name: /^Check In Player$/i });
    await c.shot('controls', { focus: [box], tap: arrive });
    await arrive.click();
    await host.waitForTimeout(1500);
    await centre(seats(host));
    await c.shot('host-table', { focus: [seats(host)] });
    await host.evaluate(() => window.scrollTo(0, 0));
    const refresh = host.getByRole('button', { name: 'Refresh Details' });
    if (await refresh.count()) await refresh.click();
    await host.waitForTimeout(1500);
    await c.shot('desk-after', { focus: counts });
  });
  await host.context().close();
  }
  await room.close();
  writeFileSync(join(folder, 'shots.json'), JSON.stringify({ width: WIDTH, height: 1700, facts: {}, shots: all }, null, 2));
}

const FILMS = { 'plo5-plo6-odds-calculator': filmCalculator, 'poker-dealer-toke-tracker': filmTokeTracker, 'home-poker-games:player': (b) => filmHomeGames(b, 'player'), 'home-poker-games:host': (b) => filmHomeGames(b, 'host') };
const wanted = process.argv.slice(2);
if (FONTS && !existsSync(FONTS)) throw new Error(`no fonts at ${FONTS}`);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
try {
  for (const [slug, film] of Object.entries(FILMS)) if (!wanted.length || wanted.some((w) => slug === w || slug.startsWith(`${w}:`))) await film(browser);
} finally {
  await browser.close();
}
