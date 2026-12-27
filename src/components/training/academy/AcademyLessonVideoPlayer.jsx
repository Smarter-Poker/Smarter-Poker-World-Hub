import { supplementFilm, supplementPoster } from './supplementFilm.mjs';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Subtitles, Volume2, VolumeX } from 'lucide-react';
import AcademyCopy from './AcademyCopy';
import styles from './AcademyLessonVideoPlayer.module.css';
import { academyMediaCoordinator } from '../../../lib/academy/academyMediaCoordinator.mjs';
import {
  PLAYBACK_RATES,
  autoplayDecision,
  captionRetryTrack,
  clampPlaybackRate,
  mediaTitle,
  parseVtt,
  playRejection,
  playerCopy,
  sanitizeLessonMedia,
  transcriptFromCues,
  transcriptFromJson,
} from '../../../lib/academy/lessonVideoPlayer.mjs';

/**
 * The Poker Academy lesson video player, used by the reader for card clips,
 * worked-example clips and Course 2 demonstrations.
 *
 * It starts muted on its own when the browser allows it and narration is not
 * speaking, offers play/pause, replay, speed, sound, captions on or off in the
 * course language, and a transcript. A failed video or caption file can be
 * retried. Leaving the page, hiding the tab or unmounting stops it, and the
 * media coordinator keeps narration and video from playing over each other
 * and points the lock-screen controls at whichever is playing.
 */
export default function AcademyLessonVideoPlayer({ media, lang = 'en', autoPlay = true, onEnded, className }) {
  const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const safe = useMemo(() => sanitizeLessonMedia(media, origin ? { origin } : undefined), [media, origin]);
  const copy = playerCopy(lang);
  const title = mediaTitle(safe, lang);
  const id = safe?.id || safe?.src || 'academy-video';

  const videoRef = useRef(null);
  const startedRef = useRef(false);
  const userPlayRef = useRef(false);
  const playAfterLoadRef = useRef(false);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const [videoAttempt, setVideoAttempt] = useState(0);
  const [captionAttempt, setCaptionAttempt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [rate, setRate] = useState(1);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [captionError, setCaptionError] = useState(false);
  const [note, setNote] = useState(null);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [transcript, setTranscript] = useState({ key: '', lines: null, failed: false });

  const track = captionRetryTrack(safe, lang, captionAttempt);
  const transcriptKey = `${id}:${track?.lang || 'none'}`;

  const coordinator = typeof window !== 'undefined' ? academyMediaCoordinator() : null;

  const pauseVideo = useCallback(() => {
    try {
      videoRef.current?.pause();
    } catch {}
  }, []);

  const userPlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    userPlayRef.current = true;
    setNote(null);
    video.play()?.catch?.((error) => {
      userPlayRef.current = false;
      if (playRejection(error) === 'failed') setLoadError(true);
    });
  }, []);

  // Register with the coordinator: it can silence this video and gives it the
  // lock-screen controls while it plays or was used last.
  useEffect(() => {
    if (!coordinator || !safe) return undefined;
    const seek = (delta) => {
      const video = videoRef.current;
      if (video && Number.isFinite(video.duration)) video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + delta));
    };
    const unregister = coordinator.register(id, {
      kind: 'video',
      silence: pauseVideo,
      metadata: { title, artist: 'Smarter.Poker Poker Academy', album: 'Poker Academy Lesson Video',
        ...(safe.poster ? { artwork: [{ src: safe.poster, sizes: '720x944', type: 'image/webp' }] } : {}) },
      handlers: {
        play: userPlay,
        pause: pauseVideo,
        stop: pauseVideo,
        seekbackward: () => seek(-10),
        seekforward: () => seek(10),
        seekto: (details) => {
          const video = videoRef.current;
          if (video && Number.isFinite(details?.seekTime)) video.currentTime = details.seekTime;
        },
      },
    });
    // Registering again (a title arrived) keeps a playing video in charge of the controls.
    const video = videoRef.current;
    if (video && !video.paused) coordinator.setPlaying(id, true, { audible: false });
    return unregister;
  }, [coordinator, id, safe, title, pauseVideo, userPlay]);

  // Leaving the page or closing the tab pauses the video; unmounting (a page
  // turn, a lesson change) also releases the file so no audio keeps playing.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onHide = () => pauseVideo();
    const onVisibility = () => { if (document.visibilityState === 'hidden') pauseVideo(); };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    const video = videoRef.current;
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
      try {
        video?.pause();
        video?.removeAttribute('src');
        video?.load();
      } catch {}
      coordinator?.setPlaying(id, false);
    };
  }, [coordinator, id, pauseVideo, videoAttempt]);

  // React does not attach load or error listeners to <track>, so listen
  // directly: a failed caption file offers a retry in the course language.
  const captionsOnRef = useRef(captionsOn);
  captionsOnRef.current = captionsOn;
  // Read the actual text track, including its cue times. A separately
  // authored transcript may join several cues and cannot supply offsets.
  const [chapter, setChapter] = useState(null);
  const [cueIndex, setCueIndex] = useState(-1);
  const trackRef = useCallback((element) => {
    if (!element) return;
    element.addEventListener('load', () => {
      if (element.parentElement !== videoRef.current) return;
      const timed = element.track;
      element.track.mode = captionsOnRef.current ? 'showing' : 'hidden';
      const cues = Array.from(timed.cues || []);
      setChapter({ element, cues });
      const active = () => {
        if (element.parentElement === videoRef.current) setCueIndex(cues.indexOf(timed.activeCues?.[0]));
      };
      timed.oncuechange = active;
      active();
    });
    element.addEventListener('error', () => setCaptionError(true));
  }, []);

  // Show or hide the caption track without reloading it.
  useEffect(() => {
    const textTrack = videoRef.current?.textTracks?.[0];
    if (textTrack) textTrack.mode = captionsOn ? 'showing' : 'hidden';
  }, [captionsOn, track?.key]);

  // A new course language or a caption retry starts with a clean error.
  useEffect(() => setCaptionError(false), [track?.key]);

  // Transcript: the transcript file, else the active caption file.
  useEffect(() => {
    if (!safe || (!transcriptOpen && !loadError) || transcript.key === transcriptKey) return undefined;
    let cancelled = false;
    const lang = track?.lang || 'en';
    const given = transcriptFromJson(safe.transcript, lang);
    if (given) {
      setTranscript({ key: transcriptKey, lines: given, failed: false });
      return undefined;
    }
    (async () => {
      try {
        let lines = null;
        if (safe.transcriptUrl) {
          const response = await fetch(safe.transcriptUrl, { credentials: 'same-origin' });
          if (response.ok) lines = transcriptFromJson(await response.json(), lang);
        }
        if (!lines && track?.src) {
          const response = await fetch(track.src, { credentials: 'same-origin' });
          if (response.ok) lines = transcriptFromCues(parseVtt(await response.text()));
        }
        if (!cancelled) setTranscript({ key: transcriptKey, lines: lines?.length ? lines : null, failed: !lines?.length });
      } catch {
        if (!cancelled) setTranscript({ key: transcriptKey, lines: null, failed: true });
      }
    })();
    return () => { cancelled = true; };
  }, [safe, transcriptOpen, loadError, transcript.key, transcriptKey, track?.lang, track?.src]);

  if (!safe) return null;

  function tryAutoplay() {
    const video = videoRef.current;
    if (!video) return;
    if (playAfterLoadRef.current) {
      playAfterLoadRef.current = false;
      userPlay();
      return;
    }
    const decision = autoplayDecision({
      enabled: autoPlay,
      alreadyStarted: startedRef.current,
      narrationActive: coordinator?.narrationActive() || false,
      reducedMotion: typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      hidden: document.visibilityState === 'hidden',
    });
    startedRef.current = true;
    if (!decision.autoplay) {
      if (decision.reason === 'narration') setNote('narration');
      return;
    }
    video.muted = true;
    video.play()?.catch?.((error) => {
      const outcome = playRejection(error);
      if (outcome === 'blocked') setNote('blocked');
      else if (outcome === 'failed') setLoadError(true);
    });
  }

  function onPlay() {
    const video = videoRef.current;
    setPlaying(true);
    setNote(null);
    const audible = userPlayRef.current || Boolean(video && !video.muted);
    userPlayRef.current = false;
    coordinator?.setPlaying(id, true, { audible });
  }

  function onPause() {
    setPlaying(false);
    coordinator?.setPlaying(id, false);
  }

  function onVolumeChange() {
    const video = videoRef.current;
    if (!video) return;
    setMuted(video.muted);
    if (!video.muted && !video.paused) coordinator?.becameAudible(id);
  }

  function applyRate(next) {
    const value = clampPlaybackRate(next);
    setRate(value);
    const video = videoRef.current;
    if (video) {
      video.playbackRate = value;
      video.defaultPlaybackRate = value;
    }
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) userPlay();
    else video.pause();
  }

  function replay() {
    const video = videoRef.current;
    if (!video) return;
    try {
      video.currentTime = 0;
    } catch {}
    userPlay();
  }

  function toggleSound() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
  }

  function retryVideo() {
    setLoadError(false);
    setNote(null);
    playAfterLoadRef.current = true;
    setVideoAttempt((n) => n + 1);
  }

  const cinema = videoAttempt === 0 && supplementFilm(safe.src);
  const crossOrigin = cinema ? 'anonymous' : /^https?:/i.test(safe.src) && origin && !safe.src.startsWith(origin + '/') ? 'anonymous' : undefined;
  const statusText = loadError ? copy.loadFailed : note === 'blocked' ? copy.autoplayBlocked : note === 'narration' ? copy.waitingForNarration : '';

  return (
    <div className={[styles.player, className].filter(Boolean).join(' ')} data-academy-video={safe.kind || 'lesson'}
      data-playing={playing || undefined}>
      <video
        key={videoAttempt}
        ref={videoRef}
        className={styles.video}
        src={cinema || safe.src}
        style={cinema ? { aspectRatio: '16 / 9' } : undefined}
        poster={supplementPoster(cinema) || safe.poster}
        crossOrigin={crossOrigin}
        controls
        controlsList="nodownload"
        disablePictureInPicture
        playsInline
        muted
        preload="metadata"
        aria-label={copy.player(title)}
        onCanPlay={tryAutoplay}
        onLoadedMetadata={() => applyRate(rate)}
        onPlay={onPlay}
        onPause={onPause}
        onEnded={() => { onPause(); onEndedRef.current?.(); }}
        onVolumeChange={onVolumeChange}
        onError={() => {
          if (!cinema) { setLoadError(true); return; }
          playAfterLoadRef.current = userPlayRef.current || playing;
          setVideoAttempt((n) => n + 1);
        }}
      >
        {track && (
          <track
            key={track.key}
            kind="captions"
            src={track.src}
            srcLang={track.srcLang}
            label={track.label}
            default
            ref={trackRef}
          />
        )}
      </video>

      <div className={styles.toolbar} role="group" aria-label={title}>
        <button type="button" data-training-raw-control="true" onClick={togglePlay} disabled={loadError}>
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          <span>{playing ? copy.pause : copy.play}</span>
        </button>
        <button type="button" data-training-raw-control="true" onClick={replay} disabled={loadError}>
          <RotateCcw size={16} aria-hidden="true" />
          <span>{copy.replay}</span>
        </button>
        <label className={styles.speed}>
          <span>{copy.speed}</span>
          <select value={rate} onChange={(event) => applyRate(event.target.value)} disabled={loadError}>
            {PLAYBACK_RATES.map((value) => <option key={value} value={value}>{value}×</option>)}
          </select>
        </label>
        {track && (
          <button type="button" data-training-raw-control="true" aria-pressed={captionsOn}
            onClick={() => setCaptionsOn((on) => !on)}>
            <Subtitles size={16} aria-hidden="true" />
            <span>{captionsOn ? copy.captionsOn : copy.captionsOff}</span>
          </button>
        )}
        {safe.silent ? (
          <span className={styles.silent}>{copy.silent}</span>
        ) : (
          <button type="button" data-training-raw-control="true" aria-pressed={!muted} onClick={toggleSound}>
            {muted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
            <span>{muted ? copy.soundOff : copy.soundOn}</span>
          </button>
        )}
      </div>

      <p role="status" aria-live="polite" className={styles.status}>
        {statusText}
        {loadError && (
          <button type="button" data-training-raw-control="true" onClick={retryVideo}>{copy.retry}</button>
        )}
        {captionError && !loadError && <>
          {copy.captionsFailed}
          <button type="button" data-training-raw-control="true" onClick={() => setCaptionAttempt((n) => n + 1)}>
            {copy.retryCaptions}
          </button>
        </>}
      </p>

      {!loadError && !captionError && chapter?.element?.parentElement === videoRef.current && chapter?.cues?.length > 1 &&
        <details className={styles.steps}>
          <summary>{lang === 'es' ? 'Repasar Paso A Paso' : 'Review Step By Step'}</summary>
          {chapter.cues.map((cue, index) => (
            <button key={index} type="button" data-training-raw-control="true"
              aria-current={index === cueIndex ? 'step' : undefined}
              onClick={() => {
                const video = videoRef.current;
                if (!video || !Number.isFinite(video.duration)) return;
                video.currentTime = Math.min(cue.startTime, video.duration);
                userPlay();
              }}>
              <span>{Math.floor(cue.startTime / 60)}:{String(Math.floor(cue.startTime % 60)).padStart(2, '0')}</span>
              <AcademyCopy text={cue.text} />
            </button>
          ))}
        </details>}
      <details className={styles.transcript} open={loadError || undefined}
        onToggle={(event) => { if (event.target === event.currentTarget) setTranscriptOpen(event.currentTarget.open); }}>
        <summary>{copy.transcript}</summary>
        {transcript.key === transcriptKey && transcript.lines
          ? transcript.lines.map((line, index) => <p key={`${transcriptKey}-${index}`}><AcademyCopy text={line} /></p>)
          : <p role="status">{transcript.key === transcriptKey && transcript.failed ? copy.transcriptMissing : copy.transcriptLoading}</p>}
      </details>
    </div>
  );
}
