import React, { useEffect, useMemo, useRef, useState } from 'react';
import bonusVideos from '../../../content/academy/academyBonusVideos.json';
import {
  TOTAL_ACADEMY_VIDEOS,
  buildSpanishVttBlobUrl,
  getClipAssetUrl,
  getWatchedVideoSlugs,
  loadSpanishCaptionEntry,
  markVideoWatched,
} from '../../../lib/academy/videoProgress';
import styles from './AcademyLesson.module.css';

const CATEGORIES = [
  'All Videos',
  'Academy Intros & Graduation',
  'Live Cardroom & Dealer Guides',
  'Interactive Mini-Lab Quick-Starts',
];

function BonusClipPlayer({ clip, isWatched }) {
  const videoRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [captionLang, setCaptionLang] = useState('en');
  const [esEntry, setEsEntry] = useState(null);
  const [esVttUrl, setEsVttUrl] = useState(null);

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
      if (isCompetingMedia && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
    };
    window.addEventListener('sp-academy-media-play', handleMediaPlay);
    return () => window.removeEventListener('sp-academy-media-play', handleMediaPlay);
  }, [clip.slug]);

  const applySpeed = (next) => {
    setSpeed(next);
    if (videoRef.current) {
      videoRef.current.playbackRate = next;
      videoRef.current.defaultPlaybackRate = next;
    }
  };

  const activeTranscript =
    captionLang === 'es' && Array.isArray(esEntry?.transcriptEs) && esEntry.transcriptEs.length > 0
      ? esEntry.transcriptEs
      : clip.transcript;

  const activeTrackSrc = captionLang === 'es' && esVttUrl ? esVttUrl : enVttUrl;
  const activeTrackLang = captionLang === 'es' ? 'es' : 'en';
  const activeTrackLabel = captionLang === 'es' ? 'Español' : 'English';

  return (
    <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
      <video
        ref={videoRef}
        controls
        playsInline
        preload="none"
        poster={webpUrl}
        aria-label={captionLang === 'es' && esEntry?.titleEs ? esEntry.titleEs : clip.title}
        onLoadedMetadata={() => {
          if (videoRef.current) {
            videoRef.current.playbackRate = speed;
            videoRef.current.defaultPlaybackRate = speed;
          }
        }}
        onPlay={() => {
          if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
            window.dispatchEvent(new CustomEvent('sp-academy-media-play', { detail: { source: 'video', slug: clip.slug } }));
          }
        }}
        onEnded={() => {
          markVideoWatched(clip.slug);
        }}
        onError={() => setFailed(true)}
        style={{
          width: '100%',
          height: 'auto',
          maxHeight: '56svh',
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
        <p role="status" style={{ margin: 0, fontSize: 13, color: '#94A3B8' }}>
          The Clip Could Not Load. Read Its Transcript Below.
        </p>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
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

          {esEntry && (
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

      {isWatched && (
        <div style={{ fontSize: 12, fontWeight: 700, color: '#86EFAC' }}>
          Watched
        </div>
      )}

      <details className={styles.disclosure} open={failed || undefined}>
        <summary>
          {captionLang === 'es' ? 'Read The Transcript (Español)' : 'Read The Transcript'}
        </summary>
        {activeTranscript.map((line, idx) => (
          <p key={`${clip.slug}-${captionLang}-${idx}`} style={{ fontSize: 13, lineHeight: 1.5 }} data-preserve-case="true">
            {line}
          </p>
        ))}
      </details>
    </div>
  );
}

export default function AcademyVideoLibrarySection() {
  const [activeCategory, setActiveCategory] = useState('All Videos');
  const [openSlug, setOpenSlug] = useState('');
  const [watchedSlugs, setWatchedSlugs] = useState(() => new Set());

  useEffect(() => {
    setWatchedSlugs(getWatchedVideoSlugs());
    if (typeof window === 'undefined') return undefined;
    const handleWatched = () => {
      setWatchedSlugs(getWatchedVideoSlugs());
    };
    window.addEventListener('sp-academy-video-watched', handleWatched);
    return () => window.removeEventListener('sp-academy-video-watched', handleWatched);
  }, []);

  const filtered = useMemo(() => {
    if (activeCategory === 'All Videos') return bonusVideos;
    return bonusVideos.filter((v) => v.category === activeCategory);
  }, [activeCategory]);

  const watchedCount = Math.min(TOTAL_ACADEMY_VIDEOS, watchedSlugs.size);

  return (
    <section
      id="video-library"
      aria-label="Club Arena Video Library"
      style={{
        padding: 16,
        borderRadius: 8,
        background: 'rgba(8, 18, 32, 0.86)',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#F8FAFC' }}>
            Club Arena Video Library (52 Narrated Guides)
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#94A3B8' }}>
            Every Lesson Includes Its Own Worked-Example Video Inside The Lesson Canvas, Plus 25 On-Demand Phase Intros, Live Cardroom Guides, And Mini-Lab Demos Below.
          </p>
        </div>
        <span
          aria-live="polite"
          style={{
            padding: '6px 12px',
            borderRadius: 8,
            background: watchedCount > 0 ? 'rgba(16, 185, 129, 0.18)' : 'rgba(15, 23, 42, 0.78)',
            border: watchedCount > 0 ? '1px solid rgba(74, 222, 128, 0.5)' : '1px solid rgba(148, 163, 184, 0.3)',
            color: watchedCount > 0 ? '#86EFAC' : '#CBD5E1',
            fontSize: 12,
            fontWeight: 800,
            whiteSpace: 'nowrap',
          }}
        >
          {watchedCount} / {TOTAL_ACADEMY_VIDEOS} Videos Watched
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {CATEGORIES.map((cat) => {
          const isActive = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              aria-pressed={isActive}
              onClick={() => setActiveCategory(cat)}
              style={{
                padding: '8px 12px',
                minHeight: 44,
                borderRadius: 6,
                border: isActive ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.28)',
                background: isActive ? 'rgba(0, 212, 255, 0.16)' : 'rgba(15, 23, 42, 0.72)',
                color: isActive ? '#00D4FF' : '#CBD5E1',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {cat}
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
          gap: 12,
        }}
      >
        {filtered.map((clip) => {
          const isOpen = openSlug === clip.slug;
          const isWatched = watchedSlugs.has(clip.slug);
          return (
            <div
              key={clip.slug}
              style={{
                padding: 12,
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.78)',
                border: isOpen ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.2)',
                display: 'grid',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>{clip.category}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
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
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>{clip.seconds}s</span>
                </div>
              </div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#F8FAFC', lineHeight: 1.35 }}>
                {clip.title}
              </div>
              <div style={{ fontSize: 12, color: '#94A3B8' }}>{clip.subtitle}</div>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenSlug(isOpen ? '' : clip.slug)}
                style={{
                  marginTop: 4,
                  padding: '8px 12px',
                  minHeight: 44,
                  borderRadius: 6,
                  border: isOpen ? '1px solid #4ADE80' : '1px solid rgba(56, 189, 248, 0.45)',
                  background: isOpen ? 'rgba(16, 185, 129, 0.16)' : 'rgba(0, 212, 255, 0.12)',
                  color: isOpen ? '#86EFAC' : '#38BDF8',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                {isOpen ? 'Hide Video Player' : 'Watch Club Arena Guide'}
              </button>
              {isOpen && <BonusClipPlayer clip={clip} isWatched={isWatched} />}
            </div>
          );
        })}
      </div>
    </section>
  );
}
