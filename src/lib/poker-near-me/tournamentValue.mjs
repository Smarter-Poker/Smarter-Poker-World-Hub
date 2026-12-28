/**
 * Tournament Value, Late-Reg Countdown & Venue Visitor Guidance Helpers.
 *
 * Pure, zero-dependency utilities that turn raw daily tournament / venue data
 * into player-actionable decision signals:
 *   - Entries needed to cover the guarantee (overlay / value indicator)
 *   - Starting stack in big blinds (structure depth)
 *   - Venue-local-timezone late-registration countdown ("Can I make late reg?")
 *   - Visitor rules guidance (Texas/Social Clubs, Charity Rooms, Casinos)
 *   - One-tap navigation deep links (Apple Maps, Google Maps, Waze, Uber)
 */

/**
 * Compute how many full buy-ins are needed to cover a tournament's guarantee.
 * Returns null if either buyIn or guaranteed is missing/non-positive.
 */
export function computeEntriesToCover(guaranteed, buyIn) {
  const gtd = Number(guaranteed);
  const bi = Number(buyIn);
  if (!Number.isFinite(gtd) || !Number.isFinite(bi) || gtd <= 0 || bi <= 0) return null;
  const entries = Math.ceil(gtd / bi);
  return {
    entries,
    ratio: Number((gtd / bi).toFixed(1)),
    label: `${entries.toLocaleString()} Entries To Cover`,
  };
}

/**
 * Parse a starting stack string or number (e.g. "25,000", "30k", 20000) into integer chips.
 */
export function parseChipCount(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  const raw = String(value || '').trim().replace(/,/g, '');
  if (!raw) return null;
  const kMatch = raw.match(/^(\d+(?:\.\d+)?)\s*k$/i);
  if (kMatch) {
    const n = Number.parseFloat(kMatch[1]);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : null;
  }
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Compute starting stack in big blinds when both startingStack and initialBigBlind are known.
 */
export function computeStartingStackBBs(startingStack, initialBigBlind = 200) {
  const chips = parseChipCount(startingStack);
  const bb = Number(initialBigBlind);
  if (!chips || !Number.isFinite(bb) || bb <= 0) return null;
  const bbs = Math.round(chips / bb);
  if (bbs <= 0) return null;
  return {
    chips,
    bbs,
    depth: bbs >= 200 ? 'Deepstack' : bbs >= 100 ? 'Standard' : 'Turbo',
    label: `${bbs} BB Start`,
  };
}

/**
 * Parse "11:00 AM", "7:30 PM", "19:00", "2:15p" -> minutes since midnight (0..1439).
 */
export function parseTimeToMinutes(timeStr) {
  const raw = String(timeStr || '').trim();
  if (!raw) return null;
  const m12 = raw.match(/^(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|a|p)$/i);
  if (m12) {
    let h = Number.parseInt(m12[1], 10);
    const min = m12[2] ? Number.parseInt(m12[2], 10) : 0;
    const isPm = m12[3].toLowerCase().startsWith('p');
    if (h < 1 || h > 12 || min < 0 || min > 59) return null;
    if (isPm && h !== 12) h += 12;
    if (!isPm && h === 12) h = 0;
    return h * 60 + min;
  }
  const m24 = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    const h = Number.parseInt(m24[1], 10);
    const min = Number.parseInt(m24[2], 10);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  }
  return null;
}

/**
 * Extract local minutes-since-midnight and YYYY-MM-DD in an IANA time zone.
 */
function nowInTimeZone(timeZone, now = new Date()) {
  const tz = timeZone || 'America/Chicago';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const hour = Number.parseInt(map.hour, 10) % 24;
    const minute = Number.parseInt(map.minute, 10);
    return {
      isoDate: `${map.year}-${map.month}-${map.day}`,
      minutesOfDay: hour * 60 + minute,
    };
  } catch {
    return null;
  }
}

/**
 * Estimate late-reg window status for a tournament running today in the venue's local time zone.
 * Uses explicit `late_reg_minutes` if present, otherwise computes from `late_reg_levels * blind_minutes`
 * or conservatively skips claiming an open late-reg window when no late-reg duration is published.
 */
export function describeLateRegWindow(tournament, timeZone, now = new Date()) {
  if (!tournament) return { status: 'unknown', label: null, minutesRemaining: null };
  const startMin = parseTimeToMinutes(tournament.start_time);
  if (startMin == null) return { status: 'unknown', label: null, minutesRemaining: null };

  const localNow = nowInTimeZone(timeZone || tournament.timezone, now);
  if (!localNow) return { status: 'unknown', label: null, minutesRemaining: null };

  // If tournament carries an explicit event_date different from venue's local today, don't show today countdown.
  const eventDate = tournament.event_date ? String(tournament.event_date).slice(0, 10) : null;
  if (eventDate && eventDate !== localNow.isoDate) {
    return { status: 'scheduled', label: null, minutesRemaining: null };
  }

  const diffFromStart = startMin - localNow.minutesOfDay;
  if (diffFromStart > 0 && diffFromStart <= 180) {
    const hrs = Math.floor(diffFromStart / 60);
    const mins = diffFromStart % 60;
    const label = hrs > 0 ? `Starts In ${hrs}h ${mins}m` : `Starts In ${mins}m`;
    return { status: 'starting_soon', label, minutesRemaining: diffFromStart };
  }

  // Only claim an active late-reg window when we have real late-reg duration evidence.
  let lateRegMinutes = null;
  if (Number.isFinite(Number(tournament.late_reg_minutes)) && Number(tournament.late_reg_minutes) > 0) {
    lateRegMinutes = Number(tournament.late_reg_minutes);
  } else {
    const levelDurationFromCol = Number(tournament.level_duration_minutes);
    const blindMatch = String(tournament.blind_levels || '').match(/(\d+)\s*(?:min|m\b)/i);
    const levelMins = (Number.isFinite(levelDurationFromCol) && levelDurationFromCol > 0)
      ? levelDurationFromCol
      : (blindMatch ? Number.parseInt(blindMatch[1], 10) : null);

    let levels = Number(tournament.late_reg_levels);
    if (!(Number.isFinite(levels) && levels > 0) && typeof tournament.late_registration === 'string') {
      const lvlMatch = tournament.late_registration.match(/(?:level|lvl)\s*(\d+)/i);
      if (lvlMatch) levels = Number.parseInt(lvlMatch[1], 10);
    }
    if (Number.isFinite(levels) && levels > 0 && levelMins && levelMins > 0) {
      lateRegMinutes = levels * levelMins;
    } else if (typeof tournament.late_registration === 'string') {
      const hrMatch = tournament.late_registration.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h\b)/i);
      const minMatch = tournament.late_registration.match(/(\d+)\s*(?:minutes?|mins?|m\b)/i);
      if (hrMatch) {
        lateRegMinutes = Math.round(Number(hrMatch[1]) * 60);
      } else if (minMatch) {
        lateRegMinutes = Number.parseInt(minMatch[1], 10);
      }
    }
  }

  if (diffFromStart <= 0 && lateRegMinutes != null) {
    const remaining = lateRegMinutes + diffFromStart;
    if (remaining > 0) {
      const hrs = Math.floor(remaining / 60);
      const mins = remaining % 60;
      const label = hrs > 0 ? `Late Reg Open · ${hrs}h ${mins}m Left` : `Late Reg Open · ${mins}m Left`;
      return { status: 'late_reg_open', label, minutesRemaining: remaining };
    }
    return { status: 'closed', label: 'Late Reg Closed', minutesRemaining: 0 };
  }

  return { status: diffFromStart > 0 ? 'upcoming' : 'started', label: null, minutesRemaining: null };
}

/**
 * Find the next starting or currently late-registering tournament in the venue's
 * local timezone. Returns null if no upcoming/open-reg tournament exists today.
 */
export function findNextStartingTournament(tournaments = [], timeZone = null, now = new Date()) {
  const list = Array.isArray(tournaments) ? tournaments : [];
  let bestLateReg = null;
  let bestUpcoming = null;

  for (const t of list) {
    if (!t || !t.start_time) continue;
    const tz = timeZone || t.timezone || 'America/New_York';
    const win = describeLateRegWindow(t, tz, now);
    if (win.status === 'late_reg_open') {
      if (!bestLateReg || (win.minutesRemaining ?? 9999) < (bestLateReg.minutesRemaining ?? 9999)) {
        bestLateReg = { tournament: t, ...win };
      }
      continue;
    }
    if (win.status === 'starting_soon' || win.status === 'upcoming') {
      const startMin = parseTimeToMinutes(t.start_time);
      const localNow = nowInTimeZone(tz, now);
      if (startMin == null || !localNow) continue;
      const minsUntil = startMin - localNow.minutesOfDay;
      if (minsUntil <= 0) continue;
      if (!bestUpcoming || minsUntil < bestUpcoming.minutesRemaining) {
        const hrs = Math.floor(minsUntil / 60);
        const mins = minsUntil % 60;
        const label = win.label || (hrs > 0 ? `Starts In ${hrs}h ${mins}m` : `Starts In ${mins}m`);
        bestUpcoming = {
          tournament: t,
          status: win.status,
          label,
          minutesRemaining: minsUntil,
        };
      }
    }
  }
  return bestLateReg || bestUpcoming || null;
}

/**
 * Build a subscribable webcal:// URL for live calendar clients (Apple/Google Calendar).
 */
export function buildWebcalFeedUrl(pathOrUrl, host = 'smarter.poker') {
  const raw = String(pathOrUrl || '').trim();
  if (!raw) return null;
  if (/^webcal:\/\//i.test(raw)) return raw;
  if (/^https?:\/\//i.test(raw)) return raw.replace(/^https?:\/\//i, 'webcal://');
  const cleanPath = raw.startsWith('/') ? raw : `/${raw}`;
  return `webcal://${host}${cleanPath}`;
}

/**
 * Visitor rules & room-type guidance so travelers know what to expect before arriving.
 */
export function describeVenueVisitorRules(venue) {
  if (!venue) return null;
  const type = String(venue.venue_type || '').toLowerCase();
  const state = String(venue.state || '').toUpperCase();

  if (type === 'home_game') {
    return {
      badge: 'Private Home Game',
      detail: 'General Area Only. Contact The Host Directly For The Address And Seat Details.',
    };
  }
  if (type === 'charity') {
    return {
      badge: 'Charity Poker Room',
      detail: 'Rotating Charity Dates And Locations: Confirm Schedule Before Traveling',
    };
  }
  if ((type === 'poker_club' || type === 'card_room') && state === 'TX') {
    return {
      badge: 'Texas Social Card Club',
      detail: 'Daily Or Monthly Membership Plus Hourly Seat Fee (No Pot Rake)',
    };
  }
  if (type === 'poker_club' || type === 'card_room') {
    return {
      badge: 'Licensed Card Room',
      detail: 'Standalone Poker Room: Check Club Membership Or Collection Rules',
    };
  }
  if (type === 'casino') {
    return {
      badge: 'Casino Poker Room',
      detail: 'Valid Government Photo ID Required At The Poker Desk',
    };
  }
  return null;
}

/**
 * Build one-tap navigation deep links (Apple Maps, Google Maps, Waze, Uber) for a venue.
 */
export function buildVenueNavigationLinks(venue) {
  if (!venue) return null;
  const lat = Number(venue.latitude ?? venue.lat);
  const lng = Number(venue.longitude ?? venue.lng);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
  const query = encodeURIComponent(
    [venue.name, venue.address, venue.city, venue.state].filter(Boolean).join(', ')
  );
  if (!hasCoords && !query) return null;

  const googleMaps = hasCoords
    ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    : `https://www.google.com/maps/search/?api=1&query=${query}`;

  return {
    googleMaps,
    googleMapsUrl: googleMaps,
    appleMaps: hasCoords
      ? `https://maps.apple.com/?daddr=${lat},${lng}&q=${encodeURIComponent(venue.name || 'Poker Room')}`
      : `https://maps.apple.com/?q=${query}`,
    waze: hasCoords
      ? `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`
      : `https://waze.com/ul?q=${query}&navigate=yes`,
    uber: hasCoords
      ? `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${lat}&dropoff[longitude]=${lng}&dropoff[nickname]=${encodeURIComponent(venue.name || 'Poker Room')}`
      : null,
    lyft: hasCoords
      ? `https://lyft.com/ride?id=lyft&destination[latitude]=${lat}&destination[longitude]=${lng}`
      : null,
  };
}

export {
  normalizeTournamentGuarantee,
  parseTournamentFeePct,
  classifyTournamentStructureSpeed,
} from './dailyTournamentData.mjs';

/**
 * Evaluate whether a buy-in fits a player's bankroll using standard poker
 * bankroll management guidelines (25 buy-ins cash, 50 buy-ins MTT).
 */
export function fitsBankroll(buyIn, bankroll, mode = 'mtt') {
  const bi = Number(buyIn);
  const br = Number(bankroll);
  if (!Number.isFinite(bi) || bi <= 0 || !Number.isFinite(br) || br <= 0) {
    return { fits: null, buyInMultiple: null, recommendedMinBankroll: null, label: null };
  }
  const requiredMultiple = mode === 'cash' ? 25 : 50;
  const buyInMultiple = Math.round((br / bi) * 10) / 10;
  const recommendedMinBankroll = Math.round(bi * requiredMultiple);
  const fits = br >= recommendedMinBankroll;
  const label = fits
    ? `Fits Bankroll (${buyInMultiple} BI)`
    : `Stretch (${buyInMultiple} BI · Rec. $${recommendedMinBankroll.toLocaleString()})`;
  return { fits, buyInMultiple, recommendedMinBankroll, label };
}

/**
 * Derive verified poker-specific amenity chips from venue metadata without
 * inventing unpublished features.
 */
export function extractVenueAmenities(venue) {
  if (!venue || typeof venue !== 'object') return [];
  const chips = [];
  const hoursBlob = `${venue.hours_weekday || ''} ${venue.hours_weekend || ''} ${venue.hours || ''}`.toLowerCase();
  const type = String(venue.venue_type || '').toLowerCase();
  const state = String(venue.state || '').toUpperCase();
  const name = String(venue.name || '').toLowerCase();

  if (/\b24\s*\/?\s*7\b|\b24\s*hours?\b/.test(hoursBlob)) {
    chips.push({ id: 'open_24_7', label: 'Open 24/7' });
  }
  if ((type === 'poker_club' || type === 'card_room') && state === 'TX') {
    chips.push({ id: 'time_rake', label: 'Time-Rake Club' });
  }
  if (type === 'casino' || /hotel|resort/.test(name)) {
    chips.push({ id: 'hotel_casino', label: 'Casino Property' });
  }
  if (Number(venue.poker_tables) >= 20) {
    chips.push({ id: 'large_room', label: `${venue.poker_tables}+ Tables` });
  }
  if (venue.commander_venue_id || venue.is_commander_partner) {
    chips.push({ id: 'commander_live', label: 'Commander Verified' });
  }
  if (venue.has_tournaments || Number(venue.daily_tournaments_count) > 0) {
    chips.push({ id: 'daily_tournaments', label: 'Daily Tournaments' });
  }
  const age21States = new Set(['NV', 'NJ', 'PA', 'IL', 'IN', 'MA', 'MD', 'OH', 'MI', 'CO', 'AZ', 'LA', 'MS', 'MO', 'IA', 'KS']);
  if (type === 'casino' && age21States.has(state)) {
    chips.push({ id: 'age_21', label: '21+ Entry' });
  } else if (state === 'FL' || state === 'TX' || state === 'OK' || state === 'MN') {
    chips.push({ id: 'age_18', label: '18+ Poker' });
  }
  return chips;
}

/**
 * Detect same-day / overlapping start-time conflicts in a player's personal festival itinerary.
 */
export function detectItineraryConflicts(events = []) {
  const list = Array.isArray(events) ? events : [];
  const byDate = new Map();
  const conflictIds = new Set();
  const conflictPairs = [];

  for (let i = 0; i < list.length; i += 1) {
    const evt = list[i];
    const dateKey = String(evt?.start_date || evt?.event_date || '').slice(0, 10);
    if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
    if (!byDate.has(dateKey)) byDate.set(dateKey, []);
    byDate.get(dateKey).push(evt);
  }

  for (const [dateKey, dayEvents] of byDate.entries()) {
    if (dayEvents.length < 2) continue;
    for (let i = 0; i < dayEvents.length; i += 1) {
      for (let j = i + 1; j < dayEvents.length; j += 1) {
        const a = dayEvents[i];
        const b = dayEvents[j];
        const ma = parseTimeToMinutes(a.start_time);
        const mb = parseTimeToMinutes(b.start_time);
        const overlap = ma === null || mb === null || Math.abs(ma - mb) < 180;
        if (overlap) {
          if (a.id != null) conflictIds.add(String(a.id));
          if (b.id != null) conflictIds.add(String(b.id));
          conflictPairs.push({
            date: dateKey,
            a: a.event_name || a.name || a.tournament_name || 'Event A',
            b: b.event_name || b.name || b.tournament_name || 'Event B',
          });
        }
      }
    }
  }

  return { conflictIds, conflictPairs, hasConflicts: conflictPairs.length > 0 };
}

/**
 * Generate a standalone RFC 5545 .ics string for a player's personal festival itinerary.
 */
export function buildItineraryIcs(title, events = []) {
  const clean = (s) => String(s || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
    .trim();

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter.Poker//Festival Itinerary//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${clean(title || 'My Poker Festival Itinerary')}`,
  ];
  const dtstamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

  for (let idx = 0; idx < (events || []).length; idx += 1) {
    const evt = events[idx];
    const dateKey = String(evt?.start_date || evt?.event_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
    const ymd = dateKey.replace(/-/g, '');
    const mins = parseTimeToMinutes(evt.start_time);
    const summary = evt.event_name || evt.tournament_name || evt.name || 'Poker Event';
    const location = evt.venue_name || evt.venue || evt.location || '';
    const buyinPart = evt.buy_in ? `Buy-In: $${Number(evt.buy_in).toLocaleString('en-US')}` : '';
    const gtdVal = evt.guarantee || evt.guaranteed;
    const gtdPart = gtdVal ? `Guaranteed: $${Number(gtdVal).toLocaleString('en-US')}` : '';
    const desc = [buyinPart, gtdPart, evt.game_type ? `Game: ${evt.game_type}` : ''].filter(Boolean).join(' | ');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:itinerary-${clean(evt.id || idx)}-${ymd}@smarter.poker`);
    lines.push(`DTSTAMP:${dtstamp}`);
    if (mins !== null) {
      const hh = String(Math.floor(mins / 60)).padStart(2, '0');
      const mm = String(mins % 60).padStart(2, '0');
      const endMins = Math.min(23 * 60 + 59, mins + 240);
      const eh = String(Math.floor(endMins / 60)).padStart(2, '0');
      const em = String(endMins % 60).padStart(2, '0');
      lines.push(`DTSTART:${ymd}T${hh}${mm}00`);
      lines.push(`DTEND:${ymd}T${eh}${em}00`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${ymd}`);
      lines.push(`DTEND;VALUE=DATE:${ymd}`);
    }
    lines.push(`SUMMARY:${clean(summary)}`);
    if (location) lines.push(`LOCATION:${clean(location)}`);
    if (desc) lines.push(`DESCRIPTION:${clean(desc)}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

/**
 * Estimate realistic tournament duration in hours based on blind level length
 * and starting stack depth. Returns null when structure details are unpublished.
 */
export function estimateTournamentDuration(tournament) {
  if (!tournament || typeof tournament !== 'object') return null;
  const name = String(tournament.event_name || tournament.tournament_name || tournament.name || '').toLowerCase();
  const blindMatch = String(tournament.blind_levels || '').match(/(\d+)\s*(?:min|m\b)/i);
  const blindMins = Number(tournament.level_duration_minutes) || (blindMatch ? Number.parseInt(blindMatch[1], 10) : null);
  const stackInfo = computeStartingStackBBs(tournament.starting_stack ?? tournament.starting_chips);

  if (/\bsuper\s*turbo\b|\bhyper\b/.test(name)) {
    return { minHours: 2, maxHours: 3.5, label: 'Est. 2-3.5 Hrs', pace: 'Hyper Turbo' };
  }
  if (!blindMins && !stackInfo) return null;
  const mins = blindMins || 20;
  const bbs = stackInfo?.bbs || 150;
  // Typical daily MTT runs ~16-22 levels; deeper stacks add ~2-4 levels
  const baseLevels = bbs >= 250 ? 22 : bbs >= 180 ? 19 : 16;
  const rawHours = (baseLevels * mins) / 60;
  const minHours = Math.max(2, Math.round(rawHours * 0.8 * 2) / 2);
  const maxHours = Math.min(14, Math.max(minHours + 1, Math.round(rawHours * 1.15 * 2) / 2));
  return {
    minHours,
    maxHours,
    label: `Est. ${minHours}-${maxHours} Hrs`,
    pace: mins <= 15 ? 'Turbo' : mins >= 30 ? 'Deepstack' : 'Standard',
  };
}

/**
 * Compute overlay indicator from published guarantee, buy-in, and (when present) live entries.
 */
export function computeOverlayIndicator(tournament) {
  if (!tournament || typeof tournament !== 'object') return null;
  const gtd = Number(tournament.guaranteed ?? tournament.guarantee ?? 0);
  const buyin = Number(tournament.buy_in ?? tournament.buyin ?? 0);
  if (!Number.isFinite(gtd) || !Number.isFinite(buyin) || gtd <= 0 || buyin <= 0) return null;
  const cover = computeEntriesToCover(gtd, buyin);
  if (!cover) return null;
  const currentEntries = Number(tournament.current_entries ?? tournament.entries ?? NaN);
  if (Number.isFinite(currentEntries) && currentEntries > 0 && currentEntries < cover.entries) {
    const deficit = Math.max(0, Math.round(gtd - currentEntries * buyin));
    return {
      status: 'active_overlay',
      entriesNeeded: cover.entries,
      deficit,
      label: `Overlay Alert ($${deficit.toLocaleString()} Short)`,
    };
  }
  if (cover.entries >= 120 && gtd >= 15000) {
    return {
      status: 'high_overlay_potential',
      entriesNeeded: cover.entries,
      deficit: null,
      label: `High Overlay Potential (${cover.entries} To Cover)`,
    };
  }
  return null;
}

/**
 * Compute concise, player-actionable structure & value badges for a tournament row.
 * Zero-dependency, deterministic, Title Case labels (no em dashes).
 * Returns at most 3 high-signal badges so cards stay scannable on mobile.
 */
export function computeTournamentValueBadges(tournament) {
  if (!tournament || typeof tournament !== 'object') return [];
  const badges = [];
  const seen = new Set();
  const push = (id, label, tone = 'info') => {
    if (seen.has(id) || badges.length >= 3) return;
    seen.add(id);
    badges.push({ id, label, tone });
  };

  const name = String(
    tournament.event_name || tournament.tournament_name || tournament.name || ''
  ).toLowerCase();
  const format = String(tournament.format || tournament.structure || '').toLowerCase();
  const text = `${name} ${format}`;

  // 1. High GTD-to-Buyin Value Ratio (>= 100x guarantee vs buy-in)
  const gtd = Number(tournament.guaranteed ?? tournament.guarantee ?? 0);
  const buyin = Number(tournament.buy_in ?? tournament.buyin ?? 0);
  if (Number.isFinite(gtd) && Number.isFinite(buyin) && buyin > 0 && gtd >= buyin * 100 && gtd >= 10000) {
    push('high-gtd', 'High GTD Value', 'emerald');
  }

  // 2. Starting Stack Depth / Pace (Deepstack vs Turbo)
  // Support both daily-tournament `starting_stack` and tour-event `starting_chips`.
  const stackInfo = computeStartingStackBBs(tournament.starting_stack ?? tournament.starting_chips);
  const blindMatch = String(tournament.blind_levels || '').match(/(\d+)\s*(?:min|m\b)/i);
  const blindMins = Number(tournament.level_duration_minutes) || (blindMatch ? Number.parseInt(blindMatch[1], 10) : null);

  if (/\bsuper\s*turbo\b|\bhyper\b/.test(text)) {
    push('turbo', 'Hyper Turbo', 'royal');
  } else if (/\bturbo\b/.test(text) || (blindMins && blindMins <= 15)) {
    push('turbo', 'Turbo', 'royal');
  } else if (/\bdeep\s*stack\b|\bmonster\s*stack\b/.test(text) || (stackInfo && stackInfo.bbs >= 200) || (blindMins && blindMins >= 30)) {
    push('deepstack', 'Deepstack', 'sky');
  }

  // 3. Bounty / PKO / Mystery Bounty
  if (/\bmystery\s*bounty\b/.test(text)) {
    push('bounty', 'Mystery Bounty', 'cyan');
  } else if (/\bpko\b|\bprogressive\b|\bbounty\b|\bknockout\b/.test(text)) {
    push('bounty', 'Bounty / PKO', 'cyan');
  }

  // 4. Freezeout vs Re-Entry
  if (/\bfreezeout\b|\bno\s*re[-\s]?entry\b/.test(text)) {
    push('freezeout', 'Freezeout', 'slate');
  } else if (/\bre[-\s]?entry\b|\bunlimited\s*re/.test(text)) {
    push('reentry', 'Re-Entry', 'slate');
  }

  return badges;
}

/**
 * Compute a deterministic, filter/sort-invariant itinerary key for a tournament event.
 * Always prefer `_itineraryKey` (stamped before filtering/sorting) so filtered or
 * sorted table rows never toggle the wrong index in the parent itinerary builder.
 */
export function getItineraryEventKey(evt, fallbackIdx = 0) {
  if (evt && evt._itineraryKey != null && String(evt._itineraryKey).trim() !== '') {
    return String(evt._itineraryKey);
  }
  if (evt && evt.id != null && String(evt.id).trim() !== '') {
    return String(evt.id);
  }
  if (evt && evt.event_number != null && String(evt.event_number).trim() !== '') {
    return String(evt.event_number);
  }
  const datePart = String(evt?.start_date || '').slice(0, 10);
  const namePart = String(evt?.event_name || evt?.tournament_name || evt?.name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 16);
  const buyinPart = evt?.buy_in != null ? String(evt.buy_in) : '';
  if (datePart || namePart) {
    return `ev-${fallbackIdx}-${datePart}-${buyinPart}-${namePart}`;
  }
  return String(fallbackIdx);
}

/**
 * Build a live subscribable webcal:// feed URL for a poker series or selected events.
 */
export function buildSeriesItineraryWebcalUrl(seriesId, selectedIds = [], host = 'smarter.poker') {
  const numericSeries = String(seriesId || '').replace(/[^0-9]/g, '');
  if (!numericSeries) return null;
  const params = new URLSearchParams();
  params.set('series_ids', numericSeries);
  const cleanIds = (Array.isArray(selectedIds) ? selectedIds : [])
    .map((id) => String(id ?? '').trim())
    .filter((id) => /^[a-zA-Z0-9_-]{1,64}$/.test(id))
    .slice(0, 80);
  if (cleanIds.length > 0) {
    params.set('event_ids', cleanIds.join(','));
  }
  return buildWebcalFeedUrl(`/api/poker/calendar-feed?${params.toString()}`, host);
}

/**
 * Deterministic Tournament Structure & Value Grade (A+ to D).
 * Scores starting stack BBs, blind-level duration, and guarantee-to-buy-in ratio.
 */
export function gradeTournamentStructure(tournament) {
  if (!tournament || typeof tournament !== 'object') return null;
  const stackInfo = computeStartingStackBBs(tournament.starting_stack ?? tournament.starting_chips);
  const blindMatch = String(tournament.blind_levels || '').match(/(\d+)\s*(?:min|m\b)/i);
  const blindMins = Number(tournament.level_duration_minutes) || (blindMatch ? Number.parseInt(blindMatch[1], 10) : 0);
  const buyin = Number(String(tournament.buy_in ?? tournament.buyin ?? '').replace(/[$,\s]/g, ''));
  const gtd = Number(String(tournament.guaranteed ?? tournament.guarantee ?? '').replace(/[$,\s]/g, ''));

  // Need at least one structure signal to assign an honest grade
  const hasStack = Boolean(stackInfo && stackInfo.bbs > 0);
  const hasBlinds = Number.isFinite(blindMins) && blindMins > 0;
  const hasGtd = Number.isFinite(gtd) && gtd > 0 && Number.isFinite(buyin) && buyin > 0;
  if (!hasStack && !hasBlinds && !hasGtd) return null;

  let score = 60;
  if (hasStack) {
    if (stackInfo.bbs >= 250) score += 18;
    else if (stackInfo.bbs >= 150) score += 12;
    else if (stackInfo.bbs >= 100) score += 5;
    else score -= 8;
  }
  if (hasBlinds) {
    if (blindMins >= 30) score += 18;
    else if (blindMins >= 20) score += 10;
    else if (blindMins >= 15) score += 2;
    else score -= 12;
  }
  if (hasGtd) {
    const ratio = gtd / buyin;
    if (ratio >= 100) score += 12;
    else if (ratio >= 40) score += 6;
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  const grade = score >= 92 ? 'A+' : score >= 82 ? 'A' : score >= 70 ? 'B' : score >= 58 ? 'C' : 'D';
  const tone = grade.startsWith('A') ? 'emerald' : grade === 'B' ? 'sky' : grade === 'C' ? 'amber' : 'slate';
  return { grade, score, tone, label: `Structure ${grade}` };
}

/**
 * Compute true effective hourly rake cost for Pot-Rake vs. Time-Charge rooms.
 */
export function calculateHourlyRakeCost({
  model = 'pot_rake', // 'pot_rake' | 'time_charge'
  handsPerHour = 28,
  seatFeePerHour = 13,
  avgRakePerWonPot = 5,
  promoDropPerPot = 2,
  potsWonPerHour = 2.6,
} = {}) {
  const hph = Math.max(10, Math.min(60, Number(handsPerHour) || 28));
  if (model === 'time_charge') {
    const fee = Math.max(0, Number(seatFeePerHour) || 0);
    return {
      model: 'time_charge',
      hourlyCost: Number(fee.toFixed(2)),
      costPer100Hands: Number(((fee / hph) * 100).toFixed(2)),
      summary: `$${fee.toFixed(0)}/Hr Flat Seat Fee (0% Pot Rake)`,
    };
  }
  const rake = Math.max(0, Number(avgRakePerWonPot) || 0);
  const promo = Math.max(0, Number(promoDropPerPot) || 0);
  const pots = Math.max(0.5, Number(potsWonPerHour) || 2.6);
  const hourly = (rake + promo) * pots * (hph / 28);
  return {
    model: 'pot_rake',
    hourlyCost: Number(hourly.toFixed(2)),
    costPer100Hands: Number(((hourly / hph) * 100).toFixed(2)),
    summary: `~$${hourly.toFixed(2)}/Hr Est. ($${rake} Rake + $${promo} Drop)`,
  };
}

/**
 * Classify live room seat-availability / waitlist pressure from running tables vs. players waiting.
 */
export function classifyWaitlistPressure(tablesRunning, playersWaiting) {
  const tables = Number(tablesRunning) || 0;
  const wait = Math.max(0, Number(playersWaiting) || 0);
  if (tables <= 0) return null;
  if (wait === 0) {
    return { tier: 'walk_in', label: 'Walk-In Friendly', ratio: 0 };
  }
  const ratio = Number((wait / tables).toFixed(2));
  if (ratio <= 0.75) {
    return { tier: 'short_wait', label: 'Short Wait', ratio };
  }
  if (ratio <= 1.75) {
    return { tier: 'moderate_wait', label: 'Moderate Wait', ratio };
  }
  return { tier: 'heavy_wait', label: 'Heavy Wait', ratio };
}

/**
 * Auto-compute a concise 4-stat Room Playbook from a venue's tournament schedule.
 */
export function computeRoomPlaybook(tournaments = []) {
  const list = Array.isArray(tournaments) ? tournaments : [];
  if (list.length === 0) return null;
  let highestGtd = 0;
  let deepestStack = 0;
  let nightlyCount = 0;
  const dayScores = new Map();

  for (const t of list) {
    if (!t || typeof t !== 'object') continue;
    const gtd = Number(t.guaranteed || t.guarantee || 0);
    if (gtd > highestGtd) highestGtd = gtd;
    const stack = Number(t.starting_stack || t.starting_chips || 0);
    if (stack > deepestStack) deepestStack = stack;
    const mins = parseTimeToMinutes(t.start_time);
    if (mins != null && mins >= 17 * 60) nightlyCount += 1;
    const day = String(t.day_of_week || '').trim();
    if (day && day.toLowerCase() !== 'daily') {
      const score = (gtd > 0 ? gtd / 1000 : 1) + (stack > 0 ? 1 : 0);
      dayScores.set(day, (dayScores.get(day) || 0) + score);
    }
  }
  let bestValueDay = null;
  let bestScore = -1;
  for (const [day, sc] of dayScores.entries()) {
    if (sc > bestScore) {
      bestScore = sc;
      bestValueDay = day;
    }
  }
  return {
    totalEvents: list.length,
    highestGtd,
    deepestStack,
    nightlyCount,
    bestValueDay,
  };
}

/**
 * Suggest up to 3 realistic "Plan B / Bust-Out Backup" tournaments in the same
 * state starting 60-240 minutes after a planned event (excluding already planned IDs).
 */
export function findBustOutBackups(plannedEvents = [], allTournaments = [], maxResults = 3) {
  const planned = Array.isArray(plannedEvents) ? plannedEvents : [];
  const all = Array.isArray(allTournaments) ? allTournaments : [];
  if (planned.length === 0 || all.length === 0) return [];
  const plannedIds = new Set(planned.map((p) => String(p?.id || '')).filter(Boolean));
  const anchor = planned[0];
  const anchorMin = parseTimeToMinutes(anchor?.start_time);
  if (anchorMin == null) return [];
  const anchorState = String(anchor?.state || '').toUpperCase();

  return all
    .filter((t) => {
      if (!t || plannedIds.has(String(t.id || ''))) return false;
      if (anchorState && String(t.state || '').toUpperCase() !== anchorState) return false;
      const m = parseTimeToMinutes(t.start_time);
      if (m == null) return false;
      const delta = m - anchorMin;
      return delta >= 60 && delta <= 240;
    })
    .sort((a, b) => (Number(b.guaranteed || 0) - Number(a.guaranteed || 0)) || ((parseTimeToMinutes(a.start_time) || 0) - (parseTimeToMinutes(b.start_time) || 0)))
    .slice(0, maxResults);
}
