/**
 * "Worth The Drive": tournaments ranked by what a player gets for the trip. The prize money
 * named for the buy-in and the structure count for it, the drive counts against it, and one
 * that closes before the player could get there is never offered.
 */
import { estimateDriveMinutes } from './constants.mjs';
import { haversineDistanceMi } from './roadTripPlanner.mjs';
import { describeLateRegWindow, gradeTournamentStructure, minutesUntilDoorsClose } from './tournamentValue.mjs';

/** Nobody is sent further than this. */
export const DRIVE_LIMIT_MILES = 150;
const money = (value) => Math.max(0, Number(value) || 0);
const spoken = (minutes) => (minutes < 60 ? `${minutes} Min` : `${Math.floor(minutes / 60)} Hr${minutes % 60 ? ` ${minutes % 60} Min` : ''}`);

export function worthTheDrive(tournament, miles, now = new Date()) {
  const drive = estimateDriveMinutes(miles);
  if (!tournament || drive == null || miles > DRIVE_LIMIT_MILES) return null;
  const zone = tournament.timezone || tournament.venue_timezone;
  const door = minutesUntilDoorsClose(tournament, zone, now);
  if (!(door >= drive)) return null;
  const prize = money(tournament.guaranteed);
  const price = money(tournament.buy_in);
  // Each tenfold of prize money counts the same, so a $1M event does not bury every other.
  const size = prize >= 500 ? Math.min(40, (Math.log10(prize) - 2) * 10) : 0;
  const forTheMoney = prize && price ? Math.min(30, (prize / price) * 0.3) : 0;
  const structure = (gradeTournamentStructure(tournament)?.score ?? 50) * 0.3;
  const score = size + forTheMoney + structure - drive * 0.4;
  const early = describeLateRegWindow(tournament, zone, now);
  const spare = ['upcoming', 'starting_soon'].includes(early?.status) ? early.minutesRemaining - drive : null;
  const line = [`About ${spoken(drive)} Away`];
  if (Number.isFinite(door)) {
    if (spare != null && spare >= 0) { if (spare <= 180) line.push(`Leave Within ${spoken(spare)} To Make The Start`); }
    else line.push(`Leave Within ${spoken(Math.round(door - drive))} To Get In`);
  }
  return { score, drive, line: line.join(' \u00b7 ') };
}

/** The same, from where the player is. Null when the room has no map point. */
export function driveFrom(origin, row, now) {
  if (!origin || !now || !row?.latitude || !row?.longitude) return null;
  return worthTheDrive(row, haversineDistanceMi(Number(origin.lat), Number(origin.lng), Number(row.latitude), Number(row.longitude)), now);
}

/** The rows worth driving to, best first. */
export function rankByDrive(rows, origin, now) {
  return rows.map((row) => ({ row, trip: driveFrom(origin, row, now) })).filter(({ trip }) => trip)
    .sort((a, b) => b.trip.score - a.trip.score).map(({ row }) => row);
}

/**
 * The one start to show first: the best trip among guaranteed tournaments. Null unless there
 * is something to choose between, so a lone tournament is never called the best.
 */
export function bestEntry(entries, origin, now) {
  if (entries.length < 2) return null;
  let best = null;
  for (const entry of entries) {
    if (!(money(entry.row.guaranteed) > 0)) continue;
    const trip = driveFrom(origin, entry.row, now);
    if (trip && (!best || trip.score > best.trip.score)) best = { entry, trip };
  }
  return best;
}
