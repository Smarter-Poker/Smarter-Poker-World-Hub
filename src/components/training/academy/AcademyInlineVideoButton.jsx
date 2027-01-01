import { supplementFilm, supplementPoster } from './supplementFilm.mjs';
import React, { useEffect, useRef, useState } from 'react';
import AcademyCopy from './AcademyCopy';
import bonusVideos from '../../../content/academy/academyBonusVideos.json';
import lessonVideoClips from '../../../content/academy/lessonVideos.json';
import { withClipLessonIds } from '../../../content/academy/lessonVideoLessons.mjs';
import { clipHasSpanishCaptions } from '../../../content/academy/englishOnlyClips.mjs';
import {
  getClipAssetUrl,
  getWatchedVideoSlugs,
  loadSpanishCaptionEntry,
  markVideoWatched,
} from '../../../lib/academy/videoProgress';
import styles from './AcademyLesson.module.css';

const lessonVideos = withClipLessonIds(lessonVideoClips);

const CLIPS_BY_SLUG = new Map([
  ...lessonVideos.map((clip) => [clip.slug, clip]),
  ...bonusVideos.map((clip) => [clip.slug, clip]),
]);

export default function AcademyInlineVideoButton({
  slug,
  label,
  style,
}) {
  const clip = CLIPS_BY_SLUG.get(slug) || null;
  const videoRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [captionLang, setCaptionLang] = useState('en');
  const [esEntry, setEsEntry] = useState(null);
  const [isWatched, setIsWatched] = useState(() => (clip ? getWatchedVideoSlugs().has(clip.slug) : false));

  useEffect(() => {
    setIsOpen(false);
    setFailed(false);
    setCaptionLang('en');
    setEsEntry(null);
    setIsWatched(clip ? getWatchedVideoSlugs().has(clip.slug) : false);
  }, [slug, clip]);

  useEffect(() => {
    if (!clip || !isOpen || captionLang !== 'es' || esEntry) return undefined;
    let cancelled = false;
    loadSpanishCaptionEntry(clip.slug).then((entry) => {
      if (!cancelled) setEsEntry(entry);
    });
    return () => { cancelled = true; };
  }, [captionLang, clip, esEntry, isOpen]);

  useEffect(() => {
    if (!clip || typeof window === 'undefined') return undefined;
    const handleWatched = () => {
      setIsWatched(getWatchedVideoSlugs().has(clip.slug));
    };
    window.addEventListener('sp-academy-video-watched', handleWatched);
    return () => window.removeEventListener('sp-academy-video-watched', handleWatched);
  }, [clip]);

  useEffect(() => {
    if (!clip || !isOpen || typeof window === 'undefined') return undefined;
    const handleMediaPlay = (event) => {
      const source = event?.detail?.source;
      const activeSlug = event?.detail?.slug;
      const isCompetingMedia = source === 'tts' || (source === 'video' && activeSlug !== clip.slug);
      if (isCompetingMedia && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
    };
    window.addEventListener('sp-academy-media-play', handleMediaPlay);
    return () => window.removeEventListener('sp-academy-media-play', handleMediaPlay);
  }, [clip, isOpen]);

  if (!clip) return null;

  const defaultLabel =
    typeof slug === 'string' && slug.startsWith('phase-')
      ? 'Watch Phase Intro'
      : 'Watch The Video';
  const buttonLabel = label || defaultLabel;

  const mp4Url = getClipAssetUrl(clip.slug, 'mp4');
  const cinema = supplementFilm(mp4Url);
  const webpUrl = getClipAssetUrl(clip.slug, 'webp');
  const enVttUrl = getClipAssetUrl(clip.slug, 'vtt');

  const activeTranscript =
    captionLang === 'es' && Array.isArray(esEntry?.transcriptEs) && esEntry.transcriptEs.length > 0
      ? esEntry.transcriptEs
      : clip.transcript;

  // A re-made clip has English captions only (englishOnlyClips.mjs): never request an out-of-date Spanish track.
  const spanishReady = clipHasSpanishCaptions(clip.slug);
  const staticEsVttUrl = spanishReady ? getClipAssetUrl(clip.slug, 'es.vtt') : enVttUrl;
  const activeTrackSrc = captionLang === 'es' ? staticEsVttUrl : enVttUrl;
  const activeTrackLang = captionLang === 'es' ? 'es' : 'en';
  const activeTrackLabel = captionLang === 'es' ? 'Español' : 'English';

  const applySpeed = (next) => {
    setSpeed(next);
    if (videoRef.current) {
      videoRef.current.playbackRate = next;
      videoRef.current.defaultPlaybackRate = next;
    }
  };

  return (
    <div
      style={{
        display: 'grid',
        gap: 10,
        ...(style && typeof style === 'object' ? style : {}),
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((prev) => !prev)}
          style={{
            minHeight: 44,
            padding: '8px 14px',
            borderRadius: 8,
            border: isOpen ? '1px solid #7DD3FC' : '1px solid rgba(56, 189, 248, 0.45)',
            background: isOpen ? 'rgba(244, 248, 255, 0.16)' : 'rgba(0, 212, 255, 0.12)',
            color: isOpen ? '#BAE6FD' : '#38BDF8',
            fontSize: 13,
            fontWeight: 800,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span>{isOpen ? 'Hide Video' : buttonLabel}</span>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#CBD5E1' }}>({clip.seconds}s)</span>
        </button>

        {isWatched && (
          <span
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              background: 'rgba(244, 248, 255, 0.18)',
              border: '1px solid rgba(125, 211, 252, 0.5)',
              color: '#BAE6FD',
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            Watched
          </span>
        )}
      </div>

      {isOpen && (
        <div
          style={{
            padding: 12,
            borderRadius: 8,
            background: 'rgba(8, 18, 32, 0.92)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            display: 'grid',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>
            {captionLang === 'es' && esEntry?.titleEs ? esEntry.titleEs : clip.title}
          </div>

          <video
            ref={videoRef}
            controls
            playsInline
            preload="none"
            poster={supplementPoster(cinema) || webpUrl}
            aria-label={captionLang === 'es' && esEntry?.titleEs ? esEntry.titleEs : clip.title}
            onLoadedMetadata={() => {
              if (videoRef.current) {
                videoRef.current.playbackRate = speed;
                videoRef.current.defaultPlaybackRate = speed;
              }
            }}
            onPlay={() => {
              if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
                window.dispatchEvent(
                  new CustomEvent('sp-academy-media-play', { detail: { source: 'video', slug: clip.slug } })
                );
              }
            }}
            onEnded={() => {
              markVideoWatched(clip.slug);
              setIsWatched(true);
            }}
            onError={() => setFailed(true)}
            style={{
              width: '100%',
              maxWidth: cinema ? 850 : 420,
              height: 'auto',
              maxHeight: '56svh',
              aspectRatio: cinema ? '16 / 9' : '660 / 864',
              borderRadius: 8,
              background: '#08111c',
            }}
          >
            {cinema && <source src={cinema} type="video/mp4" />}
            <source src={mp4Url} type="video/mp4" onError={() => setFailed(true)} />
            <track
              key={activeTrackLang}
              onLoad={event => { event.currentTarget.track.mode = 'showing'; }}
          kind="captions"
              src={activeTrackSrc}
              srcLang={activeTrackLang}
              label={activeTrackLabel}
              default
            />
          </video>

          {failed ? (
            <p role="status" style={{ margin: 0, fontSize: 13, color: '#94A3B8' }}>
              The Clip Could Not Load. Read Its Transcript Below.
            </p>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: '#CBD5E1' }}>
                Playback Speed
                <select
                  value={speed}
                  onChange={(e) => applySpeed(Number(e.target.value))}
                  style={{
                    minHeight: 44,
                    fontSize: 16,
                    fontFamily: 'inherit',
                    color: '#F8FAFC',
                    background: '#102438',
                    borderRadius: 6,
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    padding: '0 8px',
                  }}
                >
                  {[0.75, 1, 1.25, 1.5].map((rate) => (
                    <option key={rate} value={rate}>
                      {rate}×
                    </option>
                  ))}
                </select>
              </label>

              {spanishReady && (
                <button
                  type="button"
                  aria-pressed={captionLang === 'es'}
                  onClick={() => setCaptionLang((prev) => (prev === 'en' ? 'es' : 'en'))}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: captionLang === 'es' ? '1px solid #38BDF8' : '1px solid rgba(148, 163, 184, 0.35)',
                    background: captionLang === 'es' ? 'rgba(56, 189, 248, 0.18)' : '#102438',
                    color: captionLang === 'es' ? '#7DD3FC' : '#E2E8F0',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {captionLang === 'es' ? 'Español Active (Switch To English)' : 'English / Español'}
                </button>
              )}
            </div>
          )}

          <details className={styles.disclosure} open={failed || undefined}>
            <summary>
              {captionLang === 'es' ? 'Read The Transcript (Español)' : 'Read The Transcript'}
            </summary>
            {activeTranscript.map((line, idx) => (
              <p key={`${clip.slug}-${captionLang}-${idx}`} style={{ fontSize: 13, lineHeight: 1.5 }}>
                <AcademyCopy text={line} />
              </p>
            ))}
          </details>
        </div>
      )}
    </div>
  );
}
