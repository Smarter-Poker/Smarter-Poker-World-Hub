import { supplementFilm, supplementPoster } from './supplementFilm.mjs';
import React, { useEffect, useRef, useState } from 'react';
import AcademyCopy from './AcademyCopy';
import Link from 'next/link';
import { Check, ChevronRight, Play, Video } from 'lucide-react';
import { ALL_LESSONS } from '../../../content/academy/curriculum';
import lessonVideoClips from '../../../content/academy/lessonVideos.json';
import { withClipLessonIds } from '../../../content/academy/lessonVideoLessons.mjs';
import { clipHasSpanishCaptions } from '../../../content/academy/englishOnlyClips.mjs';
import bonusVideos from '../../../content/academy/academyBonusVideos.json';
import {
  TOTAL_ACADEMY_VIDEOS,
  getClipAssetUrl,
  getWatchedVideoSlugs,
  loadSpanishCaptionEntry,
  markVideoWatched,
} from '../../../lib/academy/videoProgress';
import styles from './AcademyVideos.module.css';

const lessonVideos = withClipLessonIds(lessonVideoClips);

const CATEGORIES = [
  'Academy Intros & Graduation',
  'Live Cardroom & Dealer Guides',
  'Interactive Mini-Lab Quick-Starts',
];

const COLLECTIONS = [
  { id: 'all', title: 'All', videos: [...bonusVideos, ...lessonVideos] },
  { id: 'lessons', title: 'Lesson Examples', videos: lessonVideos },
  { id: 'guides', title: 'On-Demand Guides', videos: bonusVideos },
];

const lessonById = new Map(ALL_LESSONS.map(lesson => [lesson.id, lesson]));

function AcademyClipPlayer({ clip }) {
  const videoRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [captionLang, setCaptionLang] = useState('en');
  const [esEntry, setEsEntry] = useState(null);

  const mp4Url = getClipAssetUrl(clip.slug, 'mp4');
  const cinema = supplementFilm(mp4Url);
  const webpUrl = getClipAssetUrl(clip.slug, 'webp');
  const enVttUrl = getClipAssetUrl(clip.slug, 'vtt');

  useEffect(() => {
    setEsEntry(null);
  }, [clip.slug]);

  useEffect(() => {
    if (!clipHasSpanishCaptions(clip.slug)) setCaptionLang('en');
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

  // A re-made clip has English captions only (englishOnlyClips.mjs): never request an out-of-date Spanish track.
  const spanishReady = clipHasSpanishCaptions(clip.slug);
  const staticEsVttUrl = spanishReady ? getClipAssetUrl(clip.slug, 'es.vtt') : enVttUrl;
  const activeTrackSrc = captionLang === 'es' ? staticEsVttUrl : enVttUrl;
  const activeTrackLang = captionLang === 'es' ? 'es' : 'en';
  const activeTrackLabel = activeTrackLang === 'es' ? 'Español' : 'English';

  return (
    <div className={styles.player}>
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
            window.dispatchEvent(new CustomEvent('sp-academy-media-play', { detail: { source: 'video', slug: clip.slug } }));
          }
        }}
        onEnded={() => {
          markVideoWatched(clip.slug);
        }}
        onError={() => setFailed(true)}
        className={styles.screen}
        style={cinema ? { aspectRatio: '16 / 9' } : undefined}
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
        <div className={styles.controls}>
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
              className="sd-button"
              aria-pressed={captionLang === 'es'}
              onClick={() => setCaptionLang((prev) => (prev === 'en' ? 'es' : 'en'))}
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
  );
}

export default function AcademyVideoLibrarySection({ courseOrder } = {}) {
  const [collectionId, setCollectionId] = useState('all');
  const [category, setCategory] = useState('');
  const [openSlug, setOpenSlug] = useState('');
  const [watchedSlugs, setWatchedSlugs] = useState(() => new Set());

  useEffect(() => {
    const readWatched = () => setWatchedSlugs(getWatchedVideoSlugs());
    readWatched();
    window.addEventListener('sp-academy-video-watched', readWatched);
    window.addEventListener('storage', readWatched);
    return () => {
      window.removeEventListener('sp-academy-video-watched', readWatched);
      window.removeEventListener('storage', readWatched);
    };
  }, []);

  const collection = COLLECTIONS.find(item => item.id === collectionId);
  const videos = collectionId === 'guides' && category
    ? collection.videos.filter(clip => clip.category === category)
    : collection.videos;
  const watchedCount = COLLECTIONS[0].videos.filter(clip => watchedSlugs.has(clip.slug)).length;

  return (
    <section id="video-library" aria-label="Club Arena Video Library" className={`sd-panel ${styles.library}`}>
      <header className={styles.heading}>
        <div>
          <h2>Club Arena Video Library</h2>
          <p>{TOTAL_ACADEMY_VIDEOS} Narrated Guides</p>
        </div>
        <span aria-live="polite" className={styles.counter}>
          <Video size={16} aria-hidden="true" /> {watchedCount} / {TOTAL_ACADEMY_VIDEOS} Watched
        </span>
      </header>

      <div className={styles.filters} role="group" aria-label="Video Collections">
        {COLLECTIONS.map(item => {
          const isActive = item.id === collectionId;
          return (
            <button key={item.id} type="button" className="sd-button" aria-pressed={isActive}
              onClick={() => { setCollectionId(item.id); setOpenSlug(''); }}>
              {item.title} <span>({item.videos.length})</span>
            </button>
          );
        })}
      </div>

      {collectionId === 'guides' && (
        <label className={styles.category}>
          Guide Category
          <select value={category} onChange={event => { setCategory(event.target.value); setOpenSlug(''); }}>
            <option value="">All Categories</option>
            {CATEGORIES.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      )}

      <ul className={styles.list}>
        {videos.map(clip => {
          const isOpen = openSlug === clip.slug;
          const lesson = lessonById.get(clip.lessons?.[0]);
          return (
            <li key={clip.slug} className={styles.item}>
              <article aria-labelledby={`guide-${clip.slug}`} className={styles.card}>
                <button type="button" className={styles.guideButton} aria-expanded={isOpen}
                  aria-controls={isOpen ? `player-${clip.slug}` : undefined}
                  aria-label={`${isOpen ? 'Hide Video Player' : 'Watch Club Arena Guide'}: ${clip.title}`}
                  onClick={() => setOpenSlug(isOpen ? '' : clip.slug)}>
                  <img src={getClipAssetUrl(clip.slug, 'webp')} loading="lazy" decoding="async"
                    alt="" width="60" height="78" className={styles.thumbnail} />
                  <span className={styles.description}>
                    <span className={styles.meta}>{clip.category || 'Lesson Example'} · {clip.seconds}s</span>
                    <strong id={`guide-${clip.slug}`}>{clip.title}</strong>
                    {watchedSlugs.has(clip.slug) && (
                      <span className={styles.watched}><Check size={15} aria-hidden="true" /> Watched</span>
                    )}
                  </span>
                  <Play size={17} className={styles.play} aria-hidden="true" />
                </button>
                {isOpen && (
                  <div id={`player-${clip.slug}`} className={styles.openGuide}>
                    {clip.subtitle && <p className={styles.subtitle}>{clip.subtitle}</p>}
                    <AcademyClipPlayer clip={clip} />
                    {lesson && (courseOrder?.canReadLesson(lesson.id) ? (
                      <Link prefetch={false} className={styles.lessonLink}
                        href={`/hub/training/academy/${lesson.phaseId}/${lesson.courseId}?lesson=${lesson.id}`}>
                        Open Lesson · {lesson.title} <ChevronRight size={16} aria-hidden="true" />
                      </Link>
                    ) : <span className={styles.lessonLink} aria-disabled="true">Lesson Locked · {lesson.title}</span>)}
                  </div>
                )}
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
