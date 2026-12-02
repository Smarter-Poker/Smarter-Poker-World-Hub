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
    const levels = Number(tournament.late_reg_levels);
    const blindMatch = String(tournament.blind_levels || '').match(/(\d+)\s*(?:min|m\b)/i);
    const levelMins = blindMatch ? Number.parseInt(blindMatch[1], 10) : null;
    if (Number.isFinite(levels) && levels > 0 && levelMins && levelMins > 0) {
      lateRegMinutes = levels * levelMins;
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
 * Visitor rules & room-type guidance so travelers know what to expect before arriving.
 */
export function describeVenueVisitorRules(venue) {
  if (!venue) return null;
  const type = String(venue.venue_type || '').toLowerCase();
  const state = String(venue.state || '').toUpperCase();

  if (type === 'home_game') {
    return {
      badge: 'Private Home Game',
      detail: 'Host Approval Required For Exact Address And Seat Details',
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

  return {
    googleMaps: hasCoords
      ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
      : `https://www.google.com/maps/search/?api=1&query=${query}`,
    appleMaps: hasCoords
      ? `https://maps.apple.com/?daddr=${lat},${lng}&q=${encodeURIComponent(venue.name || 'Poker Room')}`
      : `https://maps.apple.com/?q=${query}`,
    waze: hasCoords
      ? `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`
      : `https://waze.com/ul?q=${query}&navigate=yes`,
    uber: hasCoords
      ? `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${lat}&dropoff[longitude]=${lng}&dropoff[nickname]=${encodeURIComponent(venue.name || 'Poker Room')}`
      : null,
  };
}
