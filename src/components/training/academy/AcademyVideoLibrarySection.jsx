import React, { useEffect, useMemo, useRef, useState } from 'react';
import bonusVideos from '../../../content/academy/academyBonusVideos.json';
import styles from './AcademyLesson.module.css';

const CATEGORIES = [
  'All Videos',
  'Academy Intros & Graduation',
  'Live Cardroom & Dealer Guides',
  'Interactive Mini-Lab Quick-Starts',
];

function BonusClipPlayer({ clip }) {
  const videoRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const base = `/academy/clips/${clip.slug}`;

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

  return (
    <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
      <video
        ref={videoRef}
        controls
        playsInline
        preload="none"
        poster={`${base}.webp`}
        aria-label={clip.title}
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
        <source src={`${base}.mp4`} type="video/mp4" onError={() => setFailed(true)} />
        <track kind="captions" src={`${base}.vtt`} srcLang="en" label="English" default />
      </video>

      {failed ? (
        <p role="status" style={{ margin: 0, fontSize: 13, color: '#94A3B8' }}>
          The Clip Could Not Load. Read Its Transcript Below.
        </p>
      ) : (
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
      )}

      <details className={styles.disclosure} open={failed || undefined}>
        <summary>Read The Transcript</summary>
        {clip.transcript.map((line, idx) => (
          <p key={`${clip.slug}-${idx}`} style={{ fontSize: 13, lineHeight: 1.5 }} data-preserve-case="true">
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

  const filtered = useMemo(() => {
    if (activeCategory === 'All Videos') return bonusVideos;
    return bonusVideos.filter((v) => v.category === activeCategory);
  }, [activeCategory]);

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
                <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>{clip.seconds}s</span>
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
              {isOpen && <BonusClipPlayer clip={clip} />}
            </div>
          );
        })}
      </div>
    </section>
  );
}
