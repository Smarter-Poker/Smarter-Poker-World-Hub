import AcademyCopy from './AcademyCopy';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  ArrowRight,
  Play,
} from 'lucide-react';
import AcademyLessonCard from './AcademyLessonCard';
import { cardAccessibleName } from './cardAccessibleName.mjs';
import reader from './LessonReader.module.css';
import askStyles from './AskAboutThisPage.module.css';
import { orderedPracticeOptions } from './practiceOrder.mjs';
import { buildLessonReaderPages, readerPageNarration } from './lessonReaderPages.mjs';
import { lessonTeachingActivities } from './teachingPageActivities.mjs';
import { authoredActivityUrl, authoredKeyFor } from '../../../content/academy/activities/authoredKey.mjs';
import { AUTHORED_ACTIVITY_INDEX } from '../../../content/academy/activities/authoredActivityCards.mjs';
import AcademyPageActivity from './AcademyPageActivity';
import { academyUi } from '../../../content/academy/es/readerUi.mjs';
import useReaderTextFit from './useReaderTextFit';
import useLessonReaderProgress from './useLessonReaderProgress';
import {
  getLessonFontScale,
  getSuitPalette,
  resolveAcademyDeckStyle,
  useAcademyPrefs,
} from '../../../lib/academy/academyPrefs';
import { hydrateAcademyStudyNotes, persistAcademyStudyNotes } from '../../../lib/academy/studyNotesSync';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';
import { trainingSounds } from '../../../utils/trainingSounds';
import { useHaptics } from '../../../hooks/useHaptics';
import { academyMediaCoordinator } from '../../../lib/academy/academyMediaCoordinator.mjs';
// lessonVoice.mjs carries the activity index, so the page loads it lazily, in
// the chunk the voice bar already loads when a lesson opens. The tap then
// finds it in voiceModule and starts the audio inside the learner's gesture.
let voiceModule = null;
let voiceModuleLoading = null;
function loadVoiceModule() {
  if (voiceModule) return Promise.resolve(voiceModule);
  voiceModuleLoading ||= import('../../../lib/academy/lessonVoice.mjs')
    .then((module) => { voiceModule = module; return module; })
    .catch(() => { voiceModuleLoading = null; return null; });
  return voiceModuleLoading;
}

// One audio element for the whole-lesson voice-over, kept across lessons, so a
// browser that unlocked it with the learner's tap lets the Course Audio
// Playlist go on to the next lesson by itself.
let lessonAudio = null;
function lessonAudioElement(create) {
  if (lessonAudio || !create) return lessonAudio;
  if (typeof window === 'undefined' || typeof window.Audio !== 'function') return null;
  try {
    lessonAudio = new window.Audio();
    lessonAudio.preload = 'auto';
    lessonAudio.setAttribute?.('playsinline', '');
  } catch {
    lessonAudio = null;
  }
  return lessonAudio;
}
import { foundationClipMedia } from '../../../lib/academy/lessonVideoPlayer.mjs';
import { recordAcademyFunnelEvent } from '../../../lib/academy/academyTelemetry';
import { createReaderTelemetry } from '../../../lib/academy/readerTelemetry.mjs';


// Chip.tsx draws with framer-motion, and only the few lessons that show chip
// values render it. Server rendering stays on, so those lessons keep their
// chips in the lesson HTML; every other lesson no longer downloads the
// animation library to read text.
const Chip = dynamic(() => import('../Chip'));

// The dotted number ("3.4.3": phase 3, course 4, lesson 3) that lesson text
// uses when it points to another lesson. Course 2 lessons have none.
function lessonCode(id) {
  const match = /^lesson-(\d+)-(\d+)-(\d+)$/.exec(String(id || ''));
  return match ? `${match[1]}.${match[2]}.${match[3]}` : '';
}

// The lesson video player loads only when a learner opens a page's video.
const AcademyLessonVideoPlayer = dynamic(() => import('./AcademyLessonVideoPlayer'), { ssr: false });
// The page voice bar loads after the page; its slot keeps the same height.
const LessonVoiceBar = dynamic(() => import('./LessonVoiceBar'), {
  ssr: false,
  loading: () => <div data-academy-voice-slot="" style={{ minHeight: 70 }} />,
});
// The Course Menu's reader tools (Reading & Audio Settings, Practice Tools,
// the glossary, the review tips and My Notes) render only into the menu,
// which is closed when the page opens and never server-rendered, so they
// load after the page (course page first-load JS budget, 2026-12-11).
const LessonReaderTools = dynamic(() => import('./LessonReaderTools'), { ssr: false });

import { firstTableDrillForLesson, practiceToolsForLesson } from './lessonPracticeTools.mjs';
// Loads after the page (lesson first-load JS budget). Meanwhile it holds the
// same row with an invisible copy of the button, drawn from the same CSS
// classes, so the reserved slot is exactly as tall as the button row at every
// width and every Text Size (a fixed 48px box missed the row's margins), and
// nothing shifts when it arrives; the tutor inside loads only when opened.
export function AskAboutThisPageSlot() {
  return (
    <div className={askStyles.row} aria-hidden="true" data-ask-slot="">
      <span className={askStyles.ask} style={{ display: 'inline-block', visibility: 'hidden' }}>Ask About This Page</span>
    </div>
  );
}
const AskAboutThisPage = dynamic(() => import('./AskAboutThisPage'), {
  ssr: false,
  loading: AskAboutThisPageSlot,
});

const INLINE_CARD_BASE = '#071520';
const INLINE_CARD_REGEX = /(?<![A-Za-z0-9])(10|[AKQJT2-9])([♠♥♦♣])/g;
// Which narration piece the page heading shows (readAlong.mjs): the voice
// reads the page title, or a question's prompt, and the heading is marked
// only when it shows exactly that text.
function headingNarration(page) {
  const shown = page?.topicHeading || page?.title;
  if (page?.question && (page.kind === 'practice' || page.kind === 'check')) {
    return shown && shown === (page.question.prompt || page.title) ? 'prompt' : undefined;
  }
  return shown && shown === page?.title ? 'title' : undefined;
}


function renderTextWithCardPills(text, fourColorDeck, keyPrefix = 'txt', colorBlindDeck = false) {
  if (typeof text !== 'string' || !text) return text;
  if (!/[♠♥♦♣]/.test(text)) return <AcademyCopy text={text} />;

  const nodes = [];
  let lastIndex = 0;
  let partIdx = 0;
  INLINE_CARD_REGEX.lastIndex = 0;
  let match = INLINE_CARD_REGEX.exec(text);

  while (match) {
    if (match.index > lastIndex) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}-t-${partIdx}`}>
          <AcademyCopy text={text.slice(lastIndex, match.index)} />
        </React.Fragment>
      );
      partIdx += 1;
    }
    const rank = match[1];
    const suit = match[2];
    const isColorBlind = Boolean(colorBlindDeck);
    const palette = getSuitPalette(suit, fourColorDeck, false, isColorBlind);
    nodes.push(
      <span
        key={`${keyPrefix}-c-${partIdx}`}
        role="img"
        aria-label={cardAccessibleName(rank, suit)}
        data-natural-label=""
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 2,
          padding: '0 5px',
          margin: '0 1px',
          borderRadius: 4,
          // The suit tint sits on a fixed dark base so the pill keeps AA
          // contrast on every reader surface, answer buttons included.
          background: `linear-gradient(${palette.bg}, ${palette.bg}), ${INLINE_CARD_BASE}`,
          border: `1px solid ${palette.border}`,
          color: palette.fg,
          fontWeight: 800,
          fontSize: '0.92em',
          lineHeight: 1.25,
          fontVariantNumeric: 'tabular-nums',
          verticalAlign: 'baseline',
          whiteSpace: 'nowrap',
        }}
      >
        <span aria-hidden="true">{rank}</span>
        <span aria-hidden="true">{palette.symbol}</span>
        {isColorBlind && palette.badge && (
          <span aria-hidden="true" style={{ fontSize: '0.82em', opacity: 0.92 }}>
            [{palette.badge}]
          </span>
        )}
      </span>
    );
    partIdx += 1;
    lastIndex = match.index + match[0].length;
    match = INLINE_CARD_REGEX.exec(text);
  }

  if (nodes.length === 0) return <AcademyCopy text={text} />;
  if (lastIndex < text.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}-t-end`}>
        <AcademyCopy text={text.slice(lastIndex)} />
      </React.Fragment>
    );
  }
  return nodes;
}

const BOOKMARKS_KEY = 'sp_academy_bookmarks_v1';
const LESSON_NOTES_KEY = 'sp_academy_lesson_notes_v1';
const READING_COMFORT_KEY = 'sp_academy_reading_comfort_v1';
// One speed for the recorded voice and the speech fallback. The page voice
// bar loads the saved speed and saves every change (LessonVoiceBar.jsx).

function readBookmarksSafe() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeBookmarksSafe(items) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event('sp-academy-bookmarks-updated'));
  } catch {}
}

function readLessonNotesSafe() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LESSON_NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLessonNotesSafe(items) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LESSON_NOTES_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event('sp-academy-bookmarks-updated'));
  } catch {}
}

function ReaderCards({ codes, labels, highlight, deckPrefs }) {
  if (!codes?.length) return null;
  return <div className={reader.cards}>{codes.map((code, index) => {
    const normalized = code.replace(/^10/, 'T');
    return <div className={reader.card} key={code + index}>
      <AcademyLessonCard rank={normalized[0]} suit={normalized[1]} {...deckPrefs}
        highlighted={highlight?.includes(index)} dimmed={highlight?.length > 0 && !highlight.includes(index)} />
      {labels?.[index] && <span>{labels[index]}</span>}
    </div>;
  })}</div>;
}

// A reader page's video: the narrated card clips (page.videoId) and the
// Course 2 demonstrations (page.video). The player starts muted when opened,
// and is unmounted, which stops it, when the page turns.
function readerPageMedia(page) {
  if (page.video) return page.video;
  return page.videoId ? foundationClipMedia(page.videoId, page.title) : null;
}

function ReaderVideo({ media, lang, ui }) {
  const [open, setOpen] = useState(false);
  return <div className={reader.foundationVideo} data-reader-video={media.kind}>
    <button type="button" data-training-raw-control="true" aria-expanded={open}
      onClick={() => setOpen(!open)}>
      <Play size={19} aria-hidden="true" />{open ? ui.closeVideo : ui.watchDemo}
    </button>
    {open && <AcademyLessonVideoPlayer media={media} lang={lang} />}
  </div>;
}

function ReaderIllustration({ page, deckPrefs, ui }) {
  const firstCard = page.examples?.[0];
  if (firstCard?.annotations) return (
    <figure className={reader.anatomy} data-foundation={page.id} aria-label={firstCard.label}>
      <AcademyLessonCard rank={firstCard.cards[0][0]} suit={firstCard.cards[0][1]} size="medium" {...deckPrefs} />
      <dl>
        <div><dt>{ui.rank}</dt><dd>{firstCard.annotations.rank}</dd></div>
        <div><dt>{ui.suit}</dt><dd>{firstCard.annotations.suit}</dd></div>
      </dl>
    </figure>
  );
  if (page.examples) return (
    <figure className={reader.board} data-foundation={page.id} aria-label="Illustrated card example">
      {page.examples.map(example => <div className={reader.cardGroup} key={example.label}>
        <strong>{example.label}</strong>
        <ReaderCards codes={example.cards} highlight={example.highlight} deckPrefs={deckPrefs} />
        {example.note && <p className={reader.exampleNote}>{example.note}</p>}
      </div>)}
    </figure>
  );
  if (page.cards) {
    const groups = Array.isArray(page.cards)
      ? [{ codes: page.cards, labels: page.cardLabels }]
      : [{ text: ui.yourCards, codes: page.cards.hero }, { text: ui.sharedCards, codes: page.cards.board },
          { text: ui.opponentCards, codes: page.cards.villain }].filter(group => group.codes?.length);
    return <figure className={reader.board} aria-label="Cards in this example">
      {groups.map((group, index) => <div className={reader.cardGroup} key={index}>
        {group.text && <strong>{group.text}</strong>}
        <ReaderCards codes={group.codes} labels={group.labels} />
      </div>)}
      {page.cards.caption && <figcaption>{page.cards.caption}</figcaption>}
    </figure>;
  }
  if (page.chips?.length) return <figure className={reader.chips} aria-label="Chip values in this example">
    {page.chips.map((chip, index) => <div key={index}>
      <Chip denomination={chip.denomination} size="medium" animate={false} />
      <span>{chip.label}{chip.count != null && <strong> × {chip.count}</strong>}</span>
    </div>)}
  </figure>;
  if (page.tableHighlight) {
    const { seats, highlightSeats, label, caption } = buildTableHighlightProps(page.tableHighlight);
    return <figure className={reader.table} aria-label={label || 'Table positions'}>
      <div className={reader.seats}>
        {seats.map((seat, index) => {
          const angle = index * Math.PI * 2 / seats.length + Math.PI / 2;
          return <span key={seat} className={reader.seat} data-active={highlightSeats.includes(seat)}
            style={{ left: (50 + 41 * Math.cos(angle)) + '%', top: (50 + 40 * Math.sin(angle)) + '%' }}>{seat}</span>;
        })}
      </div>
      {(caption || label) && <figcaption>{caption || label}</figcaption>}
    </figure>;
  }
  if (page.mathBox) return <figure className={reader.calculation}>
    <strong>{page.mathBox.formula}</strong>
    {page.mathBox.inputs && <span>{page.mathBox.inputs}</span>}
    <figcaption>{page.mathBox.result}</figcaption>
    {page.mathBox.ruleOf4And2 && <span>{page.mathBox.ruleOf4And2}</span>}
  </figure>;
  if (page.situation) return <dl className={reader.situation}>
    {page.situation.map(([label, action]) => <div key={label}><dt>{label}</dt><dd>{action}</dd></div>)}
  </dl>;
  return null;
}

function buildTableHighlightProps(tableHighlight) {
  const rawSeats = Array.isArray(tableHighlight?.seats) ? tableHighlight.seats : [];
  const rawActive = Array.isArray(tableHighlight?.active) ? tableHighlight.active : [];
  const isPostflop =
    (rawSeats[0] === 'SB' && rawSeats[1] === 'BB') ||
    /postflop/i.test(tableHighlight?.note || '') ||
    /postflop/i.test(tableHighlight?.label || '');
  const hasSubsetOnly = rawActive.length === 0 && rawSeats.length > 0 && rawSeats.length < 6;
  const isNineMax = rawSeats.some((s) => ['UTG+1', 'UTG+2', 'LJ'].includes(s));

  let seats = rawSeats;
  if (hasSubsetOnly) {
    if (isNineMax) {
      seats = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    } else if (rawSeats.includes('MP')) {
      seats = ['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    } else {
      seats = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    }
  }

  const highlightSeats = rawActive.length > 0 ? rawActive : rawSeats;

  return {
    seats,
    highlightSeats,
    buttonSeat: 'BTN',
    activeSeat: highlightSeats[0] || null,
    caption: tableHighlight?.note || '',
    label: tableHighlight?.label || '',
    showPostflopArrows: isPostflop,
  };
}

export default function LessonCanvas({
  lesson,
  lang,
  course = null,
  lessonNumber,
  totalLessons,
  readerToolsHost = null,
  readerPage,
  onReaderPageChange,
  readerUserId = null,
  readerAccountPending = false,
  readerMaxPage = 1,
  readerCompleted = false,
  offlineStudy = false,
  onReaderPageEarned,
  onReaderPageVisible,
  onGuestReaderProofInvalid,
  playlistMode = false,
  onTogglePlaylistMode,
  onLessonView,
  firstTableAction = null,
  courseAction = null,
  onRequestNextLesson,
  onRequestPrevLesson,
  hasNextLesson = false,
  hasPrevLesson = false,
  progressEndpoint,
}) {
  const completionAction = firstTableAction || courseAction;
  const haptic = useHaptics();
  const [prefs, updatePrefs] = useAcademyPrefs();
  const [lingoLookup, setLingoLookup] = useState(null);
  const pages = useMemo(() => buildLessonReaderPages(lesson), [lesson]);
  // One interactive activity per teaching page, in the lesson's text language.
  // The hand-authored activities for this lesson load from their group's
  // file (saved with an offline chapter); until it answers, the page shows no
  // activity, and if it cannot load, the page's generated activity is used.
  const authoredKey = authoredKeyFor(lesson?.id);
  const authoredUrl = authoredKey ? authoredActivityUrl(AUTHORED_ACTIVITY_INDEX[authoredKey]?.group) : null;
  const [authored, setAuthored] = useState({ url: null, entries: null, done: false });
  useEffect(() => {
    if (!authoredUrl) return undefined;
    let live = true;
    fetch(authoredUrl, { credentials: 'same-origin' })
      .then(response => (response.ok ? response.json() : null))
      .catch(() => null)
      .then(data => {
        if (!live) return;
        const pages = data && data.lessons && typeof data.lessons === 'object' ? data.lessons[authoredKey] : null;
        const entries = pages && typeof pages === 'object' ? pages : null;
        setAuthored({ url: authoredUrl, entries, done: true });
      });
    return () => { live = false; };
  }, [authoredUrl, authoredKey]);
  const authoredReady = !authoredUrl || (authored.url === authoredUrl && authored.done);
  const authoredEntries = authoredReady && authoredUrl ? authored.entries : null;
  const pageActivities = useMemo(() => (authoredReady
    ? lessonTeachingActivities(pages, lesson?.id, lesson?.lang === 'es' ? 'es' : 'en', { entries: authoredEntries })
    : []), [pages, lesson?.id, lesson?.lang, authoredReady, authoredEntries]);
  // Lesson score for the page activities: the first answer to each activity
  // counts. Kept only in this component's state for the session, never stored.
  const [activityResults, setActivityResults] = useState({ lessonId: null, order: [], right: {} });
  // Anonymous reader telemetry for the admin Most Confusing Pages report: each
  // page view and each page's first answer, once per lesson (readerTelemetry.mjs).
  const readerTelemetryRef = useRef(null);
  if (readerTelemetryRef.current?.lessonId !== lesson?.id) {
    readerTelemetryRef.current = { lessonId: lesson?.id, recorder: createReaderTelemetry(recordAcademyFunnelEvent) };
  }
  const readerPageRef = useRef(1);
  const recordActivityResult = useCallback((activityId, correct) => {
    readerTelemetryRef.current?.recorder.answered(lesson?.id, readerPageRef.current, Boolean(correct));
    setActivityResults(current => {
      const base = current.lessonId === lesson?.id ? current : { lessonId: lesson?.id, order: [], right: {} };
      if (base.order.includes(activityId)) return base;
      return { lessonId: base.lessonId, order: [...base.order, activityId], right: { ...base.right, [activityId]: Boolean(correct) } };
    });
  }, [lesson?.id]);
  const activityScore = useMemo(() => {
    if (activityResults.lessonId !== lesson?.id) return { right: 0, tried: 0, streak: 0 };
    let streak = 0;
    for (let i = activityResults.order.length - 1; i >= 0 && activityResults.right[activityResults.order[i]]; i--) streak++;
    return { right: Object.values(activityResults.right).filter(Boolean).length, tried: activityResults.order.length, streak };
  }, [activityResults, lesson?.id]);
  // Interface text follows the chosen course language; the lesson text is
  // Spanish when the page passed a Spanish overlay (lesson.lang === 'es').
  const courseLang = lang || lesson?.lang || 'en';
  const ui = academyUi(courseLang);
  const [localPage, setLocalPage] = useState(1);
  const progress = useLessonReaderProgress({
    lessonId: lesson?.id, lessonNumber, count: pages.length, requestedPage: readerPage ?? localPage,
    readerUserId, readerAccountPending, readerMaxPage, readerCompleted, offlineStudy, onReaderPageEarned, onReaderPageChange, onGuestReaderProofInvalid,
    ...(progressEndpoint ? { endpoint: progressEndpoint } : {}),
  });
  const { pageNumber } = progress;
  readerPageRef.current = pageNumber;
  const visibleLessonId = lesson?.id;
  useEffect(() => {
    if (progress.ready && visibleLessonId) readerTelemetryRef.current?.recorder.pageViewed(visibleLessonId, pageNumber);
  }, [visibleLessonId, pageNumber, progress.ready]);
  useEffect(() => {
    if (progress.ready && visibleLessonId) onReaderPageVisible?.(visibleLessonId, pageNumber);
  }, [visibleLessonId, pageNumber, progress.ready, onReaderPageVisible]);
  const page = pages[pageNumber - 1];
  const heading = useRef(null);
  const previousPage = useRef(pageNumber);
  const [practiceChoice, setPracticeChoice] = useState(null);
  const [practiceToolsOpen, setPracticeToolsOpen] = useState(false);
  useEffect(() => {
    if (pageNumber === previousPage.current) return;
    previousPage.current = pageNumber;
    stopSpeechRef.current?.();
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pageNumber]);
  const [selectedQuickIdx, setSelectedQuickIdx] = useState(null);
  const completing = useRef(false);
  const [activeLingo, setActiveLingo] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [localPlaylistMode, setLocalPlaylistMode] = useState(Boolean(playlistMode));
  const [bookmarks, setBookmarks] = useState([]);
  const [lessonNotes, setLessonNotes] = useState([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSavedNotice, setNoteSavedNotice] = useState(false);
  const [readingComfort, setReadingComfort] = useState(false);
  const fitScreen = useReaderTextFit(page, prefs.fontSize, readingComfort);
  const speechSeqRef = useRef(0);
  // True only while this component's own whole-lesson narration speaks, so
  // stopping it never cancels the page voice's speech fallback.
  const canvasSpeakingRef = useRef(false);
  const activeLessonIdRef = useRef(String(lesson?.id || ''));
  const hadSavedNoteRef = useRef(false);
  const prevSavedNoteTextRef = useRef('');

  const isPlaylistControlled = typeof onTogglePlaylistMode === 'function';
  const activePlaylistMode = progress.completed && (isPlaylistControlled ? Boolean(playlistMode) : localPlaylistMode);
  const playlistModeRef = useRef(activePlaylistMode);
  const hasNextLessonRef = useRef(Boolean(hasNextLesson));
  const hasPrevLessonRef = useRef(Boolean(hasPrevLesson));
  const onRequestNextLessonRef = useRef(onRequestNextLesson);
  const onRequestPrevLessonRef = useRef(onRequestPrevLesson);
  const speechRateRef = useRef(speechRate);
  const startSpeechRef = useRef(null);
  const stopSpeechRef = useRef(null);
  const lastAutoPlayedLessonRef = useRef('');

  playlistModeRef.current = activePlaylistMode;
  hasNextLessonRef.current = progress.completed && Boolean(hasNextLesson);
  hasPrevLessonRef.current = Boolean(hasPrevLesson);
  onRequestNextLessonRef.current = onRequestNextLesson;
  onRequestPrevLessonRef.current = onRequestPrevLesson;
  speechRateRef.current = speechRate;

  useEffect(() => {
    let active = true;
    import('../../../content/academy/lingo')
      .then(({ getLingoBySlug }) => {
        if (active) setLingoLookup(() => getLingoBySlug);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    try {
      // The lesson plays its recorded voice-over through an audio element, and
      // the browser's speech only fills a page that has no recording.
      setSpeechSupported(
        typeof window !== 'undefined' &&
          (typeof window.Audio === 'function' ||
            ('speechSynthesis' in window &&
              Boolean(window.speechSynthesis) &&
              typeof window.SpeechSynthesisUtterance !== 'undefined'))
      );
    } catch {
      setSpeechSupported(false);
    }
    loadVoiceModule();
    const initialNotes = readLessonNotesSafe();
    setBookmarks(readBookmarksSafe());
    setLessonNotes(initialNotes);
    const initialMatch = initialNotes.find((item) => item.lessonId === activeLessonIdRef.current);
    hadSavedNoteRef.current = Boolean(initialMatch);
    prevSavedNoteTextRef.current = initialMatch?.text || '';
    if (typeof window !== 'undefined') {
      try {
        setReadingComfort(window.localStorage.getItem(READING_COMFORT_KEY) === '1');
      } catch {}
    }
    hydrateAcademyStudyNotes({
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    })
      .then((res) => {
        if (cancelled || !res?.synced) return;
        setBookmarks(res.bookmarks);
        setLessonNotes(res.notes);
        const currentLid = activeLessonIdRef.current;
        const syncedNote = res.notes.find((item) => item.lessonId === currentLid);
        if (syncedNote?.text) {
          hadSavedNoteRef.current = true;
          prevSavedNoteTextRef.current = syncedNote.text;
          setNoteDraft((prev) => (prev ? prev : syncedNote.text));
        }
      })
      .catch(() => {});

    const syncBookmarks = () => {
      const nextBookmarks = readBookmarksSafe();
      const nextNotes = readLessonNotesSafe();
      setBookmarks(nextBookmarks);
      setLessonNotes(nextNotes);
      const currentLid = activeLessonIdRef.current;
      if (!currentLid) return;
      const matchingNote = nextNotes.find((item) => item.lessonId === currentLid);
      if (!matchingNote) {
        if (hadSavedNoteRef.current) {
          hadSavedNoteRef.current = false;
          prevSavedNoteTextRef.current = '';
          setNoteDraft('');
          setNoteSavedNotice(false);
        }
      } else {
        const previousSavedText = prevSavedNoteTextRef.current;
        hadSavedNoteRef.current = true;
        prevSavedNoteTextRef.current = matchingNote.text;
        setNoteDraft((prev) => (prev === '' || prev === previousSavedText ? matchingNote.text : prev));
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('sp-academy-bookmarks-updated', syncBookmarks);
      window.addEventListener('storage', syncBookmarks);
      return () => {
        cancelled = true;
        window.removeEventListener('sp-academy-bookmarks-updated', syncBookmarks);
        window.removeEventListener('storage', syncBookmarks);
      };
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Reset per-lesson interactive state & stop narration cleanly whenever lesson changes
  useEffect(() => {
    setLocalPage(1);
    setPracticeChoice(null);
    setPracticeToolsOpen(false);
    setSelectedQuickIdx(null);
    setActiveLingo(null);
    speechSeqRef.current += 1;
    setSpeaking(false);
    setNoteSavedNotice(false);
    const wasSpeaking = canvasSpeakingRef.current;
    canvasSpeakingRef.current = false;
    const currentLid = String(lesson?.id || '');
    activeLessonIdRef.current = currentLid;
    const existing = readLessonNotesSafe().find((item) => item.lessonId === currentLid);
    hadSavedNoteRef.current = Boolean(existing);
    prevSavedNoteTextRef.current = existing?.text || '';
    setNoteDraft(existing?.text || '');
    try {
      if (wasSpeaking && typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    return () => {
      speechSeqRef.current += 1;
      try {
        if (canvasSpeakingRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
          window.speechSynthesis.cancel();
        }
      } catch {}
      canvasSpeakingRef.current = false;
    };
  }, [lesson?.id, lesson?.headline, readerUserId]);

  useEffect(() => {
    if (lesson?.id) onLessonView?.(lesson.id);
  }, [lesson?.id, onLessonView]);

  // Prevent simultaneous audio collision between Web Speech TTS and lesson <video> clips
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleMediaPlay = (e) => {
      if (e?.detail?.source === 'video') {
        stopSpeechRef.current?.();
      }
    };
    // A muted video (a lesson video starting on its own) talks over nothing,
    // so only a video playing with sound stops the narration.
    const handleNativePlay = (e) => {
      if (e?.target?.tagName === 'VIDEO' && !e.target.muted) {
        stopSpeechRef.current?.();
      }
    };
    window.addEventListener('sp-academy-media-play', handleMediaPlay);
    document.addEventListener('play', handleNativePlay, true);
    return () => {
      window.removeEventListener('sp-academy-media-play', handleMediaPlay);
      document.removeEventListener('play', handleNativePlay, true);
    };
  }, []);

  // Auto-start reading the next lesson aloud when Hands-Free Audio Course Playlist Mode is active
  useEffect(() => {
    const currentLid = String(lesson?.id || '');
    if (!activePlaylistMode) {
      lastAutoPlayedLessonRef.current = '';
      return undefined;
    }
    if (!speechSupported || !currentLid || lastAutoPlayedLessonRef.current === currentLid) {
      return undefined;
    }
    lastAutoPlayedLessonRef.current = currentLid;
    const timerId =
      typeof window !== 'undefined'
        ? window.setTimeout(() => {
            if (playlistModeRef.current && activeLessonIdRef.current === currentLid) {
              startSpeechRef.current?.(speechRateRef.current);
            }
          }, 120)
        : null;
    return () => {
      if (timerId !== null && typeof window !== 'undefined') {
        window.clearTimeout(timerId);
      }
    };
  }, [lesson?.id, activePlaylistMode, speechSupported]);

  // Wire OS Lock-Screen / CarPlay / Bluetooth Media Session controls through the
  // Academy media coordinator: narration owns navigator.mediaSession while it
  // speaks, a lesson video owns it while that video plays, and otherwise the
  // one used last keeps it (academyMediaCoordinator.mjs).
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const coordinator = academyMediaCoordinator();
    return coordinator.register('narration', {
      kind: 'narration',
      silence: () => stopSpeechRef.current?.(),
      metadata: {
        title: lesson?.headline || 'Poker Academy Lesson',
        artist: 'Smarter.Poker Zero-To-Hero Academy',
        album: course?.title || 'Zero-To-Hero Poker Academy',
      },
      handlers: {
        play: () => startSpeechRef.current?.(speechRateRef.current),
        pause: () => stopSpeechRef.current?.(),
        stop: () => stopSpeechRef.current?.(),
        previoustrack: hasPrevLessonRef.current ? () => onRequestPrevLessonRef.current?.() : null,
        nexttrack: hasNextLessonRef.current ? () => onRequestNextLessonRef.current?.() : null,
      },
    });
  }, [lesson?.id, lesson?.headline, course?.title, hasNextLesson, hasPrevLesson, progress.completed]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    academyMediaCoordinator().setPlaying('narration', speaking);
  }, [speaking]);

  if (!lesson || !page) return null;

  const lessonId = String(lesson.id || '');
  // Practice tools follow the lesson topic, not the slot (lessonPracticeTools.mjs).
  const practiceTools = practiceToolsForLesson(lessonId);
  const firstTableDrill = firstTableDrillForLesson(lessonId);
  const fourColorDeck = Boolean(prefs.fourColorDeck);
  const colorBlindDeck = Boolean(prefs?.colorBlindDeck);
  const fontScale = getLessonFontScale(prefs.fontSize);
  const fontBump = readingComfort ? 2.5 : 0;
  const fontOffset = (fontScale.body - 15) + fontBump;
  const bodyLineHeight = readingComfort ? Math.max(1.75, fontScale.lineHeight) : fontScale.lineHeight;
  const primaryTextColor = readingComfort ? '#FFFFFF' : '#E2E8F0';
  const cardSurfaceBg = readingComfort ? '#040D18' : 'rgba(15, 23, 42, 0.72)';
  const secondaryTextColor = readingComfort ? '#FFFFFF' : '#CBD5E1';

  function handleToggleFourColorDeck() {
    const nextPrefs = updatePrefs({ fourColorDeck: !fourColorDeck, colorBlindDeck: false });
    persistAcademyStudyNotes({
      prefs: nextPrefs,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function handleSelectFontSize(nextSize) {
    const nextPrefs = updatePrefs({ fontSize: nextSize });
    persistAcademyStudyNotes({
      prefs: nextPrefs,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function handleToggleReadingComfort() {
    setReadingComfort((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(READING_COMFORT_KEY, next ? '1' : '0');
        } catch {}
      }
      return next;
    });
  }

  function isBookmarked(type) {
    const bookmarkId = `${lessonId}::${type}`;
    return bookmarks.some((item) => item.id === bookmarkId);
  }

  function handleToggleBookmark(type, text) {
    if (!text) return;
    const bookmarkId = `${lessonId}::${type}`;
    const current = readBookmarksSafe();
    const exists = current.some((item) => item.id === bookmarkId);
    let updated;
    if (exists) {
      updated = current.filter((item) => item.id !== bookmarkId);
    } else {
      updated = [
        {
          id: bookmarkId,
          lessonId,
          headline: lesson.headline || 'Academy Lesson',
          type,
          text,
          savedAt: Date.now(),
        },
        ...current,
      ];
    }
    writeBookmarksSafe(updated);
    setBookmarks(updated);
    persistAcademyStudyNotes({
      deletedBookmarkIds: exists ? [bookmarkId] : [],
      bookmarks: updated,
      notes: readLessonNotesSafe(),
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  // The text of one page for the browser's speech, used only when that page
  // has no recorded voice-over.
  function buildLessonSpeechText(topic = page) {
    return readerPageNarration(topic, courseLang);
  }

  // The whole finished lesson read aloud in the recorded voice: every teaching
  // page's voice-over file in order (lessonVoiceQueue), with the browser's
  // speech only for a page whose file is missing or fails. The myth, trap and
  // habit cards stay on screen; they are not voiced, so the robotic voice never
  // follows the recorded one.
  function speakLessonText(seq, text, rateValue, done) {
    let synth = null;
    try { synth = window.speechSynthesis || null; } catch {}
    if (!synth || typeof window.SpeechSynthesisUtterance === 'undefined' || !text) {
      done();
      return;
    }
    try {
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = (lesson?.lang === 'es' ? academyUi('es') : academyUi('en')).speechLang;
      utterance.rate = rateValue;
      utterance.onend = () => { if (seq === speechSeqRef.current) done(); };
      utterance.onerror = () => { if (seq === speechSeqRef.current) done(); };
      synth.speak(utterance);
    } catch {
      done();
    }
  }

  function stopSpeech() {
    speechSeqRef.current += 1;
    if (canvasSpeakingRef.current) {
      const audio = lessonAudioElement(false);
      if (audio) {
        audio.onended = null;
        audio.onerror = null;
        try { if (!audio.paused) audio.pause(); } catch {}
      }
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis?.cancel();
      } catch {}
    }
    canvasSpeakingRef.current = false;
    setSpeaking(false);
  }

  function startSpeechWithRate(rateValue) {
    if (!speechSupported || typeof window === 'undefined') return;
    if (canvasSpeakingRef.current) stopSpeech();
    speechSeqRef.current += 1;
    const seq = speechSeqRef.current;
    // Claim the audio first, so the page voice stops before this speaks.
    academyMediaCoordinator().setPlaying('narration', true);
    try {
      window.dispatchEvent(new CustomEvent('sp-academy-media-play', { detail: { source: 'tts' } }));
      document.querySelectorAll('video').forEach((v) => {
        try {
          if (!v.paused) v.pause();
        } catch {}
      });
    } catch {}
    canvasSpeakingRef.current = true;
    setSpeaking(true);
    const finish = () => {
      if (seq !== speechSeqRef.current) return;
      canvasSpeakingRef.current = false;
      setSpeaking(false);
      if (playlistModeRef.current && hasNextLessonRef.current) {
        onRequestNextLessonRef.current?.();
      }
    };
    const topics = progress.completed ? pages : pages.map(topic => (topic === page ? topic : null));
    const run = (voice, manifest) => {
      if (seq !== speechSeqRef.current) return;
      const lessonVoiceQueue = voice ? voice.lessonVoiceQueue : (_m, _id, _lang, list, textFor) =>
        list.filter((topic) => topic?.kind === 'teaching').map((topic) => ({ url: null, text: textFor(topic) }));
      const queue = lessonVoiceQueue(manifest, lessonId, lesson?.lang, topics, (topic) => buildLessonSpeechText(topic));
      const audio = lessonAudioElement(true);
      const playItem = (index) => {
        if (seq !== speechSeqRef.current) return;
        if (index >= queue.length) {
          finish();
          return;
        }
        const item = queue[index];
        let moved = false;
        const next = () => {
          if (moved || seq !== speechSeqRef.current) return;
          moved = true;
          playItem(index + 1);
        };
        const speakInstead = () => {
          if (moved || seq !== speechSeqRef.current) return;
          moved = true;
          speakLessonText(seq, item.text, speechRateRef.current, () => playItem(index + 1));
        };
        if (!item.url || !audio) {
          speakInstead();
          return;
        }
        audio.onended = next;
        audio.onerror = speakInstead;
        audio.src = item.url;
        audio.defaultPlaybackRate = rateValue;
        audio.playbackRate = speechRateRef.current;
        try {
          const played = audio.play();
          if (played && typeof played.catch === 'function') played.catch(speakInstead);
        } catch {
          speakInstead();
        }
      };
      playItem(0);
    };
    // The page voice bar loads this manifest when the lesson opens, so the
    // tap normally starts audio at once, inside the learner's gesture.
    const start = (voice) => {
      const manifestUrl = voice ? voice.voiceManifestUrl(lessonId) : null;
      const cached = manifestUrl ? voice.cachedVoiceManifest(manifestUrl) : null;
      if (cached || !manifestUrl) run(voice, cached || null);
      else voice.loadVoiceManifest(manifestUrl).then((manifest) => run(voice, manifest), () => run(voice, null));
    };
    if (voiceModule) start(voiceModule);
    else loadVoiceModule().then(start);
  }

  startSpeechRef.current = startSpeechWithRate;
  stopSpeechRef.current = stopSpeech;

  function handleToggleSpeech() {
    if (!speechSupported || typeof window === 'undefined') return;
    if (speaking) {
      stopSpeech();
      return;
    }
    startSpeechWithRate(speechRate);
  }

  function handleToggleAudioPlaylist() {
    const nextEnabled = !activePlaylistMode;
    if (isPlaylistControlled) {
      onTogglePlaylistMode?.(nextEnabled);
    } else {
      setLocalPlaylistMode(nextEnabled);
    }
    if (nextEnabled) {
      lastAutoPlayedLessonRef.current = lessonId;
      if (!speaking) {
        startSpeechWithRate(speechRate);
      }
    } else {
      lastAutoPlayedLessonRef.current = '';
    }
  }

  function handleSelectSpeechRate(nextRate) {
    setSpeechRate(nextRate);
    speechRateRef.current = nextRate;
    // A recorded page changes speed where it is; the next page keeps it.
    const audio = canvasSpeakingRef.current ? lessonAudioElement(false) : null;
    if (audio) {
      try { audio.playbackRate = nextRate; } catch {}
    }
  }

  const savedLessonNote = lessonNotes.find((item) => item.lessonId === lessonId) || null;

  function handleSaveLessonNote() {
    const trimmed = noteDraft.trim();
    if (!trimmed || !lessonId) return;
    const current = readLessonNotesSafe();
    const noteId = `note::${lessonId}`;
    const entry = {
      id: noteId,
      lessonId,
      headline: lesson.headline || 'Academy Lesson',
      text: trimmed,
      savedAt: Date.now(),
    };
    const updated = [entry, ...current.filter((item) => item.lessonId !== lessonId && item.id !== noteId)];
    hadSavedNoteRef.current = true;
    prevSavedNoteTextRef.current = trimmed;
    writeLessonNotesSafe(updated);
    setLessonNotes(updated);
    setNoteDraft(trimmed);
    setNoteSavedNotice(true);
    persistAcademyStudyNotes({
      bookmarks: readBookmarksSafe(),
      notes: updated,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function handleDeleteLessonNote() {
    if (!lessonId) return;
    const current = readLessonNotesSafe();
    const noteId = `note::${lessonId}`;
    const updated = current.filter((item) => item.lessonId !== lessonId && item.id !== noteId);
    hadSavedNoteRef.current = false;
    prevSavedNoteTextRef.current = '';
    writeLessonNotesSafe(updated);
    setLessonNotes(updated);
    setNoteDraft('');
    setNoteSavedNotice(false);
    persistAcademyStudyNotes({
      deletedNoteIds: current.filter(item => item.lessonId === lessonId || item.id === noteId).map(item => item.id),
      bookmarks: readBookmarksSafe(),
      notes: updated,
      authedFetchFn: authedFetch,
      getAccessTokenFn: getAccessToken,
    }).catch(() => {});
  }

  function handleSelectQuick(idx) {
    setSelectedQuickIdx(idx);
    const isRight = idx === lesson.quickCheck?.answerIndex;
    readerTelemetryRef.current?.recorder.answered(lesson?.id, pageNumber, idx === page?.question?.answerIndex);
    if (isRight) {
      trainingSounds.play('correct');
      haptic('success');
    } else {
      trainingSounds.play('incorrect');
      haptic('medium');
    }
  }

  const lingoItems = lingoLookup
    ? (lesson.lingoSlugs || [])
        .map(lingoLookup)
        .filter(Boolean)
    : [];

  const trapSaved = isBookmarked('trap');
  const takeawaySaved = isBookmarked('takeaway');
  const proTipSaved = isBookmarked('proTip');
  function selectPracticeChoice(index) {
    readerTelemetryRef.current?.recorder.answered(lesson?.id, pageNumber, index === page?.question?.answerIndex);
    setPracticeChoice(index);
  }

  function turnPage(number) {
    setLocalPage(number);
    onReaderPageChange?.(number);
  }

  const isCheck = page.kind === 'check';
  const choice = isCheck ? selectedQuickIdx : practiceChoice;
  const answer = page.question?.answerIndex;
  const visibleOptions = isCheck ? page.question.options.map((label, id) => ({ label, id }))
    : orderedPracticeOptions(lesson.id, page.question);
  const feedback = page.question?.feedback || page.question?.explanation;
  const isLast = pageNumber === pages.length;
  const deckPrefs = { fourColorDeck, colorBlindDeck };
  const hasIllustration = Boolean(page.examples || page.cards || page.chips || page.tableHighlight || page.mathBox || page.situation);
  const renderText = (text, key) => renderTextWithCardPills(text, fourColorDeck, key, colorBlindDeck);

  const alreadyPassed = pageNumber < progress.frontier || progress.completed;
  const needsAnswer = page.question && choice !== answer && !alreadyPassed;
  const nextDisabled = !progress.ready || progress.sending || completionAction?.saving ||
    Boolean(needsAnswer) || (isLast && offlineStudy) || (isLast && !completionAction && !hasNextLesson);
  async function goNext() {
    if (nextDisabled || completing.current) return;
    if (!isLast) {
      const accepted = await progress.earnPage(pageNumber, page.question ? choice : undefined);
      if (accepted) turnPage(pageNumber + 1);
      return;
    }
    completing.current = true;
    try {
      const receipt = readerUserId ? null : await progress.earnPage(pageNumber, choice, true);
      if (!readerUserId && !receipt) return;
      if (completionAction) await completionAction.onSave({
        page: pageNumber, answerIndex: choice, ...(receipt ? { guestProof: receipt.guestProof } : {}),
      });
      else if (hasNextLesson) onRequestNextLesson?.();
    } finally {
      completing.current = false;
    }
  }

  return (
    <article className={reader.reader} data-academy-reader="" data-reading-comfort={readingComfort || undefined}
      lang={lesson.lang === 'es' ? 'es' : 'en'} data-course-lang={courseLang} data-text-size={prefs.fontSize}
      style={{ '--lesson-body-size': (fontScale.body + 1 + fontBump) / 16 + 'rem',
        '--lesson-line-height': readingComfort ? bodyLineHeight : 1.48 }}>
      <LessonVoiceBar lessonId={lessonId} lessonLang={lesson.lang} pageIndex={pageNumber - 1}
        fallbackText={readerPageNarration(page, courseLang)} speechLang={academyUi(lesson.lang === 'es' ? 'es' : 'en').speechLang}
        courseLang={courseLang} title={lesson.headline} album={course?.title} rate={speechRate} onRateChange={setSpeechRate}
        page={page} readAlongRoot={fitScreen} nextPage={pages[pageNumber] || null}
        nextActivity={pages[pageNumber]?.kind === 'teaching' ? pageActivities[pageNumber] || null : null}
        deckStyle={resolveAcademyDeckStyle(deckPrefs)} />
      {page.kind === 'teaching' && <AskAboutThisPage lessonId={lessonId} pageIndex={pageNumber - 1} pageKind={page.kind} pageTitle={page.title} />}
      <section ref={fitScreen} className={reader.screen} data-reader-screen={page.kind} data-reader-page={pageNumber}
        aria-labelledby="academy-topic">
        {lessonNumber && <p className={reader.number}>{ui.lessonCounter(lessonNumber, totalLessons, pageNumber, pages.length, lessonCode(lesson?.id))}</p>}
        <h1 id="academy-topic" ref={heading} tabIndex={-1} data-narration={headingNarration(page)}>{renderText(page.topicHeading || page.title, 'topic-title')}</h1>
        {page.copy && <p className={reader.copy} data-narration="copy">{renderText(page.copy, 'topic-copy')}</p>}
        {page.blocks?.map((block, index) => block.type === 'bullet'
          ? <ul className={reader.bullet} key={index}><li data-narration={'block-' + index}>{renderText(block.text, 'bullet-' + index)}</li></ul>
          : <p className={reader.copy} key={index} data-narration={'block-' + index}>{renderText(block.text, 'paragraph-' + index)}</p>)}
        {hasIllustration && <ReaderIllustration page={page} deckPrefs={deckPrefs} ui={ui} />}
        {readerPageMedia(page) && <ReaderVideo key={page.id || pageNumber} media={readerPageMedia(page)} lang={courseLang} ui={ui} />}
        {page.kind === 'teaching' && pageActivities[pageNumber - 1] &&
          <AcademyPageActivity key={pageActivities[pageNumber - 1].id} activity={pageActivities[pageNumber - 1]} deckPrefs={deckPrefs}
            score={activityScore} onResult={recordActivityResult} />}

        {page.question && <div className={reader.answers} role="group" aria-labelledby="academy-topic">
          {visibleOptions.map(({ label: option, id: index }) => <button key={index} type="button" data-training-raw-control="true"
            data-option-id={index} aria-pressed={index === choice} data-outcome={choice === index ? (index === answer ? 'correct' : 'retry') : undefined}
            onClick={() => isCheck ? handleSelectQuick(index) : selectPracticeChoice(index)}>
            <span className={reader.optionText} data-narration={'option-' + index}>{renderText(option, 'option-' + index)}</span>
            {choice === index && <span className={reader.outcome} data-outcome-label="">
              {index === answer ? ui.correct : ui.notThisOne}
            </span>}
          </button>)}
        </div>}
        {page.question && choice !== null && <p role="status" aria-live="polite" className={reader.feedback}>
          <strong>{choice === answer ? ui.thatsRight : ui.letsLook}</strong>{renderText(feedback, 'feedback')}
          {choice !== answer && !isCheck && <span className={reader.retryExample}><strong>{ui.anotherExample}</strong>
            {renderText(page.question.retryExample, 'retry-example')}
          </span>}
        </p>}
        {offlineStudy && <p className={reader.number}>{ui.offlineStudy}</p>}
        {progress.error && <p role="status" aria-live="polite" className={reader.feedback}>{progress.error}</p>}
        {isLast && completionAction?.status && <p role="status" aria-live="polite" className={reader.feedback}>{completionAction.status}</p>}
      </section>
      <nav aria-label={ui.lessonPages} className={reader.turns}>
        <button type="button" data-training-raw-control="true" disabled={progress.sending || (pageNumber === 1 && !hasPrevLesson)}
          aria-label={pageNumber > 1 ? ui.previousPage : ui.previousLesson}
          onClick={() => pageNumber > 1 ? turnPage(pageNumber - 1) : onRequestPrevLesson?.('last')}>
          <ArrowLeft size={18} aria-hidden="true" /> {ui.previous}
        </button>
        <button type="button" data-training-raw-control="true"
          disabled={nextDisabled}
          data-completion={isLast && completionAction?.label ? 'true' : undefined}
          aria-label={isLast ? (completionAction?.label ? `${ui.next}, ${completionAction.label}` : ui.nextFinish) : ui.nextPage}
          aria-busy={progress.sending || (isLast && completionAction?.saving) || undefined} onClick={goNext}>
          {isLast && completionAction?.label ? completionAction.label : ui.next} <ArrowRight size={18} aria-hidden="true" />
        </button>
      </nav>
      {readerToolsHost && createPortal(<LessonReaderTools t={{
        activeLingo, activePlaylistMode, bodyLineHeight, cardSurfaceBg, colorBlindDeck, courseLang, deckPrefs, firstTableAction, firstTableDrill, fontBump, fontOffset, fontScale, fourColorDeck, handleDeleteLessonNote, handleSaveLessonNote, handleSelectFontSize, handleSelectSpeechRate, handleToggleAudioPlaylist, handleToggleBookmark, handleToggleFourColorDeck, handleToggleReadingComfort, handleToggleSpeech, lesson, lessonId, lingoItems, noteDraft, noteSavedNotice, practiceTools, practiceToolsOpen, prefs, primaryTextColor, proTipSaved, progress, readingComfort, renderText, savedLessonNote, secondaryTextColor, setActiveLingo, setNoteDraft, setNoteSavedNotice, setPracticeToolsOpen, speaking, speechRate, speechSupported, takeawaySaved, trapSaved, ui,
        renderTextWithCardPills, buildTableHighlightProps,
      }} />, readerToolsHost)}
    </article>
  );
}
