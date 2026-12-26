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
export const POKERATLAS_HEALTH = Object.freeze({ healthyMinutes: 45, deadMinutes: 90 });
