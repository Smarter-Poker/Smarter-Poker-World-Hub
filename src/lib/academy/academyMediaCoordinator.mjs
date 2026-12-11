/**
 * POKER ACADEMY MEDIA COORDINATOR
 * ===========================================================================
 * One owner for lesson audio at a time. Lesson narration (speech synthesis)
 * and lesson videos register here, and the coordinator:
 *
 *   - stops the others when one medium becomes audible (narration starting,
 *     or a video playing with sound), so they never talk over each other;
 *   - lets a muted video run beside nothing audible, and tells a video that
 *     wants to start by itself whether narration is already speaking, so a
 *     slow-loading video never interrupts narration that started first;
 *   - points the Media Session (lock screen, headphones, car controls) at the
 *     medium that is actually playing, then at the one used last.
 *
 * Older Academy players (video library, inline lab clips) still announce
 * audible playback with the window event 'sp-academy-media-play'
 * ({ source: 'video', slug } or { source: 'tts' }). The coordinator sends the
 * same event when a medium here becomes audible and stops its own media when
 * an older player announces itself.
 *
 * pickMediaSessionOwner is pure and tested directly; createMediaCoordinator
 * takes its window and navigator so tests can drive it without a browser.
 * ===========================================================================
 */

export const MEDIA_PLAY_EVENT = 'sp-academy-media-play';
const SESSION_ACTIONS = ['play', 'pause', 'previoustrack', 'nexttrack', 'seekbackward', 'seekforward', 'seekto', 'stop'];

/**
 * Which registered source the Media Session controls: a narration source
 * (whole-lesson speech or the recorded page voice) while it speaks;
 * otherwise a playing video (the most recently started); otherwise the
 * source used last; otherwise narration, so the lock-screen play button
 * can still read the lesson.
 */
export function pickMediaSessionOwner(sources, lastUsed = null) {
  const list = Array.isArray(sources) ? sources : [];
  // The whole-lesson narration and the page voice are both narration; the
  // one speaking owns the controls.
  const speaking = list.find((source) => source.kind === 'narration' && source.playing);
  if (speaking) return speaking.id;
  const narration = list.find((source) => source.kind === 'narration');
  const playing = list.filter((source) => source.kind === 'video' && source.playing)
    .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  if (playing.length) return playing[0].id;
  if (lastUsed && list.some((source) => source.id === lastUsed)) return lastUsed;
  return narration ? narration.id : null;
}

export function createMediaCoordinator({ win = typeof window !== 'undefined' ? window : null, nav = typeof navigator !== 'undefined' ? navigator : null } = {}) {
  const sources = new Map();
  let lastUsed = null;
  let clock = 0;
  let listening = false;

  function session() {
    const ms = nav && nav.mediaSession;
    return ms && typeof ms.setActionHandler === 'function' ? ms : null;
  }

  function applyMediaSession() {
    const ms = session();
    if (!ms) return null;
    const owner = sources.get(pickMediaSessionOwner([...sources.values()], lastUsed)) || null;
    try {
      const Metadata = win && typeof win.MediaMetadata === 'function' ? win.MediaMetadata : null;
      if (owner?.metadata && Metadata) ms.metadata = new Metadata(owner.metadata);
      ms.playbackState = owner ? (owner.playing ? 'playing' : 'paused') : 'none';
    } catch {}
    for (const action of SESSION_ACTIONS) {
      try {
        const handler = owner?.handlers?.[action];
        ms.setActionHandler(action, typeof handler === 'function' ? handler : null);
      } catch {
        // Browsers reject actions they do not support.
      }
    }
    return owner ? owner.id : null;
  }

  function announce(detail) {
    if (!win || typeof win.dispatchEvent !== 'function' || typeof win.CustomEvent !== 'function') return;
    try {
      win.dispatchEvent(new win.CustomEvent(MEDIA_PLAY_EVENT, { detail: { ...detail, coordinator: true } }));
    } catch {}
  }

  function silenceOthers(exceptId) {
    for (const source of sources.values()) {
      if (source.id === exceptId) continue;
      try {
        source.silence?.();
      } catch {}
      source.playing = false;
    }
  }

  function onLegacyPlay(event) {
    const detail = event?.detail || {};
    if (detail.coordinator) return;
    // Narration announcing itself only stops videos (it is never silenced by
    // its own announcement); an older video player stops everything here.
    for (const source of sources.values()) {
      if (detail.source === 'tts' && source.kind === 'narration') continue;
      if (detail.source === 'video' && detail.slug && detail.slug === source.id) continue;
      try {
        source.silence?.();
      } catch {}
      source.playing = false;
    }
    applyMediaSession();
  }

  function ensureListening() {
    if (listening || !win || typeof win.addEventListener !== 'function') return;
    win.addEventListener(MEDIA_PLAY_EVENT, onLegacyPlay);
    listening = true;
  }

  /**
   * Register a narration or video source. `silence` stops it (pause a video,
   * cancel speech); `handlers` are its Media Session actions; `metadata` its
   * MediaMetadata init. Returns a function that removes it.
   */
  function register(id, { kind, silence, handlers, metadata } = {}) {
    if (!id || (kind !== 'narration' && kind !== 'video')) throw new Error('Unknown media source');
    ensureListening();
    const existing = sources.get(id);
    sources.set(id, { id, kind, silence, handlers: handlers || {}, metadata: metadata || null,
      playing: existing?.playing || false, startedAt: existing?.startedAt || 0 });
    applyMediaSession();
    return () => {
      if (sources.get(id)?.silence !== silence) return;
      sources.delete(id);
      if (lastUsed === id) lastUsed = null;
      applyMediaSession();
    };
  }

  function update(id, changes) {
    const source = sources.get(id);
    if (!source) return;
    Object.assign(source, changes);
    applyMediaSession();
  }

  /**
   * A source started or stopped. When it starts audibly (narration, or a
   * video with sound) every other source is silenced and older players are
   * told. A muted video interrupts nothing.
   */
  function setPlaying(id, playing, { audible = true } = {}) {
    const source = sources.get(id);
    if (!source) return;
    if (playing) {
      if (audible) {
        silenceOthers(id);
        announce(source.kind === 'narration' ? { source: 'tts' } : { source: 'video', slug: id });
      }
      source.playing = true;
      source.startedAt = ++clock;
      lastUsed = id;
    } else {
      source.playing = false;
    }
    applyMediaSession();
  }

  /** A playing video was unmuted: it now owns the audio. */
  function becameAudible(id) {
    const source = sources.get(id);
    if (!source || !source.playing) return;
    silenceOthers(id);
    source.playing = true;
    announce({ source: 'video', slug: id });
    applyMediaSession();
  }

  function narrationActive() {
    for (const source of sources.values()) if (source.kind === 'narration' && source.playing) return true;
    try {
      return Boolean(win?.speechSynthesis?.speaking);
    } catch {
      return false;
    }
  }

  function snapshot() {
    return { owner: pickMediaSessionOwner([...sources.values()], lastUsed), lastUsed,
      sources: [...sources.values()].map(({ id, kind, playing }) => ({ id, kind, playing })) };
  }

  return { register, update, setPlaying, becameAudible, narrationActive, applyMediaSession, snapshot };
}

let shared = null;
/** The page's single coordinator (one per browser tab). */
export function academyMediaCoordinator() {
  if (!shared) shared = createMediaCoordinator();
  return shared;
}
