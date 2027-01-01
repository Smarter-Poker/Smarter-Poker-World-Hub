/**
 * How old the newest PokerAtlas run may look before it is a fault.
 *
 * A run is stamped with its START time but saved when it FINISHES, so the
 * newest saved run is oldest just before the next one lands: one run (about 10
 * minutes), the 15-minute wait plus jitter, and another run, which is about 36
 * minutes. The old 30-minute limit reported "warning" in nearly every cycle of
 * a healthy scraper. The law test derives this floor from the daemon's own
 * constants, so a slower daemon cannot bring the false warning back.
 */
/**
 * The other three collectors all run on one Mac. Minutes since each last proved
 * it was working: a room read (tournaments, saved every few minutes during a
 * daily pass that sleeps up to 18 hours) or a finished run (series every six
 * hours, tours daily). Past the limit, collection has stopped.
 */
export const COLLECTOR_LIMIT_MINUTES = Object.freeze({ tournaments: 1800, series: 900, tours: 1800 });

export function collectorStatus(key, lastSeen, now = Date.now()) {
  const seen = Date.parse(lastSeen || '');
  if (!Number.isFinite(seen)) return { status: 'unknown', minutes_ago: null };
  const minutes = Math.max(0, Math.round((now - seen) / 60000));
  return { status: minutes <= COLLECTOR_LIMIT_MINUTES[key] ? 'healthy' : 'stopped', minutes_ago: minutes };
}

export const POKERATLAS_HEALTH = Object.freeze({ healthyMinutes: 45, deadMinutes: 90 });
