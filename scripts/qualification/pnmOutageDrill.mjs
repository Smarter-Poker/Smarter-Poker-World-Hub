/**
 * The day the game listings stop, rehearsed on the real saved copy: nothing fresh arrives, and a
 * player must still see games and about how many tables. Read only; the live site is not touched.
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/qualification/pnmOutageDrill.mjs [report.json]
 */
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { ENOUGH, withSavedListings } from '../../src/lib/poker-near-me/listingsBackup.mjs';
import { withUsualTables } from '../../src/lib/poker-near-me/usualTables.mjs';

const report = process.argv[2];
const db = createClient('https://kuklfnapbkmacvwxktbh.supabase.co', process.env.SUPABASE_SERVICE_ROLE_KEY || 'missing', { auth: { persistSession: false } });
const now = Date.now();
let failure = null;
let detail = '';
try {
  const { data: copy, error } = await db.from('scraper_watchdog_state').select('updated_at').eq('key', 'pnm_listings_backup').maybeSingle();
  if (error) throw new Error(`the copy could not be read: ${error.message}`);
  const hours = copy ? (now - Date.parse(copy.updated_at)) / 3600000 : Infinity;
  if (!(hours < 30)) throw new Error(copy ? `the saved copy is ${Math.round(hours)} hours old, and it is made every day` : 'there is no saved copy');
  // Nothing fresh at all: the copy has to carry every room.
  const { rows, saved } = await withSavedListings(db, [], { nowMs: now, since: new Date(now).toISOString() });
  const rooms = new Set(rows.map((row) => row.bravo_slug)).size;
  if (!saved || rooms < ENOUGH.rooms || rows.length < ENOUGH.games) throw new Error(`the copy holds ${rooms} rooms and ${rows.length} games`);
  const counted = withUsualTables(rows, () => ({ id: 1, hours: '24/7', timezone: 'America/Chicago', venue_type: 'casino', poker_tables: 20 }), now);
  const going = counted.filter((row) => Number(row.tables_running) > 0).length;
  if (going < 100) throw new Error(`only ${going} games would show tables going`);
  detail = `${rooms} rooms and ${rows.length} games from a copy ${hours.toFixed(1)} hours old; ${going} games would show tables`;
  console.log(`PASS the listings can stop today: ${detail}`);
} catch (error) {
  failure = `The Day The Listings Stop: ${error.message}`;
  console.log(`FAIL ${failure}`);
}
if (report) fs.writeFileSync(report, JSON.stringify({ steps: [{ name: 'The day the game listings stop', ok: !failure, detail, error: failure }], failure }, null, 2));
process.exit(failure ? 1 : 0);
