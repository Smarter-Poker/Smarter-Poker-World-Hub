/**
 * How many poker rooms Smarter.Poker lists: the SNAPSHOT and the rules.
 *
 * The live figures come from the database. src/lib/server/venueStats.mjs reads
 * them at request or ISR time, and every page and API that can run server code
 * shows those. This module is what remains when that is not possible:
 *
 *   - the fallback when the database cannot be read (an outage, a build
 *     without credentials);
 *   - the label in client-only components and static files that cannot query
 *     (scripts/refresh-venue-claims.mjs rewrites public/ from live data at
 *     every production build; the committed copy is this snapshot).
 *
 * The AI corpus (src/lib/seo/markdownIngestion.mjs, the .md routes, the
 * llms-*.txt routes) reads its counts through src/lib/venueClaims.mjs, and its
 * routes render inside renderWithLiveVenueStats() from venueStats, so it
 * states the live read too; outside that scope it states this snapshot.
 *
 * The snapshot must never claim more than the database holds. That is not a
 * promise kept by hand any more: scripts/check-venue-count-snapshot.mjs
 * compares every figure below with the live directory in CI (CHECK 25,
 * scripts/ci/check-live-contracts.mjs) and FAILS when the snapshot is above
 * live, so a shrinking directory cannot leave a stale over-claim behind (the
 * Vercel build reports the same comparison as a warning). When it only
 * WARNS (the directory grew past the next floor) raise the snapshot with
 * `node scripts/check-venue-count-snapshot.mjs --print` and paste its output.
 *
 * Every page, CTA, SEO summary, JSON-LD string and AI-facts endpoint that
 * states a room or venue count imports it from here or from venueStats. Do
 * not type a room count anywhere else: __tests__/the-room-count-is-real.law.test.mjs
 * fails the build if a hard-coded one appears in src/ or pages/.
 *
 * WHAT IS COUNTED: listed poker rooms, the rows the venue directory serves
 * (src/lib/poker-near-me/listedRooms.mjs). Read-only against Supabase project
 * kuklfnapbkmacvwxktbh on 2026-11-28 (UTC):
 *
 *   l = SELECT * FROM poker_venues
 *       WHERE is_active AND is_suppressed = false AND id <> 3109
 *         AND canonical_venue_id IS NULL
 *         AND venue_type NOT IN ('series','tour','home_game');
 *
 *   SELECT count(*) FROM l;  -- 473
 *
 * The first snapshot was 471, not 473: ids 2834 (Charity Series of Poker)
 * and 2835 (Poker For Good) are tournament series that were stored as
 * venue_type 'charity' with state 'MULTI'; 20261128112757 reclassified them
 * as 'series'. The snapshot is now 470: 20261128164731 retired the listed
 * duplicates 2037 and 1948 (FL) and 1892 (RI), 20261128164646 retired the
 * already-hidden 3435, and Missouri's two rooms were added
 * (.agent/audits/2026-11-28-venue-directory-migrations-installed.md).
 * It is now 467: 20261129220522 retired 2488 (ID, live poker barred by
 * federal courts), 1973 (MI, host bar closed) and 2457 (TX, no such club)
 * (.agent/audits/2026-11-29-pnm-collectors-and-venue-websites.md).
 * Re-read 2026-11-30 (UTC): 465 listed rooms, independently matched to the
 * live public directory projection. The checked-in directory pair and all
 * per-state/per-game constants were refreshed from that same public read.
 * It is now 454 (2026-11-30): 20261130040950 and 20261130043940 merged the
 * duplicate Atlantis (1992), Mardi Gras (2478) and G's Charity (1967) rows
 * into their canonical rooms and retired eight casinos with no live poker
 * room (2303 Harrah's Philadelphia, 2329, 2470, 2481, 2165, 2178, 2489,
 * 2317) and one closed room (2241 Ocala); 1982 moved from MI to OH. The
 * count also leaves out self-registered rooms not yet verified (one, IL),
 * which the directory no longer lists publicly.
 * It is now 519 (2026-12-01): 20261201115029 listed the 57 PokerAtlas rooms
 * the directory never had (Caesars Palace, Golden Nugget Las Vegas, JACK
 * Cleveland and others) and verified seven suppressed address-less rows
 * (MGM Grand, Mohegan Sun, Beau Rivage and others), retiring their duplicates.
 * It was 536 after 20261201130400 listed 17 more PokerAtlas rooms; it is now
 * 534: 20261201153750 retired Harveys Lake Tahoe (2177, now Caesars Tahoe 2057)
 * and Sarasota Kennel Club (2256, the One-Eyed Jacks room 1950) as duplicates.
 * It was 525 on 2026-12-05 and is lowered to 524 (IL 13 -> 12) ahead of the
 * pnm_ migration that retires Chicago Charitable Games (2802) into CCG Poker
 * (3479), the listed row for the same room at 7800 Kingery Hwy, Willowbrook
 * that already carries its PokerAtlas page: lowered first, as
 * docs/runbooks/pnm-local-collectors.md orders it.
 * The 2026-12-30 live read after the directory sweep counted 520 rooms, 32 in Nevada and 178 with verification dates.
 * 2026-12-31: 519 and 94 in Texas, after 1829 Texas Card House Austin was retired
 * as a duplicate of 1920 TCH Social Austin (same address and phone).
 * 2027-01-01: 518 and 24 in Montana. The Missoula VFW room gave up its card license.
 * Lowering a state means lowering this total in the same change; a law adds them up.
 * 394 carry a verification date after 20261231102500 read 236 more on their own sites.
 * 2027-01-01: 518 listed rooms (24 in Montana; 403 NLH, 166 PLO).
 * CI fails on any figure above live; one below live is only a warning.
 *
 * The first version of this module (2026-11-28, PRs #3210/#3224) counted
 * every active, unsuppressed row (564) and called it the directory. 77 of
 * those rows are tournament series, 13 are tours and 1 is the excluded
 * duplicate 3109, none of which the directory serves, so "560+ Poker Rooms"
 * still counted 90 events as rooms. Counted the way the directory serves
 * them, there were 473 (471 without the two series above); 470 now, label 470+.
 */

/** Listed rooms on the snapshot date (the directory's own total). */
export const VERIFIED_LISTED_VENUES = 518;

/** Date (UTC) the snapshot was read. */
export const VENUE_COUNT_VERIFIED_AT = '2027-01-01';

/**
 * The public floor rule: a claim rounds DOWN, so it can never exceed the data.
 * 473 -> 470, 135 -> 130, 9 -> 9 (below ten the exact number is the floor).
 */
export function venueFloor(n) {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  return v >= 10 ? Math.floor(v / 10) * 10 : v;
}

/** "470+" for 473; "9" for 9 (an exact small count needs no plus). */
export function venueFloorLabel(n) {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  return v >= 10 ? `${venueFloor(v)}+` : String(v);
}

/**
 * Owner instruction (2026-12-23): every user-facing total venue count is "500+".
 * Per-state and per-game counts keep their own figures. The listed snapshot
 * stays the exact directory total for internal reads.
 */
export const PUBLIC_VENUE_TOTAL = 500;

/** The public floor used in "500+" claims. Never above the listed snapshot. */
export const VENUE_COUNT = PUBLIC_VENUE_TOTAL;

/** The label every page shows for the national venue total. */
export const VENUE_COUNT_LABEL = `${VENUE_COUNT}+`;

/** "500+" when the directory holds at least 500 listed rooms; otherwise the old floor. */
export function publicVenueTotalLabel(listed) {
  const n = Math.max(0, Math.floor(Number(listed) || 0));
  return n >= PUBLIC_VENUE_TOTAL ? VENUE_COUNT_LABEL : venueFloorLabel(n);
}

/** 500 when the directory holds at least 500 listed rooms; otherwise the old floor. */
export function publicVenueTotalFloor(listed) {
  const n = Math.max(0, Math.floor(Number(listed) || 0));
  return n >= PUBLIC_VENUE_TOTAL ? PUBLIC_VENUE_TOTAL : venueFloor(n);
}

/*
 * ── Facts about the listed set (same read, same l) ─────────────────────────
 */

/**
 * Listed rooms that carry a last_verified_at date. This is the ONLY number
 * the word "Verified" may describe: "560+ Verified Poker Rooms" claimed every
 * room had been checked, and only these had.
 *
 *   SELECT count(*) FROM l WHERE last_verified_at IS NOT NULL;  -- 69
 */
export const VERIFIED_VENUE_COUNT = 394;

/**
 * Listed rooms per US state (two-letter code).
 *
 *   SELECT state, count(*) FROM l WHERE state ~ '^[A-Z]{2}$' GROUP BY state ORDER BY state;
 *
 * The only listed rows without a two-letter state code were 2834 and 2835
 * (state 'MULTI'), left out of the snapshot as series (see the top). The
 * state-code test in venueStats still excludes any such pseudo-state.
 * Every listed row has country = 'US'.
 */
export const LISTED_VENUES_BY_STATE = Object.freeze({
  AR: 1, AZ: 7, CA: 65, CO: 7, CT: 2, DE: 2, FL: 28, GA: 1, IA: 5, IL: 12,
  IN: 8, KS: 3, KY: 8, LA: 9, MA: 2, MD: 5, ME: 1, MI: 27, MN: 9, MO: 5,
  MS: 8, MT: 24, NC: 5, ND: 3, NE: 1, NH: 12, NJ: 3, NM: 3, NV: 32, NY: 7,
  OH: 21, OK: 10, OR: 21, PA: 11, RI: 1, SD: 5, TX: 94, VA: 5, WA: 38, WI: 3,
  WV: 3, WY: 1,
});

/** Listed rows whose state is not a US state code. */
export const LISTED_VENUES_WITHOUT_STATE = 0;

/**
 * US states with at least one listed room.
 *
 *   SELECT count(DISTINCT state) FROM l WHERE state ~ '^[A-Z]{2}$';  -- 40 (Idaho's only room was retired 2026-11-29)
 *
 * The MULTI / Tour pseudo-states belonged to series and tour rows, which are
 * not listed rooms, so they never reach this count.
 */
export const VENUE_STATE_COUNT = Object.keys(LISTED_VENUES_BY_STATE).length;

/** Listed rooms in one state (0 when the given table lists none there). */
export function listedVenueCount(stateCode, byState = LISTED_VENUES_BY_STATE) {
  return (byState || LISTED_VENUES_BY_STATE)[String(stateCode || '').toUpperCase()] || 0;
}

/** "12 Listed Rooms" / "1 Listed Room" / "0 Listed Rooms" for a state. */
export function listedVenueLabel(stateCode, byState = LISTED_VENUES_BY_STATE) {
  const n = listedVenueCount(stateCode, byState);
  return `${n} Listed ${n === 1 ? 'Room' : 'Rooms'}`;
}

/*
 * Rooms by game. games_offered is filled on 439 of the 470 listed rows, so
 * each figure is a floor: at least this many listed rooms say they spread it.
 * Re-read 2026-11-28 after 20261128164501 filled 58 empty lists from each
 * room's own saved PokerAtlas catalog (it was 401 of 473: 338, 135, 31, 20).
 *
 *   SELECT count(*) FILTER (WHERE 'NLH' = ANY(games_offered))  AS nlh,   -- 379
 *          count(*) FILTER (WHERE 'PLO' = ANY(games_offered))  AS plo,   -- 154
 *          count(*) FILTER (WHERE games_offered && ARRAY['Limit HE','Limit','Mixed','7-Stud'])
 *                                                               AS limit_mixed, -- 47
 *          count(*) FILTER (WHERE 'Mixed' = ANY(games_offered)) AS mixed  -- 23
 *   FROM l;
 *
 * Re-read with the complete listed set on 2026-11-30 (UTC): NLH 383, PLO 157,
 * limit or mixed 52, and mixed 25.
 *
 * Big O, Stud and bomb pots are too thin or absent to state a count, and no
 * venue column records bad beat jackpots, so none of those carries a number.
 */
export const VENUES_SPREADING_NLH = 403;
export const VENUES_SPREADING_PLO = 166;
export const VENUES_SPREADING_LIMIT_OR_MIXED = 96;
export const VENUES_SPREADING_MIXED = 38;

/** The games_offered tags each per-game count matches (shared with venueStats). */
export const GAME_COUNT_TAGS = Object.freeze({
  nlh: Object.freeze(['NLH']),
  plo: Object.freeze(['PLO']),
  limitOrMixed: Object.freeze(['Limit HE', 'Limit', 'Mixed', '7-Stud']),
  mixed: Object.freeze(['Mixed']),
});

/** Public floors for the counts above, rounded down. */
export const NLH_VENUE_LABEL = venueFloorLabel(VENUES_SPREADING_NLH);
export const PLO_VENUE_LABEL = venueFloorLabel(VENUES_SPREADING_PLO);
export const LIMIT_MIXED_VENUE_LABEL = venueFloorLabel(VENUES_SPREADING_LIMIT_OR_MIXED);
export const MIXED_VENUE_LABEL = venueFloorLabel(VENUES_SPREADING_MIXED);

/** Rooms-by-game directory slug -> listed-room floor, where one exists. */
export const VENUE_FLOOR_BY_GAME_SLUG = Object.freeze({
  'no-limit-holdem': NLH_VENUE_LABEL,
  'pot-limit-omaha': PLO_VENUE_LABEL,
  'mixed-games-and-horse': MIXED_VENUE_LABEL,
});

/**
 * The snapshot in the same shape venueStats returns for live data, so a page
 * renders one object whichever source answered.
 */
export function buildVenueStats({
  listed,
  verified,
  byState,
  withoutState,
  games,
  source,
  readAt,
}) {
  const states = Object.freeze({ ...(byState || {}) });
  const g = games || {};
  return Object.freeze({
    source,
    readAt,
    listed,
    floor: publicVenueTotalFloor(listed),
    label: publicVenueTotalLabel(listed),
    verified,
    byState: states,
    withoutState,
    stateCount: Object.keys(states).length,
    games: Object.freeze({
      nlh: g.nlh, plo: g.plo, limitOrMixed: g.limitOrMixed, mixed: g.mixed,
    }),
    gameLabels: Object.freeze({
      nlh: venueFloorLabel(g.nlh),
      plo: venueFloorLabel(g.plo),
      limitOrMixed: venueFloorLabel(g.limitOrMixed),
      mixed: venueFloorLabel(g.mixed),
    }),
  });
}

export const SNAPSHOT_VENUE_STATS = buildVenueStats({
  source: 'snapshot',
  readAt: VENUE_COUNT_VERIFIED_AT,
  listed: VERIFIED_LISTED_VENUES,
  verified: VERIFIED_VENUE_COUNT,
  byState: LISTED_VENUES_BY_STATE,
  withoutState: LISTED_VENUES_WITHOUT_STATE,
  games: {
    nlh: VENUES_SPREADING_NLH,
    plo: VENUES_SPREADING_PLO,
    limitOrMixed: VENUES_SPREADING_LIMIT_OR_MIXED,
    mixed: VENUES_SPREADING_MIXED,
  },
});

/**
 * Every way the snapshot can claim MORE than live data. An empty list means
 * every snapshot figure is at or below the database.
 */
export function snapshotOverClaims(live, snapshot = SNAPSHOT_VENUE_STATS) {
  const out = [];
  if (snapshot.floor > live.listed) out.push(`label ${snapshot.label} exceeds ${live.listed} live listed rooms`);
  if (snapshot.verified > live.verified) out.push(`verified ${snapshot.verified} exceeds ${live.verified} live`);
  if (snapshot.stateCount > live.stateCount) out.push(`state count ${snapshot.stateCount} exceeds ${live.stateCount} live`);
  for (const [code, n] of Object.entries(snapshot.byState)) {
    const l = live.byState[code] || 0;
    if (n > l) out.push(`${code} ${n} exceeds ${l} live`);
  }
  for (const k of Object.keys(snapshot.games)) {
    if (venueFloor(snapshot.games[k]) > (live.games[k] || 0)) {
      out.push(`${k} floor ${snapshot.gameLabels[k]} exceeds ${live.games[k] || 0} live`);
    }
  }
  return out;
}

/** Figures where live has moved past the snapshot (the snapshot is stale low). */
export function snapshotBehind(live, snapshot = SNAPSHOT_VENUE_STATS) {
  const out = [];
  if (live.floor > snapshot.floor) out.push(`live label ${live.label} is above snapshot ${snapshot.label}`);
  if (live.verified !== snapshot.verified) out.push(`verified live ${live.verified} vs snapshot ${snapshot.verified}`);
  if (live.stateCount !== snapshot.stateCount) out.push(`state count live ${live.stateCount} vs snapshot ${snapshot.stateCount}`);
  for (const [code, n] of Object.entries(live.byState)) {
    if ((snapshot.byState[code] || 0) !== n) out.push(`${code} live ${n} vs snapshot ${snapshot.byState[code] || 0}`);
  }
  return out;
}
