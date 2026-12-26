import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, Pause, Volume2 } from 'lucide-react';
import styles from './LessonVoice.module.css';
import {
  cachedVoiceManifest,
  loadVoiceManifest,
  nextVoiceRate,
  pageVoiceTimings,
  pageVoiceUrl,
  readVoicePrefs,
  voiceLangFor,
  voiceManifestUrl,
  writeVoicePrefs,
} from '../../../lib/academy/lessonVoice.mjs';
import { academyMediaCoordinator } from '../../../lib/academy/academyMediaCoordinator.mjs';
import {
  buildCommuteMediaHandlers,
  buildCommuteMediaMetadata,
  createScreenWakeLock,
} from '../../../lib/academy/commuteMode.mjs';

// The recorded voice-over of the page on screen (lessonVoice.mjs). One
// <audio> element stays mounted for the whole lesson, so a browser that
// unlocked it with the learner's first tap lets every later page continue on
// its own. When a page has no recording, or its file fails, the browser's
// speech synthesis reads the page text instead.
export const VOICE_SOURCE_ID = 'lesson-voice';
// The bar's own words, in the reader's interface language. Kept here, not in
// readerUi.mjs, so they load with the bar and not with every reader page.
export const VOICE_UI = Object.freeze({
  en: Object.freeze({
    controls: 'Page Voice', listen: 'Listen', pause: 'Pause', autoRead: 'Auto-Read', speed: 'Voice Speed',
    commute: 'Commute', commuteActive: 'Commute Mode Active',
    loading: 'Loading The Voice', playing: 'Reading This Page Aloud', paused: 'Voice Paused', ended: 'Page Read',
    tapToStart: 'Auto-Read Is On. Tap Anywhere To Start The Voice.', unavailable: 'Voice Is Not Available On This Device',
  }),
  es: Object.freeze({
    controls: 'Voz De La Página', listen: 'Escuchar', pause: 'Pausar', autoRead: 'Lectura Automática', speed: 'Velocidad De Voz',
    commute: 'Modo Viaje', commuteActive: 'Modo Viaje Activo',
    loading: 'Cargando La Voz', playing: 'Leyendo Esta Página En Voz Alta', paused: 'Voz En Pausa', ended: 'Página Leída',
    tapToStart: 'La Lectura Automática Está Activa. Toca En Cualquier Lugar Para Empezar La Voz.',
    unavailable: 'La Voz No Está Disponible En Este Dispositivo',
  }),
});
let gestured = false;

// A tap or key press the reader itself saw. The browser's own sticky
// activation is not used: an automated or restored page can report it
// without the learner ever touching this page.
function hasActivation() {
  return gestured;
}

function speechApi() {
  try {
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    return synth && typeof window.SpeechSynthesisUtterance !== 'undefined' ? synth : null;
  } catch {
    return null;
  }
}

// The read-along and the next-page prefetch are not needed to show a page, so
// they load after it (keeps the lesson page inside its first-load JS budget,
// scripts/ci/check-academy-bundle-budget.mjs). Until they arrive nothing is
// highlighted or prefetched; nothing else waits on them.
let readerExtras = null;
let readerExtrasLoading = null;
function loadReaderExtras() {
  if (readerExtras) return Promise.resolve(readerExtras);
  if (!readerExtrasLoading) {
    readerExtrasLoading = Promise.all([
      import('../../../lib/academy/readAlong.mjs'),
      import('../../../lib/academy/readAlongDom.mjs'),
      import('../../../lib/academy/readerPrefetch.mjs'),
    ]).then(([along, dom, prefetch]) => {
      readerExtras = {
        readAlongPlan: along.readAlongPlan, sentenceAtTime: along.sentenceAtTime,
        sentenceTimeline: along.sentenceTimeline, voiceHashFromUrl: along.voiceHashFromUrl,
        applyReadAlong: dom.applyReadAlong, clearReadAlong: dom.clearReadAlong,
        nextPagePrefetchPlan: prefetch.nextPagePrefetchPlan, prefetchReaderUrls: prefetch.prefetchReaderUrls,
      };
      return readerExtras;
    }, (error) => {
      readerExtrasLoading = null;
      throw error;
    });
  }
  return readerExtrasLoading;
}

// The read-along: while a recorded page plays, the sentence being said is
// highlighted in the page text (readAlong.mjs builds the timeline from the
// narration and the file's duration; readAlongDom.mjs paints it). It runs only
// for the recording made from this page's exact text, and clears whenever
// the voice pauses, ends, fails or the page changes.
function useReadAlong(audioRef, rootRef, page, lang, lessonId, pageIndex, manifestUrl) {
  const state = useRef({ url: null, plan: null, timeline: null, index: -1, frame: 0 });
  const latestPage = useRef({ page, lang, lessonId, pageIndex, manifestUrl });
  latestPage.current = { page, lang, lessonId, pageIndex, manifestUrl };

  const clear = useCallback(() => {
    const current = state.current;
    if (current.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(current.frame);
    current.frame = 0;
    current.index = -1;
    readerExtras?.clearReadAlong(rootRef?.current);
  }, [rootRef]);

  const tick = useCallback(() => {
    const current = state.current;
    current.frame = 0;
    const audio = audioRef.current;
    const extras = readerExtras;
    if (!extras || !audio || audio.paused || audio.ended) return clear();
    const { readAlongPlan, sentenceAtTime, sentenceTimeline, voiceHashFromUrl, applyReadAlong, clearReadAlong } = extras;
    const url = audio.getAttribute('src');
    if (url !== current.url) {
      current.url = url;
      current.timeline = null;
      let plan = null;
      try {
        plan = readAlongPlan(latestPage.current.page, latestPage.current.lang, voiceHashFromUrl(url));
      } catch {}
      current.plan = plan;
    }
    if (current.plan && !current.timeline && Number.isFinite(audio.duration) && audio.duration > 0) {
      const { lessonId: id, pageIndex: index, lang: voiceLang, manifestUrl: mUrl } = latestPage.current;
      const manifest = mUrl ? cachedVoiceManifest(mUrl) : null;
      const exactTimings = manifest ? pageVoiceTimings(manifest, id, index, voiceLang) : null;
      current.timeline = sentenceTimeline(current.plan.sentences, audio.duration, undefined, exactTimings) || false;
    }
    if (current.timeline) {
      const index = sentenceAtTime(current.timeline, audio.currentTime);
      if (index !== current.index) {
        current.index = index;
        const target = index >= 0 ? current.plan.sentences[index]?.target : null;
        if (!target || !applyReadAlong(rootRef?.current, target)) clearReadAlong(rootRef?.current);
      }
    }
    if (current.plan && current.timeline !== false && typeof requestAnimationFrame === 'function') {
      current.frame = requestAnimationFrame(tick);
    }
    return undefined;
  }, [audioRef, clear, rootRef]);

  const start = useCallback(() => {
    if (readerExtras) {
      if (!state.current.frame) tick();
      return;
    }
    loadReaderExtras().then(() => {
      const audio = audioRef.current;
      if (audio && !audio.paused && !audio.ended && !state.current.frame) tick();
    }, () => {});
  }, [audioRef, tick]);

  // A new page or language is a new text: forget the plan and clear.
  useEffect(() => {
    state.current.url = null;
    state.current.plan = null;
    state.current.timeline = null;
    clear();
  }, [page, lang, clear]);
  useEffect(() => clear, [clear]);
  return { start, stop: clear };
}

export default function LessonVoiceBar({ lessonId, lessonLang, pageIndex, fallbackText, speechLang, courseLang, title, album, rate = 1, onRateChange,
  page = null, readAlongRoot = null, nextPage = null, nextActivity = null, deckStyle = '4color',
  totalPages = 0, onPrevPage = null, onNextPage = null }) {
  const ui = VOICE_UI[courseLang === 'es' ? 'es' : 'en'];
  const lang = voiceLangFor(lessonId, lessonLang);
  const manifestUrl = voiceManifestUrl(lessonId);
  const audioRef = useRef(null);
  const seqRef = useRef(0);
  const sourceRef = useRef(null);
  const pendingAutoRef = useRef(false);
  const autoAdvancingRef = useRef(false);
  const wakeLockRef = useRef(null);
  const [status, setStatus] = useState('idle');
  const [progress, setProgress] = useState(0);
  const [autoRead, setAutoRead] = useState(() => readVoicePrefs().autoRead);
  const [commuteMode, setCommuteMode] = useState(false);
  const canAutoAdvance = Boolean(page?.kind === 'teaching' && nextPage && typeof onNextPage === 'function');
  const latest = useRef({});
  latest.current = { lessonId, pageIndex, lang, fallbackText, speechLang, rate, manifestUrl, autoRead, commuteMode, canAutoAdvance };

  useEffect(() => {
    if (manifestUrl) loadVoiceManifest(manifestUrl);
  }, [manifestUrl]);

  const readAlong = useReadAlong(audioRef, readAlongRoot, page, lang, lessonId, pageIndex, manifestUrl);

  // The next page only: its recorded voice and card art, at idle and low
  // priority (readerPrefetch.mjs). A page turn cancels what has not started.
  useEffect(() => {
    if (!nextPage) return undefined;
    let cancel = () => {};
    let live = true;
    const queue = (manifest) => {
      if (!live) return;
      const voiceUrl = manifest ? pageVoiceUrl(manifest, lessonId, pageIndex + 1, lang) : null;
      loadReaderExtras().then(({ nextPagePrefetchPlan, prefetchReaderUrls }) => {
        if (live) cancel = prefetchReaderUrls(nextPagePrefetchPlan({ voiceUrl, page: nextPage, activity: nextActivity, deckStyle }));
      }, () => {});
    };
    const ready = manifestUrl ? cachedVoiceManifest(manifestUrl) : null;
    if (ready || !manifestUrl) queue(ready || null);
    else loadVoiceManifest(manifestUrl).then(queue, () => queue(null));
    return () => { live = false; cancel(); };
  }, [lessonId, pageIndex, lang, manifestUrl, nextPage, nextActivity, deckStyle]);

  const report = useCallback((playing) => {
    if (typeof window === 'undefined') return;
    academyMediaCoordinator().setPlaying(VOICE_SOURCE_ID, playing);
  }, []);

  const halt = useCallback((nextStatus = 'idle') => {
    seqRef.current += 1;
    autoAdvancingRef.current = false;
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      try { audio.pause(); } catch {}
    }
    if (sourceRef.current === 'speech') {
      try { speechApi()?.cancel(); } catch {}
    }
    sourceRef.current = null;
    setStatus(nextStatus);
    report(false);
  }, [report]);

  const speak = useCallback((seq) => {
    const synth = speechApi();
    const { fallbackText: text, speechLang: speechLanguage, rate: speechRate } = latest.current;
    if (!synth || !text) {
      sourceRef.current = null;
      setStatus('unavailable');
      report(false);
      return;
    }
    try {
      synth.cancel();
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.lang = speechLanguage || 'en-US';
      utterance.rate = speechRate;
      utterance.onboundary = (event) => {
        if (seq === seqRef.current && text.length) setProgress(Math.min(1, (event.charIndex || 0) / text.length));
      };
      utterance.onend = () => {
        if (seq !== seqRef.current) return;
        sourceRef.current = null;
        setProgress(1);
        if (latest.current.commuteMode && latest.current.canAutoAdvance && typeof latestControls.current.onNextPage === 'function') {
          autoAdvancingRef.current = true;
          setStatus('loading');
          Promise.resolve(latestControls.current.onNextPage()).finally(() => {
            if (seq === seqRef.current && autoAdvancingRef.current) {
              autoAdvancingRef.current = false;
              setStatus('ended');
              report(false);
              void wakeLockRef.current?.release();
            }
          });
          return;
        }
        autoAdvancingRef.current = false;
        setStatus('ended');
        report(false);
      };
      utterance.onerror = () => {
        if (seq !== seqRef.current) return;
        sourceRef.current = null;
        setStatus('idle');
        report(false);
      };
      sourceRef.current = 'speech';
      setStatus('playing');
      synth.speak(utterance);
    } catch {
      sourceRef.current = null;
      setStatus('unavailable');
      report(false);
    }
  }, [report]);

  const playFile = useCallback((seq, url) => {
    const audio = audioRef.current;
    if (!audio) return speak(seq);
    sourceRef.current = 'voice';
    if (audio.getAttribute('src') !== url) {
      audio.setAttribute('src', url);
      try { audio.load?.(); } catch {}
    } else {
      try { audio.currentTime = 0; } catch {}
    }
    audio.playbackRate = latest.current.rate;
    setStatus('loading');
    let result;
    try {
      result = audio.play();
    } catch (error) {
      result = Promise.reject(error);
    }
    Promise.resolve(result).then(() => {
      if (seq === seqRef.current) setStatus('playing');
    }, (error) => {
      if (seq !== seqRef.current || sourceRef.current !== 'voice') return;
      if (error?.name === 'NotAllowedError') {
        // The browser wants a gesture first: wait for the learner's next tap.
        sourceRef.current = null;
        pendingAutoRef.current = true;
        setStatus('idle');
        report(false);
        return;
      }
      speak(seq);
    });
  }, [report, speak]);

  const start = useCallback(() => {
    pendingAutoRef.current = false;
    halt('loading');
    const seq = seqRef.current;
    setProgress(0);
    report(true);
    const { manifestUrl: url, lessonId: id, pageIndex: index, lang: voiceLang } = latest.current;
    const begin = (manifest) => {
      if (seq !== seqRef.current) return;
      const file = manifest ? pageVoiceUrl(manifest, id, index, voiceLang) : null;
      if (file) playFile(seq, file);
      else speak(seq);
    };
    // A manifest loaded before the tap starts the audio inside the gesture.
    const ready = url ? cachedVoiceManifest(url) : null;
    if (ready || !url) begin(ready || null);
    else loadVoiceManifest(url).then(begin);
  }, [halt, playFile, report, speak]);

  const resume = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || sourceRef.current !== 'voice') return start();
    const seq = seqRef.current;
    report(true);
    setStatus('playing');
    Promise.resolve(audio.play()).catch(() => {
      if (seq === seqRef.current) start();
    });
    return undefined;
  }, [report, start]);

  const pause = useCallback(() => {
    if (sourceRef.current === 'voice' && audioRef.current) {
      try { audioRef.current.pause(); } catch {}
      setStatus('paused');
      report(false);
      return;
    }
    halt('paused');
  }, [halt, report]);

  const playing = status === 'playing' || status === 'loading';
  const hasPrevPage = typeof onPrevPage === 'function';
  const hasNextPage = typeof onNextPage === 'function';
  const latestControls = useRef({});
  latestControls.current = { start, resume, pause, halt, playing, status, onPrevPage, onNextPage };

  // Keep the screen awake while recorded voice playback or hands-free Commute
  // auto-advance is active; release on pause, stop, end or unmount, and
  // re-acquire on visibilitychange when returning to a visible tab.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const controller = createScreenWakeLock();
    wakeLockRef.current = controller;
    return () => {
      wakeLockRef.current = null;
      void controller.dispose();
    };
  }, []);

  useEffect(() => {
    const controller = wakeLockRef.current;
    if (!controller) return;
    if (playing || autoAdvancingRef.current) void controller.acquire();
    else void controller.release();
  }, [playing, commuteMode]);

  // Register with the media coordinator: video and voice never overlap, and
  // the lock screen and headphones follow the voice while it reads.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    return academyMediaCoordinator().register(VOICE_SOURCE_ID, {
      kind: 'narration',
      silence: () => {
        autoAdvancingRef.current = false;
        if (sourceRef.current || latestControls.current.playing) latestControls.current.halt('idle');
      },
      metadata: buildCommuteMediaMetadata({ title, album, pageIndex, totalPages }),
      handlers: buildCommuteMediaHandlers({
        onPlay: () => (latestControls.current.status === 'paused' ? latestControls.current.resume() : latestControls.current.start()),
        onPause: () => latestControls.current.pause(),
        onStop: () => latestControls.current.halt('idle'),
        onPrevPage: hasPrevPage ? () => latestControls.current.onPrevPage?.() : null,
        onNextPage: hasNextPage ? () => latestControls.current.onNextPage?.() : null,
      }),
    });
  }, [title, album, pageIndex, totalPages, hasPrevPage, hasNextPage]);

  // A new page stops the voice. With auto-read on, it reads the new page,
  // once the learner has interacted with the page at least once.
  useEffect(() => {
    const wasAutoAdvancing = autoAdvancingRef.current;
    autoAdvancingRef.current = false;
    latestControls.current.halt('idle');
    setProgress(0);
    pendingAutoRef.current = false;
    if (!latest.current.autoRead && !wasAutoAdvancing) return;
    if (hasActivation() || wasAutoAdvancing) latestControls.current.start();
    else pendingAutoRef.current = true;
  }, [lessonId, pageIndex, lang]);

  // The first tap or key press anywhere on the page starts auto-read.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onGesture = (event) => {
      gestured = true;
      if (!pendingAutoRef.current || !latest.current.autoRead) return;
      if (event.target?.closest?.('[data-academy-voice]')) return;
      pendingAutoRef.current = false;
      latestControls.current.start();
    };
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    return () => {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    };
  }, []);

  // Leaving the page stops the voice; hiding the tab pauses unless Commute Mode
  // is explicitly active for lock-screen listening. Unmounting always halts.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const stop = () => {
      autoAdvancingRef.current = false;
      if (latestControls.current.playing) latestControls.current.pause();
    };
    const onVisibility = () => {
      if (document.hidden && !latest.current.commuteMode) stop();
    };
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('visibilitychange', onVisibility);
      autoAdvancingRef.current = false;
      latestControls.current.halt('idle');
    };
  }, []);

  // The reader's speed: the saved speed on first load, then every change
  // (here or in the reading settings) is applied and saved.
  const rateLoaded = useRef(false);
  useEffect(() => {
    if (!rateLoaded.current) {
      rateLoaded.current = true;
      const saved = readVoicePrefs().rate;
      if (saved !== rate) {
        onRateChange?.(saved);
        return;
      }
    } else {
      writeVoicePrefs({ rate });
    }
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, onRateChange]);

  function onAudioError() {
    readAlong.stop();
    if (sourceRef.current !== 'voice') return;
    speak(seqRef.current);
  }

  function onAudioEnded() {
    readAlong.stop();
    if (sourceRef.current !== 'voice') return;
    sourceRef.current = null;
    setProgress(1);
    const seq = seqRef.current;
    if (latest.current.commuteMode && latest.current.canAutoAdvance && typeof latestControls.current.onNextPage === 'function') {
      autoAdvancingRef.current = true;
      setStatus('loading');
      Promise.resolve(latestControls.current.onNextPage()).finally(() => {
        if (seq === seqRef.current && autoAdvancingRef.current) {
          autoAdvancingRef.current = false;
          setStatus('ended');
          report(false);
          void wakeLockRef.current?.release();
        }
      });
      return;
    }
    autoAdvancingRef.current = false;
    setStatus('ended');
    report(false);
  }

  function onTimeUpdate(event) {
    if (sourceRef.current === 'voice' && !event.currentTarget.paused) readAlong.start();
    const { currentTime, duration } = event.currentTarget;
    if (duration > 0 && Number.isFinite(duration)) setProgress(Math.min(1, currentTime / duration));
  }

  function toggle() {
    gestured = true;
    if (playing) pause();
    else if (status === 'paused') resume();
    else start();
  }

  function toggleAutoRead() {
    gestured = true;
    const next = !autoRead;
    writeVoicePrefs({ autoRead: next });
    setAutoRead(next);
    latest.current.autoRead = next;
    pendingAutoRef.current = false;
    if (next && !playing && status !== 'paused') start();
  }

  function cycleRate() {
    gestured = true;
    onRateChange?.(nextVoiceRate(rate));
  }

  function toggleCommuteMode() {
    gestured = true;
    const next = !commuteMode;
    setCommuteMode(next);
    latest.current.commuteMode = next;
    if (next) {
      if (!autoRead) {
        writeVoicePrefs({ autoRead: true });
        setAutoRead(true);
        latest.current.autoRead = true;
      }
      pendingAutoRef.current = false;
      if (!playing) {
        if (status === 'paused') resume();
        else start();
      }
    } else {
      autoAdvancingRef.current = false;
    }
  }

  function replayFromStart() {
    gestured = true;
    const audio = audioRef.current;
    if (audio && sourceRef.current === 'voice') {
      try {
        audio.currentTime = 0;
      } catch {}
    }
    start();
  }

  const shortcutControlsRef = useRef({});
  shortcutControlsRef.current = { toggle, replayFromStart, toggleCommuteMode };

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onVoiceShortcut = () => shortcutControlsRef.current.toggle?.();
    const onReplayShortcut = () => shortcutControlsRef.current.replayFromStart?.();
    const onCommuteShortcut = () => shortcutControlsRef.current.toggleCommuteMode?.();
    window.addEventListener('sp-academy-shortcut-voice', onVoiceShortcut);
    window.addEventListener('sp-academy-shortcut-replay', onReplayShortcut);
    window.addEventListener('sp-academy-shortcut-commute', onCommuteShortcut);
    return () => {
      window.removeEventListener('sp-academy-shortcut-voice', onVoiceShortcut);
      window.removeEventListener('sp-academy-shortcut-replay', onReplayShortcut);
      window.removeEventListener('sp-academy-shortcut-commute', onCommuteShortcut);
    };
  }, []);

  // Seek by the measured sentence starts of the actual file. Never seek
  // speech synthesis or carry a previous page's offsets into a new file.
  const manifest = manifestUrl && sourceRef.current === 'voice' &&
    (status === 'playing' || status === 'paused') ? cachedVoiceManifest(manifestUrl) : null;
  const spans = manifest && pageVoiceUrl(manifest, lessonId, pageIndex, lang) === audioRef.current?.getAttribute?.('src')
    ? pageVoiceTimings(manifest, lessonId, pageIndex, lang) : null;
  const sentence = spans ? Math.max(0, spans.findLastIndex(([ms]) => ms <= (audioRef.current?.currentTime || 0) * 1000)) : 0;
  function replayLine(index) {
    if (!spans?.[index] || !audioRef.current) return;
    audioRef.current.currentTime = spans[index][0] / 1000;
    if (status === 'paused') resume();
  }
  const statusText = commuteMode && playing
    ? ui.commuteActive
    : (ui[status] || (autoRead && !hasActivation() ? ui.tapToStart : ''));

  return (
    <div className={styles.bar} data-academy-voice="" data-voice-status={status} data-voice-source={sourceRef.current || undefined}
      data-commute-mode={commuteMode ? 'true' : undefined}>
      <div className={styles.controls} role="toolbar" aria-label={ui.controls}>
        <button type="button" data-training-raw-control="true" className={styles.listen} aria-pressed={playing} onClick={toggle}>
          {playing ? <Pause size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
          <span>{playing ? ui.pause : ui.listen}</span>
        </button>
        <button type="button" data-training-raw-control="true" className={styles.option} aria-pressed={autoRead} onClick={toggleAutoRead}>
          {ui.autoRead}
        </button>
        <button type="button" data-training-raw-control="true" className={styles.option} aria-label={ui.speed + ' ' + rate + 'x'} onClick={cycleRate}>
          {rate + 'x'}
        </button>
        <button type="button" data-training-raw-control="true" className={styles.option + ' ' + styles.commute} aria-pressed={commuteMode} title={ui.commute} onClick={toggleCommuteMode}>
          <Headphones size={17} aria-hidden="true" />
          <span className={styles.commuteLabel}>{ui.commute}</span>
        </button>
      </div>
      {spans?.length > 1 && !commuteMode && <div className={styles.segments}>
        <button type="button" data-training-raw-control="true" disabled={!sentence}
          onClick={() => replayLine(sentence - 1)}>{lang === 'es' ? 'Frase Anterior' : 'Previous Sentence'}</button>
        <button type="button" data-training-raw-control="true" onClick={() => replayLine(sentence)}>
          {lang === 'es' ? 'Repetir Frase' : 'Replay Sentence'}
        </button>
        <span>{sentence + 1} / {spans.length}</span>
      </div>}
      <div className={styles.track} aria-hidden="true">
        <span className={styles.fill} style={{ transform: 'scaleX(' + progress + ')' }} />
      </div>
      <p className={styles.status} aria-live="polite">{statusText}</p>
      <audio ref={audioRef} preload="none" crossOrigin="anonymous" hidden
        onTimeUpdate={onTimeUpdate} onEnded={onAudioEnded} onError={onAudioError}
        onPlaying={readAlong.start} onLoadedMetadata={readAlong.start} onPause={readAlong.stop} onEmptied={readAlong.stop} />
    </div>
  );
}
