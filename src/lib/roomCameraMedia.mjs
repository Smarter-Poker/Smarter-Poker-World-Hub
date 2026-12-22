// No audio or local persistence. Delay is applied before the publisher
// hands a track to LiveKit. Never fall back to raw video on a buffer error.
export function cameraConstraints({ device, front, saver, delay, portrait = false, power = false }) {
  const small = saver || delay > 0;
  const [wide, short] = power ? [480, 270] : small ? [640, 360] : [1280, 720];
  return {
    audio: false,
    video: {
      ...(device ? { deviceId: { exact: device } } : { facingMode: { ideal: front ? 'user' : 'environment' } }),
      width: { ideal: portrait ? short : wide }, height: { ideal: portrait ? wide : short },
      frameRate: power ? { ideal: 8, max: 10 } : { ideal: small ? 12 : 24, max: small ? 15 : 30 },
    },
  };
}

export function takeDueFrame(queue, now, lag) {
  let last;
  while (queue.length && queue[0].timestamp <= now - lag) last = queue.shift();
  return last;
}

export function bufferedCamera(input, seconds, onFailure, mask = false) {
  if (![5, 15, 30].includes(seconds) || !input?.videoWidth || !input?.videoHeight)
    throw new Error('Camera preview is not ready.');
  const capture = document.createElement('canvas');
  const output = document.createElement('canvas');
  if (!output.captureStream || typeof createImageBitmap !== 'function')
    throw new Error('This browser cannot delay video. No video was sent.');
  const scale = Math.min(1, 640 / Math.max(input.videoWidth, input.videoHeight));
  output.width = capture.width = Math.round(input.videoWidth * scale);
  output.height = capture.height = Math.round(input.videoHeight * scale);
  const encoder = capture.getContext('2d', { alpha: false });
  const player = output.getContext('2d', { alpha: false });
  if (!encoder || !player) throw new Error('Cannot start the video delay.');
  const [track] = output.captureStream(10).getVideoTracks();
  if (!track) throw new Error('Cannot capture delayed video.');
  const frames = [];
  let stopped = false;
  let paused = false;
  let generation = 0;
  function hold(blocked) {
    if (stopped || paused === blocked) return;
    paused = blocked;
    generation++;
    // A pause discards every not-yet-delivered frame including in-flight
    // encoder/decoder callbacks. Resume cannot reveal stale buffered video.
    frames.length = 0;
    // Keep the output alive: disabling a canvas track can freeze the last
    // visible frame in remote players. Actively replace it with black.
    player.fillStyle = '#000';
    player.fillRect(0, 0, output.width, output.height);
    encoder.fillStyle = '#000';
    encoder.fillRect(0, 0, capture.width, capture.height);
  }
  let encoding = false;
  let decoding = false;
  let ready;
  let reject;
  const firstFrame = new Promise((resolve, fail) => { ready = resolve; reject = fail; });
  function dispose() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    track.stop();
    frames.length = 0;
    capture.width = output.width = 0;
    reject(new Error('Video delay stopped.'));
  }
  function fail() {
    if (stopped) return;
    dispose();
    onFailure('Video delay interrupted. Broadcast stopped.');
  }
  async function draw() {
    if (stopped) return;
    if (paused) {
      player.fillRect(0, 0, output.width, output.height);
      return;
    }
    const cycle = generation;
    try {
      if (!encoding && input.readyState >= 2) {
        encoding = true;
        encoder.drawImage(input, 0, 0, capture.width, capture.height);
        if (mask) {
          // Remove table pixels before compression, buffering or transport.
          encoder.fillStyle = '#000';
          encoder.fillRect(0, Math.floor(capture.height / 2), capture.width, Math.ceil(capture.height / 2));
        }
        capture.toBlob(blob => {
          if (stopped) return;
          encoding = false;
          if (cycle !== generation) return;
          if (!blob || frames.length >= seconds * 10 + 12 || blob.size > 128 * 1024) return fail();
          frames.push({ blob, timestamp: performance.now() });
        }, 'image/jpeg', 0.68);
      }
      if (decoding) return;
      const frame = takeDueFrame(frames, performance.now(), seconds * 1000);
      if (!frame) return;
      decoding = true;
      const bitmap = await createImageBitmap(frame.blob);
      try {
        if (!stopped && cycle === generation) {
          player.drawImage(bitmap, 0, 0);
          ready(track);
        }
      } finally { bitmap.close(); decoding = false; }
    } catch { if (cycle === generation) fail(); }
  }
  const timer = setInterval(draw, 100);
  return { firstFrame, dispose, hold };
}

const uniqueLabels = values => [...new Set(values.filter(Boolean))].slice(0, 5);
function directions(place) {
  return place ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(place) : null;
}

// Strip players, addresses and any other details outside the summary.
// Directions require the access decision from the caller's own calendar.
export function homeSummary(board, calendar, groupId) {
  const events = board?.events || [];
  const running = events.filter(e => e.tables.some(t => t.status === 'running'));
  const game = running[0] || events[0];
  if (!game) return null;
  const rows = (running.length ? running : [game]).flatMap(e => e.tables);
  const tableRows = rows.filter(t => t.status === 'running');
  const availability = tableRows.length ? tableRows : rows;
  const details = calendar?.find(e => e.group_id === groupId && e.game_id === game.id);
  const base = details?.group_slug ? '/hub/home-games/' + encodeURIComponent(details.group_slug)
    + '?lineupEvent=' + encodeURIComponent(game.id) : null;
  return {
    tables: tableRows.length,
    seated: tableRows.reduce((n, t) => n + t.seats.filter(s => s.status === 'seated').length, 0),
    open: availability.reduce((n, t) => n + Math.max(0, t.capacity - t.seats.length - (t.offers?.length || 0)), 0),
    waiting: (running.length ? running : [game]).reduce((n, e) => n + Number(e.waiting || 0), 0),
    games: uniqueLabels(availability.map(t => [t.gameType || details?.game_type, t.stakes || details?.stakes].filter(Boolean).join(' '))),
    join: base && base + '#lineup',
    reserve: base && board.canReserve && game.tables.some(t => t.status === 'open_for_rsvp') ? base + '&rsvpAction=seat#lineup' : null,
    directions: details?.address_visible === true ? directions(details.address) : null,
  };
}

export function venueSummary(data, venueId) {
  const venue = data?.venue;
  if (!venue || String(venue.id) !== String(venueId)) return null;
  const summary = data.live_summary;
  const tables = data.live_games?.filter(g => g.status === 'running') || [];
  const coordinates = venue.location_quality?.status !== 'conflict' && venue.latitude != null && venue.longitude != null
    && Number.isFinite(Number(venue.latitude)) && Number.isFinite(Number(venue.longitude));
  return {
    tables: summary?.tables_running ?? tables.length,
    seated: summary?.total_seated ?? tables.reduce((n, t) => n + Number(t.seated_count ?? t.current_players ?? 0), 0),
    open: summary?.open_seats ?? tables.reduce((n, t) => n + Math.max(0, Number(t.max_seats || 0) - (t.seated_count ?? t.current_players ?? 0)), 0),
    waiting: summary?.total_waiting ?? (data.waitlists || []).reduce((n, t) => n + Number(t.count ?? t.players?.length ?? 0), 0),
    games: uniqueLabels([...(summary?.games_summary || []).map(g => g.label),
      ...tables.map(t => [t.game_type, t.stakes].filter(Boolean).join(' '))]),
    join: data.links?.waitlist_join === '/hub/commander/waitlist/' + venueId ? data.links.waitlist_join : null,
    directions: coordinates ? directions(venue.latitude + ',' + venue.longitude) : null,
  };
}

// Only the owner may read the listing editor (hg_listing), but a co-host may run
// the TV too. Their own calendar holds the page address, and the public
// directory answers only for a group anyone can see. Both, or no link.
async function publicSlug(supabase, group, userId) {
  const [listed, nights] = await Promise.all([
    supabase.rpc('hg_night_directory', { p_groups: [group] }),
    supabase.rpc('get_user_home_games_calendar', { p_caller_user_id: userId }),
  ]);
  if (listed.error || !listed.data?.[group] || nights.error) return null;
  return nights.data?.find(e => e.group_id === group && e.group_slug)?.group_slug || null;
}

export async function readFloor({ group, venue }, userId, tv = false) {
  if (group) {
    const { supabase } = await import('./supabase');
    const [board, calendar] = await Promise.all([
      supabase.rpc('hg_board', { p_group_id: group }),
      tv ? supabase.rpc('hg_listing', { p_group_id: group }) :
        supabase.rpc('get_user_home_games_calendar', { p_caller_user_id: userId }),
    ]);
    if (board.error) throw board.error;
    const summary = homeSummary(board.data, tv ? [] : calendar.data, group);
    if (tv) {
      const slug = calendar.error ? await publicSlug(supabase, group, userId)
        : calendar.data?.listed === true && !calendar.data.private && calendar.data.slug;
      const join = slug ? '/hub/home-games/' + encodeURIComponent(slug) : null;
      if (!summary) return { tables: 0, open: 0, seated: 0, waiting: 0, games: [], join };
      summary.join = join;
      summary.schedule = board.data.events.slice(0, 6).map(event => [
        event.date, event.time?.slice(0, 5), event.tables[0]?.gameType, event.tables[0]?.stakes,
      ].filter(Boolean).join(' · '));
    }
    return summary;
  }
  const response = await fetch('/api/public/venue/' + encodeURIComponent(venue), { cache: 'no-store' });
  if (!response.ok) throw new Error('Floor unavailable.');
  return venueSummary((await response.json()).data, venue);
}
