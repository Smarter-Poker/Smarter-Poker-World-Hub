import { useEffect, useRef, useState } from 'react';
import AcademyCopy from './AcademyCopy';
import clips from '../../../content/academy/lessonVideos.json';
import {
  buildSpanishVttBlobUrl,
  getClipAssetUrl,
  getWatchedVideoSlugs,
  loadSpanishCaptionEntry,
  markVideoWatched,
} from '../../../lib/academy/videoProgress';
import styles from './AcademyLesson.module.css';

const clipsByLesson = new Map(clips.flatMap(clip => clip.lessons.map(id => [id, clip])));

function LessonVideo({ clip }) {
  const video = useRef(null);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [captionLang, setCaptionLang] = useState('en');
  const [esEntry, setEsEntry] = useState(null);
  const [esVttUrl, setEsVttUrl] = useState(null);
  const [isWatched, setIsWatched] = useState(() => getWatchedVideoSlugs().has(clip.slug));

  const mp4Url = getClipAssetUrl(clip.slug, 'mp4');
  const webpUrl = getClipAssetUrl(clip.slug, 'webp');
  const enVttUrl = getClipAssetUrl(clip.slug, 'vtt');

  useEffect(() => {
    setEsEntry(null);
  }, [clip.slug]);

  useEffect(() => {
    if (captionLang !== 'es' || esEntry) return undefined;
    let cancelled = false;
    loadSpanishCaptionEntry(clip.slug).then((entry) => {
      if (!cancelled) setEsEntry(entry);
    });
    return () => { cancelled = true; };
  }, [captionLang, clip.slug, esEntry]);

  useEffect(() => {
    setIsWatched(getWatchedVideoSlugs().has(clip.slug));
    if (typeof window === 'undefined') return undefined;
    const handleWatched = () => {
      setIsWatched(getWatchedVideoSlugs().has(clip.slug));
    };
    window.addEventListener('sp-academy-video-watched', handleWatched);
    return () => window.removeEventListener('sp-academy-video-watched', handleWatched);
  }, [clip.slug]);

  useEffect(() => {
    if (captionLang !== 'es' || !esEntry?.transcriptEs) {
      setEsVttUrl(null);
      return undefined;
    }
    const blobUrl = buildSpanishVttBlobUrl(esEntry.transcriptEs, clip.seconds);
    setEsVttUrl(blobUrl);
    return () => {
      if (blobUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [captionLang, clip.seconds, esEntry]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleMediaPlay = (event) => {
      const source = event?.detail?.source;
      const slug = event?.detail?.slug;
      const isCompetingMedia = source === 'tts' || (source === 'video' && slug !== clip.slug);
      if (isCompetingMedia && video.current && !video.current.paused) {
        video.current.pause();
      }
    };
    window.addEventListener('sp-academy-media-play', handleMediaPlay);
    return () => window.removeEventListener('sp-academy-media-play', handleMediaPlay);
  }, [clip.slug]);

  const applyPlaybackSpeed = (next) => {
    setSpeed(next);
    if (video.current) {
      video.current.playbackRate = next;
      video.current.defaultPlaybackRate = next;
    }
  };

  const activeTranscript =
    captionLang === 'es' && Array.isArray(esEntry?.transcriptEs) && esEntry.transcriptEs.length > 0
      ? esEntry.transcriptEs
      : clip.transcript;

  const staticEsVttUrl = getClipAssetUrl(clip.slug, 'es.vtt');
  const activeTrackSrc = captionLang === 'es' ? (esVttUrl || staticEsVttUrl) : enVttUrl;
  const activeTrackLang = captionLang === 'es' ? 'es' : 'en';
  const activeTrackLabel = captionLang === 'es' ? 'Español' : 'English';

  return (
    <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <p style={{ margin: 0, fontSize: 14 }}>
          <strong>{captionLang === 'es' && esEntry?.titleEs ? esEntry.titleEs : clip.title}</strong> · {clip.seconds}s
        </p>
        {isWatched && (
          <span
            style={{
              padding: '2px 8px',
              borderRadius: 6,
              background: 'rgba(16, 185, 129, 0.18)',
              border: '1px solid rgba(74, 222, 128, 0.5)',
              color: '#86EFAC',
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            Watched
          </span>
        )}
      </div>
      <video
        ref={video}
        controls
        playsInline
        preload="none"
        poster={webpUrl}
        aria-label={captionLang === 'es' && esEntry?.titleEs ? esEntry.titleEs : clip.title}
        onLoadedMetadata={() => {
          if (video.current) {
            video.current.playbackRate = speed;
            video.current.defaultPlaybackRate = speed;
          }
        }}
        onPlay={() => {
          if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
            window.dispatchEvent(
              new CustomEvent('sp-academy-media-play', { detail: { source: 'video', slug: clip.slug } }),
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
          height: 'auto',
          maxHeight: '65svh',
          aspectRatio: '660 / 864',
          borderRadius: 8,
          background: '#08111c',
        }}
      >
        <source src={mp4Url} type="video/mp4" onError={() => setFailed(true)} />
        <track
          key={activeTrackLang}
          kind="captions"
          src={activeTrackSrc}
          srcLang={activeTrackLang}
          label={activeTrackLabel}
          default
        />
      </video>
      {failed ? (
        <p role="status" style={{ margin: 0, fontSize: 13 }}>
          The Clip Could Not Load. Read Its Transcript Below.
        </p>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
            Playback Speed
            <select
              value={speed}
              onChange={(event) => applyPlaybackSpeed(Number(event.target.value))}
              style={{
                minHeight: 44,
                fontSize: 16,
                fontFamily: 'inherit',
                color: 'inherit',
                background: '#102438',
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.35)',
                padding: '0 8px',
              }}
            >
              {[0.75, 1, 1.25, 1.5].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
            </select>
          </label>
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
        </div>
      )}
      <details className={styles.disclosure} open={failed || undefined}>
        <summary>
          {captionLang === 'es' ? 'Read The Transcript (Español)' : 'Read The Transcript'}
        </summary>
        {activeTranscript.map((line, idx) => (
          <p key={`${clip.slug}-${captionLang}-${idx}`}><AcademyCopy text={line} /></p>
        ))}
      </details>
    </div>
  );
}

export default function AcademyWorkedExample({ lessonId, children }) {
  const clip = clipsByLesson.get(lessonId);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [lessonId]);

  return (
    <details key={lessonId} className={styles.disclosure} onToggle={event => {
      if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
    }}>
      {children}
      {clip && open && <LessonVideo key={clip.slug} clip={clip} />}
    </details>
  );
}
