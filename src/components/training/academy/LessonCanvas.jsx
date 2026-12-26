import AcademyCopy from './AcademyCopy';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  Eye,
  Headphones,
  Lightbulb,
  PenLine,
  Play,
  Save,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import AcademyLessonCard from './AcademyLessonCard';
import styles from './AcademyLesson.module.css';
import { cardAccessibleName } from './cardAccessibleName.mjs';
import reader from './LessonReader.module.css';
import { orderedPracticeOptions } from './practiceOrder.mjs';
import { buildLessonReaderPages, figureRepeatsACard, readerPageNarration } from './lessonReaderPages.mjs';
import { authoredActivityUrl, authoredGroupForLesson, authoredKeyFor } from '../../../content/academy/activities/authoredKey.mjs';
import { academyUi } from '../../../content/academy/es/readerUi.mjs';
import { choiceNote, loadChoiceWhy } from '../../../content/academy/choiceWhy/loadChoiceWhy.mjs';
import useReaderTextFit from './useReaderTextFit';
import useLessonReaderProgress from './useLessonReaderProgress';
import AcademyWidgetErrorBoundary from './AcademyWidgetErrorBoundary';
import {
  getLessonFontScale,
  getSuitPalette,
  resolveAcademyDeckStyle,
  useAcademyPrefs,
} from '../../../lib/academy/academyPrefs';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';
import { trainingSounds } from '../../../utils/trainingSounds';
import { useHaptics } from '../../../hooks/useHaptics';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { academyMediaCoordinator } from '../../../lib/academy/academyMediaCoordinator.mjs';
import {
  READER_SHORTCUT_EVENTS,
  hasOpenModalDialog,
  isInteractiveShortcutTarget,
  resolveReaderShortcut,
} from '../../../lib/academy/readerShortcuts.mjs';

// studyNotesSync (33 KB) is only needed after paint and on note/bookmark edits,
// so loading it lazily trims the initial lesson bundle while still keeping it
// inside the Academy offline reader manifest.
let studyNotesModule = null;
let studyNotesModuleLoading = null;
function loadStudyNotesSync() {
  if (studyNotesModule) return Promise.resolve(studyNotesModule);
  studyNotesModuleLoading ||= import('../../../lib/academy/studyNotesSync')
    .then((mod) => { studyNotesModule = mod; return mod; })
    .catch(() => { studyNotesModuleLoading = null; return null; });
  return studyNotesModuleLoading;
}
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

// The page activities (the activity component, the generator with its hand
// evaluator and the activity index) are not needed to show a page, so they
// load after it (lesson first-load JS budget,
// scripts/ci/check-academy-bundle-budget.mjs). They are imported from this
// Academy file, so the offline chapter manifest
// (src/lib/build/academyReaderManifest.js) lists their chunks and a saved
// chapter still has its activities. A failed load is tried again, and once
// more when the connection returns.
let activityRuntime = null;
let activityRuntimeLoading = null;
function loadActivityRuntime() {
  if (activityRuntime) return Promise.resolve(activityRuntime);
  if (!activityRuntimeLoading) {
    activityRuntimeLoading = Promise.all([
      import('./AcademyPageActivity'),
      import('./teachingPageActivities.mjs'),
      import('../../../content/academy/activities/authoredActivityCards.mjs'),
    ]).then(([view, generator, index]) => {
      activityRuntime = {
        AcademyPageActivity: view.default,
        lessonTeachingActivities: generator.lessonTeachingActivities,
        AUTHORED_ACTIVITY_INDEX: index.AUTHORED_ACTIVITY_INDEX,
      };
      return activityRuntime;
    }, (error) => {
      activityRuntimeLoading = null;
      throw error;
    });
  }
  return activityRuntimeLoading;
}

const ACTIVITY_LOAD_TRIES = 3;
function useActivityRuntime() {
  const [state, setState] = useState(() => ({ runtime: activityRuntime, failed: false }));
  const loaded = Boolean(state.runtime);
  useEffect(() => {
    if (loaded) return undefined;
    let live = true;
    let timer;
    let tries = 0;
    const attempt = () => loadActivityRuntime().then(
      (runtime) => { if (live) setState({ runtime, failed: false }); },
      () => {
        if (!live) return;
        tries += 1;
        if (tries < ACTIVITY_LOAD_TRIES) timer = setTimeout(attempt, 1500 * tries);
        else setState({ runtime: null, failed: true });
      },
    );
    const again = () => { clearTimeout(timer); tries = 0; attempt(); };
    attempt();
    window.addEventListener('online', again);
    return () => { live = false; clearTimeout(timer); window.removeEventListener('online', again); };
  }, [loaded]);
  return state;
}

// The glossary highlighter is used only in the full lesson text, which opens
// after the lesson is complete, so it loads when that text is first shown.
// Until it arrives the paragraph is drawn exactly as the highlighter draws it
// before its word list loads (the same inline span, plain text), so nothing
// moves when the highlights appear.
let glossaryHighlighter = null;
let glossaryHighlighterLoading = null;
function loadGlossaryHighlighter() {
  if (glossaryHighlighter) return Promise.resolve(glossaryHighlighter);
  glossaryHighlighterLoading ||= import('./InlineLingoHighlighter').then((mod) => {
    glossaryHighlighter = mod.default;
    return glossaryHighlighter;
  }, () => {
    glossaryHighlighterLoading = null;
    return null;
  });
  return glossaryHighlighterLoading;
}

function GlossaryText({ text, maxHighlights, renderText }) {
  const [Highlighter, setHighlighter] = useState(() => glossaryHighlighter);
  useEffect(() => {
    if (Highlighter) return undefined;
    let live = true;
    loadGlossaryHighlighter().then((loaded) => { if (live && loaded) setHighlighter(() => loaded); });
    return () => { live = false; };
  }, [Highlighter]);
  if (Highlighter) return <Highlighter text={text} maxHighlights={maxHighlights} renderText={renderText} />;
  return <span style={{ display: 'inline' }}>{renderText ? renderText(text) : text}</span>;
}

// Both tools are reached only through the menu once the lesson is complete.
const AcademyWorkedExample = dynamic(() => import('./AcademyWorkedExample'));
const AcademyFirstHand = dynamic(() => import('./AcademyFirstHand'));
// The lesson video player loads only when a learner opens a page's video.
const LessonTrail = dynamic(() => import('./LessonTrail'));
const LessonOpener = dynamic(() => import('./LessonOpener'));
const AcademyLessonVideoPlayer = dynamic(() => import('./AcademyLessonVideoPlayer'), { ssr: false });
// The page voice bar loads after the page; its slot keeps the same height.
const LessonVoiceBar = dynamic(() => import('./LessonVoiceBar'), {
  ssr: false,
  loading: () => <div data-academy-voice-slot="" style={{ minHeight: 70 }} />,
});

const SvgOvalPokerTable = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.SvgOvalPokerTable),
  { ssr: false }
);
const InlineHandRankingsExplorer = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineHandRankingsExplorer),
  { ssr: false }
);
const InlineBetSizingSimulator = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineBetSizingSimulator),
  { ssr: false }
);
const InlinePositionRangeHeatStrip = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlinePositionRangeHeatStrip),
  { ssr: false }
);
const InlineVerbalActionSimulator = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineVerbalActionSimulator),
  { ssr: false }
);
const InlineFirstCasinoWalkthrough = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineFirstCasinoWalkthrough),
  { ssr: false }
);
const InlineMatchupVisualizer = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineMatchupVisualizer),
  { ssr: false }
);
const InlinePotOddsSandbox = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlinePotOddsSandbox),
  { ssr: false }
);
const InlineBoardTextureClassifier = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineBoardTextureClassifier),
  { ssr: false }
);
const InlineTurnRiverDecisionTree = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineTurnRiverDecisionTree),
  { ssr: false }
);
const InlineExploitAndPloWidget = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineExploitAndPloWidget),
  { ssr: false }
);
const InlineTiltResetTimer = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineTiltResetTimer),
  { ssr: false }
);
const InlineVarianceSimulator = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineVarianceSimulator),
  { ssr: false }
);
const InlineMttPushFoldWidget = dynamic(
  () => import('./AcademyInlineWidgets').then((m) => m.InlineMttPushFoldWidget),
  { ssr: false }
);
const InlineDeckAndChipsExplorer = dynamic(
  () => import('./AcademyPhaseFinalWidgets').then((m) => m.InlineDeckAndChipsExplorer),
  { ssr: false }
);
import { lessonHasFeltSpot } from './labs/feltLabSpotLessons';
import { lessonHasBeginnerPractice } from './beginnerPracticeLessons.mjs';
import { firstTableDrillForLesson, practiceToolsForLesson } from './lessonPracticeTools.mjs';
// Loads after the page (lesson first-load JS budget). On a teaching page it
// holds the button row's exact box meanwhile (AskAboutThisPage.module.css:
// a 44px button, 6px above and 2px below, at every screen width), so nothing
// shifts when it arrives; the tutor inside loads only when it is opened.
const AskAboutThisPage = dynamic(() => import('./AskAboutThisPage'), {
  ssr: false,
  loading: () => <div aria-hidden="true" data-ask-about-page-hold="" style={{ height: 44, margin: '6px 0 2px' }} />,
});

const AcademyBeginnerPractice = dynamic(() => import('./AcademyBeginnerPractice'), {
  ssr: false,
  loading: () => <p role="status" style={{ margin: 0, color: '#bdd0e2' }}>Preparing Your Practice…</p>,
});
const InlineTableTalkTranslator = dynamic(
  () => import('./AcademyPhaseFinalWidgets').then((m) => m.InlineTableTalkTranslator),
  { ssr: false }
);
const InlineEtiquetteMeter = dynamic(
  () => import('./AcademyPhaseFinalWidgets').then((m) => m.InlineEtiquetteMeter),
  { ssr: false }
);
const InlineFacingRaiseMatrix = dynamic(
  () => import('./AcademyPhaseFinalWidgets').then((m) => m.InlineFacingRaiseMatrix),
  { ssr: false }
);

const INLINE_CARD_BASE = '#071520';
const INLINE_CARD_REGEX = /(?<![A-Za-z0-9])(10|[AKQJT2-9])([♠♥♦♣])/g;
const DECK_PREVIEW_SUITS = ['♠', '♥', '♦', '♣'];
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

const FONT_SIZE_OPTIONS = [
  { id: 'sm', label: 'A-', ariaLabel: 'Small Lesson Text Size' },
  { id: 'md', label: 'A', ariaLabel: 'Default Lesson Text Size' },
  { id: 'lg', label: 'A+', ariaLabel: 'Large Lesson Text Size' },
  { id: 'xl', label: 'A++', ariaLabel: 'Extra Large Lesson Text Size' },
];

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
const SPEECH_SPEED_OPTIONS = [
  { rate: 0.75, label: '0.75x' },
  { rate: 1, label: '1.0x' },
  { rate: 1.25, label: '1.25x' },
  { rate: 1.5, label: '1.5x' },
];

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

function ReaderCards({ codes, labels, highlight, deckPrefs, context }) {
  if (!codes?.length) return null;
  return <div className={reader.cards}>{codes.map((code, index) => {
    const normalized = code.replace(/^10/, 'T');
    return <div className={reader.card} key={code + index}>
      <AcademyLessonCard rank={normalized[0]} suit={normalized[1]} {...deckPrefs} context={context}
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

// The learner can rewind a real example without changing the graded page.
function BoardReplay({ board, deckPrefs, spanish }) {
  const [count, setCount] = useState(3);
  const names = ['Flop', 'Turn', 'River'];
  return <details className={reader.replay}>
    <summary>{spanish ? 'Repetir El Reparto' : 'Replay The Deal'}</summary>
    <div className={reader.streets}>
      {names.map((name, i) => i + 3 <= board.length &&
        <button type="button" data-training-raw-control="true" key={name} aria-pressed={count === i + 3}
          onClick={() => setCount(i + 3)}>{name}</button>)}
    </div>
    <div aria-live="polite" aria-atomic="true">
      <p>{names[count - 3]} · {count} {spanish ? 'cartas comunitarias' : 'board cards'}</p>
      <ReaderCards codes={board.slice(0, count)} deckPrefs={deckPrefs}
        context={spanish ? 'Repetición' : 'Deal replay'} highlight={count === 3 ? [] : [count - 1]} />
    </div>
  </details>;
}

function ReaderIllustration({ page, deckPrefs, ui, lang }) {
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
  // A figure that draws one card in several groups names each card with its
  // group, so a screen reader never says the same card name twice.
  const sayGroup = figureRepeatsACard(page.examples);
  if (page.examples) return (
    <figure className={reader.board} data-foundation={page.id} aria-label="Illustrated card example">
      {page.examples.map(example => <div className={reader.cardGroup} key={example.label}>
        <strong>{example.label}</strong>
        <ReaderCards codes={example.cards} highlight={example.highlight} deckPrefs={deckPrefs}
          context={sayGroup ? example.label : undefined} />
        {example.note && <p className={reader.exampleNote}>{example.note}</p>}
      </div>)}
      {page.id === 'deal' && <BoardReplay board={page.examples.at(-1).cards} deckPrefs={deckPrefs} spanish={lang === 'es'} />}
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
        <ReaderCards codes={group.codes} labels={group.labels} deckPrefs={deckPrefs} />
      </div>)}
      {page.kind === 'teaching' && page.cards.board?.length >= 4 &&
        <BoardReplay board={page.cards.board} deckPrefs={deckPrefs} spanish={lang === 'es'} />}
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
  // file (saved with an offline chapter); until it answers, the page holds
  // the activity's place, and if it cannot load, the page's generated
  // activity is used. The file is asked for at once, by the group the lesson
  // id names, while the activity code loads; the activity index, which comes
  // with that code, then has the last word on the group.
  const { runtime: activityTools, failed: activityToolsFailed } = useActivityRuntime();
  const AcademyPageActivity = activityTools?.AcademyPageActivity;
  const authoredKey = authoredKeyFor(lesson?.id);
  const authoredGroup = !authoredKey ? null
    : activityTools ? activityTools.AUTHORED_ACTIVITY_INDEX[authoredKey]?.group : authoredGroupForLesson(lesson?.id);
  const authoredUrl = authoredGroup ? authoredActivityUrl(authoredGroup) : null;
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
  const pageActivities = useMemo(() => (activityTools && authoredReady
    ? activityTools.lessonTeachingActivities(pages, lesson?.id, lesson?.lang === 'es' ? 'es' : 'en', { entries: authoredEntries })
    : []), [activityTools, pages, lesson?.id, lesson?.lang, authoredReady, authoredEntries]);
  // While the activity code or the lesson's activity file is on its way, a
  // teaching page keeps room for its activity (LessonReader.module.css
  // .activityHold), so the page does not grow under the learner.
  const activityPending = !activityToolsFailed && (!activityTools || !authoredReady);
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
  // Why each answer choice is right or wrong (choiceWhy/*.mjs), loaded after
  // the page paints and only for English lessons: the notes are English only.
  const [choiceNotes, setChoiceNotes] = useState({ lessonId: null, notes: null });
  const englishLessonId = lesson?.lang === 'es' ? null : lesson?.id;
  useEffect(() => {
    if (!englishLessonId) return undefined;
    let live = true;
    loadChoiceWhy(englishLessonId).then((notes) => { if (live) setChoiceNotes({ lessonId: englishLessonId, notes }); });
    return () => { live = false; };
  }, [englishLessonId]);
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
    loadStudyNotesSync()
      .then((mod) => mod?.hydrateAcademyStudyNotes({
        authedFetchFn: authedFetch,
        getAccessTokenFn: getAccessToken,
      }))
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

  const shortcutStateRef = useRef({ canPrev: false, canNext: false, goPrev: null, goNext: null });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKeyDown = (event) => {
      const modalOpen = hasOpenModalDialog();
      const state = shortcutStateRef.current;
      const action = resolveReaderShortcut(event, {
        modalOpen,
        canPrev: state.canPrev,
        canNext: state.canNext,
        isInteractiveTarget: isInteractiveShortcutTarget(event?.target),
      });
      if (!action) return;
      if (action === 'prev') {
        event.preventDefault();
        state.goPrev?.();
      } else if (action === 'next') {
        event.preventDefault();
        state.goNext?.();
      } else if (action === 'toggle-voice') {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(READER_SHORTCUT_EVENTS.VOICE));
      } else if (action === 'replay-voice') {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(READER_SHORTCUT_EVENTS.REPLAY));
      } else if (action === 'toggle-commute') {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(READER_SHORTCUT_EVENTS.COMMUTE));
      } else if (action === 'ask') {
        const askBtn =
          typeof document !== 'undefined'
            ? document.querySelector('[data-ask-about-page]')
            : null;
        if (askBtn && typeof askBtn.click === 'function') {
          event.preventDefault();
          askBtn.click();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
    loadStudyNotesSync()
      .then((mod) => mod?.persistAcademyStudyNotes({
        prefs: nextPrefs,
        authedFetchFn: authedFetch,
        getAccessTokenFn: getAccessToken,
      }))
      .catch(() => {});
  }

  function handleSelectFontSize(nextSize) {
    const nextPrefs = updatePrefs({ fontSize: nextSize });
    loadStudyNotesSync()
      .then((mod) => mod?.persistAcademyStudyNotes({
        prefs: nextPrefs,
        authedFetchFn: authedFetch,
        getAccessTokenFn: getAccessToken,
      }))
      .catch(() => {});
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
    loadStudyNotesSync()
      .then((mod) => mod?.persistAcademyStudyNotes({
        deletedBookmarkIds: exists ? [bookmarkId] : [],
        bookmarks: updated,
        notes: readLessonNotesSafe(),
        authedFetchFn: authedFetch,
        getAccessTokenFn: getAccessToken,
      }))
      .catch(() => {});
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
    loadStudyNotesSync()
      .then((mod) => mod?.persistAcademyStudyNotes({
        bookmarks: readBookmarksSafe(),
        notes: updated,
        authedFetchFn: authedFetch,
        getAccessTokenFn: getAccessToken,
      }))
      .catch(() => {});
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
    loadStudyNotesSync()
      .then((mod) => mod?.persistAcademyStudyNotes({
        deletedNoteIds: current.filter(item => item.lessonId === lessonId || item.id === noteId).map(item => item.id),
        bookmarks: readBookmarksSafe(),
        notes: updated,
        authedFetchFn: authedFetch,
        getAccessTokenFn: getAccessToken,
      }))
      .catch(() => {});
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
  // A wrong pick shows why THAT choice is wrong; the correct choice, and any
  // choice whose note is not loaded (or a Spanish lesson), keeps the feedback.
  const choiceWhy = choiceNotes.lessonId === lesson?.id && lesson?.lang !== 'es'
    ? choiceNote(choiceNotes.notes, page.kind, page.question, choice) : null;
  const choiceFeedback = choiceWhy || feedback;
  const isLast = pageNumber === pages.length;
  const deckPrefs = { fourColorDeck, colorBlindDeck };
  const hasIllustration = Boolean(page.examples || page.cards || page.chips || page.tableHighlight || page.mathBox || page.situation);
  const renderText = (text, key) => renderTextWithCardPills(text, fourColorDeck, key, colorBlindDeck);

  const alreadyPassed = pageNumber < progress.frontier || progress.completed;
  const needsAnswer = page.question && choice !== answer && !alreadyPassed;
  const prevDisabled = progress.sending || (pageNumber === 1 && !hasPrevLesson);
  const nextDisabled = !progress.ready || progress.sending || completionAction?.saving ||
    Boolean(needsAnswer) || (isLast && offlineStudy && !readerUserId) || (isLast && !completionAction && !hasNextLesson);
  function goPrev() {
    if (prevDisabled) return;
    if (pageNumber > 1) turnPage(pageNumber - 1);
    else onRequestPrevLesson?.('last');
  }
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

  shortcutStateRef.current = { canPrev: !prevDisabled, canNext: !nextDisabled, goPrev, goNext };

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
        deckStyle={resolveAcademyDeckStyle(deckPrefs)} totalPages={pages.length}
        onPrevPage={prevDisabled ? null : goPrev} onNextPage={nextDisabled ? null : goNext} />
      {page.kind === 'teaching' && <AskAboutThisPage lessonId={lessonId} pageIndex={pageNumber - 1} pageKind={page.kind} pageTitle={page.title} />}
      <section ref={fitScreen} className={reader.screen} data-reader-screen={page.kind} data-reader-page={pageNumber}
        aria-labelledby="academy-topic">
        <div className={reader.path} aria-hidden="true">
          {pages.map((step, index) => <span key={index} data-stage={step.kind}
            data-position={index + 1 === pageNumber ? 'here' : index < pageNumber ? 'before' : 'after'} />)}
        </div>
        {lessonNumber && <p className={reader.number}>{ui.lessonCounter(lessonNumber, totalLessons, pageNumber, pages.length, lessonCode(lesson?.id))}</p>}
        <LessonTrail key={lessonId + ':' + pageNumber} pages={pages} pageNumber={pageNumber} lang={courseLang}
          frontier={progress.frontier} sending={progress.sending} onJump={turnPage} />
        <h1 id="academy-topic" ref={heading} tabIndex={-1} data-narration={headingNarration(page)}>{renderText(page.topicHeading || page.title, 'topic-title')}</h1>
        {pageNumber === 1 && courseLang !== 'es' &&
          <LessonOpener key={authoredKey} topic={authoredKey} title={lesson.headline} />}
        {page.copy && <p className={reader.copy} data-narration="copy">{renderText(page.copy, 'topic-copy')}</p>}
        {page.blocks?.map((block, index) => block.type === 'bullet'
          ? <ul className={reader.bullet} key={index}><li data-narration={'block-' + index}>{renderText(block.text, 'bullet-' + index)}</li></ul>
          : <p className={reader.copy} key={index} data-narration={'block-' + index}>{renderText(block.text, 'paragraph-' + index)}</p>)}
        {hasIllustration && <ReaderIllustration key={lessonId + pageNumber} page={page} lang={courseLang} deckPrefs={deckPrefs} ui={ui} />}
        {readerPageMedia(page) && <ReaderVideo key={page.id || pageNumber} media={readerPageMedia(page)} lang={courseLang} ui={ui} />}
        {page.kind === 'teaching' && pageActivities[pageNumber - 1] &&
          <AcademyPageActivity key={pageActivities[pageNumber - 1].id} activity={pageActivities[pageNumber - 1]} deckPrefs={deckPrefs}
            score={activityScore} onResult={recordActivityResult} />}
        {page.kind === 'teaching' && activityPending && !pageActivities[pageNumber - 1] &&
          <div className={reader.activityHold} data-activity-hold="" aria-hidden="true" />}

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
          <strong>{choice === answer ? ui.thatsRight : ui.letsLook}</strong>{renderText(choiceFeedback, 'feedback')}
          {choice !== answer && !isCheck && <span className={reader.retryExample}><strong>{ui.anotherExample}</strong>
            {renderText(page.question.retryExample, 'retry-example')}
          </span>}
        </p>}
        {offlineStudy && <p className={reader.number}>{ui.offlineStudy}</p>}
        {progress.error && <p role="status" aria-live="polite" className={reader.feedback}>{progress.error}</p>}
        {progress.offlineStatus && progress.offlineStatus !== completionAction?.status && (
          <p role="status" aria-live="polite" className={reader.feedback}>{progress.offlineStatus}</p>
        )}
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
      {courseLang !== 'es' && (
        <p className={reader.kbdHint} data-academy-kbd-hint="true">
          Shortcuts: Left / Right Turn Page · Space Listen · R Replay · C Commute · ? Ask
        </p>
      )}
      {readerToolsHost && createPortal(<div className={reader.tools}>
        <details className={styles.disclosure}>
          <summary>{ui.readingSettings}</summary>
          <div
            role="toolbar"
            aria-label="Lesson Reading And Audio Controls"
            style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}
          >
            {/* 1-Tap 2-Color / 4-Color Deck Toggle */}
            <button
              type="button"
              onClick={handleToggleFourColorDeck}
              aria-pressed={fourColorDeck}
              aria-label={fourColorDeck ? 'Switch To 2-Color Deck' : 'Switch To 4-Color Deck'}
              style={{
                minHeight: 44,
                padding: '0 10px',
                borderRadius: 6,
                border: fourColorDeck ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.28)',
                background: fourColorDeck ? 'rgba(0, 212, 255, 0.18)' : 'rgba(6, 16, 31, 0.72)',
                color: fourColorDeck ? '#FFFFFF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 13 }}>
                {DECK_PREVIEW_SUITS.map((suit) => {
                  const pal = getSuitPalette(suit, fourColorDeck, false, colorBlindDeck);
                  return (
                    <span key={suit} style={{ color: pal.fg, fontWeight: 900 }}>
                      {pal.symbol}
                    </span>
                  );
                })}
              </span>
              <span>{fourColorDeck ? '4-Color Deck' : '2-Color Deck'}</span>
            </button>

            {/* Reading Font Size A- / A / A+ */}
            <div
              role="group"
              aria-label="Lesson Text Size"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
            >
              {FONT_SIZE_OPTIONS.map((opt) => {
                const active = prefs.fontSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectFontSize(opt.id)}
                    aria-pressed={active}
                    aria-label={opt.ariaLabel}
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      padding: '0 8px',
                      borderRadius: 6,
                      border: active ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
                      background: active ? 'rgba(0, 212, 255, 0.18)' : 'rgba(6, 16, 31, 0.72)',
                      color: active ? '#00D4FF' : '#CBD5E1',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleToggleReadingComfort}
              aria-pressed={readingComfort}
              style={{
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 6,
                border: readingComfort ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.28)',
                background: readingComfort ? 'rgba(0, 212, 255, 0.2)' : 'rgba(6, 16, 31, 0.72)',
                color: readingComfort ? '#FFFFFF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Eye size={14} aria-hidden="true" />
              <span>{readingComfort ? 'High-Contrast On' : 'High-Contrast'}</span>
            </button>

            {speechSupported && (
              <>
                {/* Each page has its own voice bar; this reads the whole finished lesson. */}
                {progress.completed && <button
                  type="button"
                  onClick={handleToggleSpeech}
                  aria-pressed={speaking}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: speaking ? '1px solid #4ADE80' : '1px solid rgba(0, 212, 255, 0.35)',
                    background: speaking ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                    color: speaking ? '#86EFAC' : '#E0F2FE',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {speaking ? <Square size={12} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
                  <span>{speaking ? ui.stopAudio : progress.completed ? ui.listenLesson : ui.listenPage}</span>
                </button>}
                {progress.completed && <button
                  type="button"
                  onClick={handleToggleAudioPlaylist}
                  aria-pressed={activePlaylistMode}
                  title="Hands-Free Course Audio Playlist: Auto-Advance And Read The Next Lesson Aloud"
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: activePlaylistMode
                      ? '1px solid #4ADE80'
                      : '1px solid rgba(56, 189, 248, 0.35)',
                    background: activePlaylistMode
                      ? 'rgba(74, 222, 128, 0.18)'
                      : 'rgba(6, 16, 31, 0.72)',
                    color: activePlaylistMode ? '#86EFAC' : '#BAE6FD',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Headphones size={14} aria-hidden="true" />
                  <span>{activePlaylistMode ? 'Course Audio Playlist: On' : 'Course Audio Playlist'}</span>
                </button>}
                <div
                  role="group"
                  aria-label="Audio Playback Speed"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  {SPEECH_SPEED_OPTIONS.map((opt) => {
                    const active = speechRate === opt.rate;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => handleSelectSpeechRate(opt.rate)}
                        aria-pressed={active}
                        aria-label={`Set narration playback speed to ${opt.label}`}
                        style={{
                          minHeight: 44,
                          padding: '0 9px',
                          borderRadius: 6,
                          border: active ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.25)',
                          background: active ? 'rgba(0, 212, 255, 0.18)' : 'rgba(6, 16, 31, 0.72)',
                          color: active ? '#00D4FF' : '#CBD5E1',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </details>

      {progress.completed && <>
      {lesson.workedExample && <AcademyWorkedExample key={lessonId} lessonId={lessonId} lang={courseLang}>
        <summary>{ui.workedExampleVideo}</summary>
        <p>{renderText(lesson.workedExample, 'worked-example')}</p>
      </AcademyWorkedExample>}
      <details className={styles.disclosure}>
        <summary>{ui.fullLessonText}</summary>
        <div className={styles.content}>
          {(lesson.sections || []).map((section, idx) => (
            <section key={idx} className={styles.content}>
              <h3>{section.heading}</h3>
              {(section.paragraphs || []).map((paragraph, paragraphIndex) => (
                <p key={paragraphIndex} style={{ margin: 0, fontSize: fontScale.body + fontBump, lineHeight: bodyLineHeight, color: secondaryTextColor }}>
                  <GlossaryText text={paragraph} maxHighlights={3}
                    renderText={(value) => renderTextWithCardPills(value, fourColorDeck, `full-p-${idx}-${paragraphIndex}`, colorBlindDeck)} />
                </p>
              ))}

          {Array.isArray(section.bullets) && section.bullets.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 7, fontSize: Math.max(13, fontScale.body - 0.5) + fontBump, lineHeight: bodyLineHeight, color: primaryTextColor }}>
              {section.bullets.map((b, bIdx) => (
                <li key={bIdx}>{renderTextWithCardPills(b, fourColorDeck, `bul-${idx}-${bIdx}`, colorBlindDeck)}</li>
              ))}
            </ul>
          )}

            </section>
          ))}
        </div>
      </details>
      <details className={styles.disclosure} onToggle={event => {
        if (event.currentTarget === event.target) setPracticeToolsOpen(event.currentTarget.open);
      }}>
        <summary>{ui.practiceTools}</summary>
        {practiceToolsOpen && <div aria-label={courseLang === 'es' ? 'Actividades De La Lección' : 'Lesson activities'} className={styles.content}>
          {practiceTools.has('first-hand') && <AcademyFirstHand {...deckPrefs} lang={courseLang} />}
          {(lesson.sections || []).filter(section => section.tableHighlight).map((section, index) =>
            <SvgOvalPokerTable key={index} lang={courseLang} {...buildTableHighlightProps(section.tableHighlight)} />)}
      {firstTableAction && firstTableDrill && (
        <Link className="sd-button" style={{ minHeight: 44 }} href={{ pathname: '/hub/training/academy/felt-lab',
          query: { drill: firstTableDrill.drill, lesson: lessonId,
            path: 'first-table' } }}>
          {courseLang === 'es' ? (firstTableDrill.drill === 'showdown' ? 'Juega Hasta Mostrar Tus Cartas' : 'Practica La Opción De La Ciega Grande') : firstTableDrill.label}
        </Link>
      )}
      {lessonHasFeltSpot(lessonId) && (
        <Link className="sd-button" style={{ minHeight: 44 }} href={{ pathname: '/hub/training/academy/felt-lab',
          query: { spot: lessonId } }}>
          {courseLang === 'es' ? 'Practica Esta Decisión En La Mesa' : 'Practice This Spot At The Table'}
        </Link>
      )}
      {/* Contextual Interactive Sandboxes Across All 20 Courses (5 Phases) */}
      {/* Focused beginner practice follows its lesson topic: the card, deal and
          action lessons, the chip, stack and format lessons, and the chart,
          opening, facing-raise and math lessons listed in beginnerPracticeLessons.mjs.
          Every other sandbox below is chosen by lessonPracticeTools.mjs. */}
      {lessonHasBeginnerPractice(lessonId) ? (
        <>
          <AcademyWidgetErrorBoundary label="Beginner Practice">
            <AcademyBeginnerPractice lessonId={lessonId} lang={courseLang} />
          </AcademyWidgetErrorBoundary>
          {practiceTools.has('deck-and-chips') && (
            <details className={styles.disclosure}>
              <summary>{courseLang === 'es' ? 'Opcional: explora las cartas y los valores de las fichas' : 'Optional: Explore More Cards And Chip Values'}</summary>
              <AcademyWidgetErrorBoundary label="Optional Deck And Chip Reference">
                <InlineDeckAndChipsExplorer lang={courseLang} />
              </AcademyWidgetErrorBoundary>
            </details>
          )}
        </>
      ) : null}
      {practiceTools.has('hand-rankings') && (
        <AcademyWidgetErrorBoundary label="Hand Rankings Explorer">
          <InlineHandRankingsExplorer lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('bet-sizing') && (
        <AcademyWidgetErrorBoundary label="Bet Sizing Simulator">
          <InlineBetSizingSimulator lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('position-range') && (
        <AcademyWidgetErrorBoundary label="Position Range Heat Strip">
          <InlinePositionRangeHeatStrip lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('table-talk') && (
        <AcademyWidgetErrorBoundary label="Table Talk Translator">
          <InlineTableTalkTranslator lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('verbal-action') && (
        <AcademyWidgetErrorBoundary label="Verbal Action Simulator">
          <InlineVerbalActionSimulator lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('etiquette') && (
        <AcademyWidgetErrorBoundary label="Etiquette Meter">
          <InlineEtiquetteMeter lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('first-casino') && (
        <AcademyWidgetErrorBoundary label="First Casino Walkthrough">
          <InlineFirstCasinoWalkthrough lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('matchup') && (
        <AcademyWidgetErrorBoundary label="Hand Matchup Visualizer">
          <InlineMatchupVisualizer lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('facing-raise') && (
        <AcademyWidgetErrorBoundary label="Facing Raise Matrix">
          <InlineFacingRaiseMatrix lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('pot-odds') && (
        <AcademyWidgetErrorBoundary label="Pot Odds Sandbox">
          <InlinePotOddsSandbox lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('board-texture') && (
        <AcademyWidgetErrorBoundary label="Board Texture Classifier">
          <InlineBoardTextureClassifier lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('turn-river-tree') && (
        <AcademyWidgetErrorBoundary label="Turn And River Decision Tree">
          <InlineTurnRiverDecisionTree lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('exploit') && (
        <AcademyWidgetErrorBoundary label="Player Exploit Sandbox">
          <InlineExploitAndPloWidget lang={courseLang} variant="exploit" />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('cash-vs-tournament-variance') && (
        <AcademyWidgetErrorBoundary label="Cash Vs Tournament Variance Simulator">
          <InlineVarianceSimulator lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('push-fold') && (
        <AcademyWidgetErrorBoundary label="Short-Stack Push/Fold And ICM Bubble Simulator">
          <InlineMttPushFoldWidget lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('final-table-range') && (
        <AcademyWidgetErrorBoundary label="Short-Handed Final Table Range Strip">
          <InlinePositionRangeHeatStrip lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('variance') && (
        <AcademyWidgetErrorBoundary label="Variance Simulator">
          <InlineVarianceSimulator lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('tilt-reset') && (
        <AcademyWidgetErrorBoundary label="Tilt Reset Timer">
          <InlineTiltResetTimer lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('playbook-tree') && (
        <AcademyWidgetErrorBoundary label="Street-By-Street Hold'Em Playbook Tree">
          <InlineTurnRiverDecisionTree lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('capstone-pot-odds') && (
        <AcademyWidgetErrorBoundary label="Capstone Pot Odds Sandbox">
          <InlinePotOddsSandbox lang={courseLang} />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('capstone-exploit') && (
        <AcademyWidgetErrorBoundary label="Capstone Exploit Matrix">
          <InlineExploitAndPloWidget lang={courseLang} variant="exploit" />
        </AcademyWidgetErrorBoundary>
      )}
      {practiceTools.has('first-session-card') && (
        <Link className="sd-button" style={{ minHeight: 44 }} href="/hub/training/academy/first-session-card"
          data-first-session-card-link="">
          {courseLang === 'es' ? 'Imprime tu guía para la primera sesión (en inglés)' : 'Print Your First Session Card'}
        </Link>
      )}
      {practiceTools.has('plo') && (
        <AcademyWidgetErrorBoundary label="Pot-Limit Omaha Sandbox">
          <InlineExploitAndPloWidget lang={courseLang} variant="plo" />
        </AcademyWidgetErrorBoundary>
      )}


        </div>}
      </details>
      </>}
      <details className={styles.disclosure}>
        <summary>{progress.completed ? ui.reviewTipsNotes : ui.myNotes}</summary>
        <div className={styles.content}>
      {progress.completed && <>
      {/* Myth-Buster + Beginner Trap + Pro Tip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12 }}>
        {lesson.mythBuster && (
          <div style={{ padding: 14, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(96, 165, 250, 0.1)', border: '1px solid rgba(96, 165, 250, 0.35)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#60A5FA', marginBottom: 6 }}>
              <Sparkles size={14} aria-hidden="true" /> {ui.mythBuster}
            </div>
            <div style={{ fontSize: 13 + fontOffset, color: primaryTextColor, lineHeight: bodyLineHeight, marginBottom: 6 }}>
              <strong>{ui.myth}</strong> &ldquo;{renderTextWithCardPills(lesson.mythBuster.myth, fourColorDeck, 'myth', colorBlindDeck)}&rdquo;
            </div>
            <div style={{ fontSize: 13 + fontOffset, color: secondaryTextColor, lineHeight: bodyLineHeight }}>
              <strong>{ui.truth}</strong> {renderTextWithCardPills(lesson.mythBuster.truth, fourColorDeck, 'truth', colorBlindDeck)}
            </div>
          </div>
        )}

        {lesson.beginnerTrap && (
          <div style={{ padding: 14, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.35)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#60A5FA', marginBottom: 6 }}>
                <AlertTriangle size={14} aria-hidden="true" /> {ui.beginnerTrap}
              </div>
              <div style={{ fontSize: 13 + fontOffset, color: primaryTextColor, lineHeight: bodyLineHeight }}>
                {renderTextWithCardPills(lesson.beginnerTrap, fourColorDeck, 'trap', colorBlindDeck)}
              </div>
            </div>
            <div>
              <button
                type="button"
                onClick={() => handleToggleBookmark('trap', lesson.beginnerTrap)}
                aria-pressed={trapSaved}
                style={{
                  minHeight: 44,
                  padding: '0 10px',
                  borderRadius: 6,
                  border: trapSaved ? '1px solid #4ADE80' : '1px solid rgba(56, 189, 248, 0.35)',
                  background: trapSaved ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                  color: trapSaved ? '#86EFAC' : '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {trapSaved ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
                <span>{trapSaved ? ui.savedStudySheet : ui.saveStudySheet}</span>
              </button>
            </div>
          </div>
        )}

        {lesson.proTip && (
          <div style={{ padding: 14, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(74, 222, 128, 0.1)', border: '1px solid rgba(74, 222, 128, 0.35)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#4ADE80', marginBottom: 6 }}>
                <Lightbulb size={14} aria-hidden="true" /> {ui.winningHabit}
              </div>
              <div style={{ fontSize: 13 + fontOffset, color: primaryTextColor, lineHeight: bodyLineHeight }}>
                {renderTextWithCardPills(lesson.proTip, fourColorDeck, 'protip', colorBlindDeck)}
              </div>
            </div>
            <div>
              <button
                type="button"
                onClick={() => handleToggleBookmark('proTip', lesson.proTip)}
                aria-pressed={proTipSaved}
                style={{
                  minHeight: 44,
                  padding: '0 10px',
                  borderRadius: 6,
                  border: proTipSaved ? '1px solid #4ADE80' : '1px solid rgba(74, 222, 128, 0.35)',
                  background: proTipSaved ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                  color: proTipSaved ? '#86EFAC' : '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {proTipSaved ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
                <span>{proTipSaved ? ui.savedStudySheet : ui.saveStudySheet}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Key Takeaways */}
      {Array.isArray(lesson.keyTakeaways) && lesson.keyTakeaways.length > 0 && (
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            background: readingComfort ? '#040D18' : 'rgba(255,255,255,0.03)',
            border: readingComfort ? '1px solid rgba(0, 212, 255, 0.35)' : '1px solid rgba(148,163,184,0.16)',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              {ui.keyTakeaways}
            </div>
            <button
              type="button"
              onClick={() => handleToggleBookmark('takeaway', lesson.keyTakeaways.join(' | '))}
              aria-pressed={takeawaySaved}
              style={{
                minHeight: 44,
                padding: '0 10px',
                borderRadius: 6,
                border: takeawaySaved ? '1px solid #4ADE80' : '1px solid rgba(0, 212, 255, 0.35)',
                background: takeawaySaved ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                color: takeawaySaved ? '#86EFAC' : '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {takeawaySaved ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
              <span>{takeawaySaved ? ui.savedStudySheet : ui.saveStudySheet}</span>
            </button>
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, fontSize: 13.5 + fontOffset, lineHeight: bodyLineHeight, color: primaryTextColor }}>
            {lesson.keyTakeaways.map((k, idx) => (
              <li key={idx}>{renderTextWithCardPills(k, fourColorDeck, `tk-${idx}`, colorBlindDeck)}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Interactive Lingo Chips */}
      {lingoItems.length > 0 && (
        <div style={{ padding: 14, borderRadius: 8, background: cardSurfaceBg, border: '1px solid rgba(148, 163, 184, 0.16)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#38BDF8', marginBottom: 8 }}>
            <BookOpen size={14} aria-hidden="true" /> TAP ANY LINGO WORD TO DECODE IT
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {lingoItems.map((item) => {
              const isSelected = activeLingo?.slug === item.slug;
              return (
                <button
                  key={item.slug}
                  type="button"
                  aria-expanded={isSelected}
                  onClick={() => setActiveLingo(isSelected ? null : item)}
                  style={{
                    minHeight: 44,
                    padding: '6px 12px',
                    borderRadius: 6,
                    border: isSelected ? '1px solid #38BDF8' : '1px solid rgba(56, 189, 248, 0.3)',
                    background: isSelected ? 'rgba(56, 189, 248, 0.18)' : 'rgba(56, 189, 248, 0.06)',
                    color: '#BAE6FD',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {item.term}
                </button>
              );
            })}
          </div>
          {activeLingo && (
            <div style={{ marginTop: 10, padding: 12, borderRadius: 8, background: '#040D18', border: '1px solid rgba(56, 189, 248, 0.25)', fontSize: 13 + fontOffset, lineHeight: bodyLineHeight }}>
              <strong style={{ color: '#38BDF8' }}>{activeLingo.term}</strong> ({activeLingo.category}):{' '}
              <span style={{ color: primaryTextColor }}><AcademyCopy text={activeLingo.shortDef} /></span>
              {activeLingo.example && (
                <div style={{ marginTop: 4, color: readingComfort ? '#E2E8F0' : '#94A3B8' }}>
                  <em>Example:</em> {renderTextWithCardPills(activeLingo.example, fourColorDeck, `chip-${activeLingo.slug}`, colorBlindDeck)}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      </>}
      {/* Personal 1-Sentence Lesson Takeaway Scratchpad */}
      <section
        aria-label="My 1-Sentence Lesson Takeaway"
        style={{
          padding: 16,
          borderRadius: 8,
          background: readingComfort ? '#040D18' : '#06101F',
          border: '1px solid rgba(0, 212, 255, 0.28)',
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            <PenLine size={14} aria-hidden="true" />
            <span>My 1-Sentence Lesson Takeaway</span>
          </div>
          {(noteSavedNotice || (savedLessonNote && savedLessonNote.text === noteDraft.trim())) && (
            <span
              role="status"
              aria-live="polite"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 8px',
                borderRadius: 4,
                background: 'rgba(74, 222, 128, 0.14)',
                border: '1px solid rgba(74, 222, 128, 0.35)',
                color: '#86EFAC',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <CheckCircle2 size={13} aria-hidden="true" />
              <span>Saved To My Study Notes</span>
            </span>
          )}
        </div>

        <label htmlFor={`sp-lesson-note-${lessonId}`} style={{ fontSize: 13 + fontOffset, color: secondaryTextColor, lineHeight: bodyLineHeight }}>
          Summarize Your Main Lesson Rule In 1 Clear Sentence So It Shows Up Inside Your Pocket Cheat Sheet Notes.
        </label>

        <textarea
          id={`sp-lesson-note-${lessonId}`}
          rows={2}
          maxLength={280}
          value={noteDraft}
          onChange={(e) => {
            setNoteDraft(e.target.value);
            if (noteSavedNotice) setNoteSavedNotice(false);
          }}
          placeholder="Example: Open Tight From UTG And Widen Aggressively On The Button..."
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '10px 12px',
            borderRadius: 6,
            background: '#040D18',
            border: '1px solid rgba(56, 189, 248, 0.32)',
            color: '#F8FAFC',
            fontSize: Math.max(16, 13.5 + fontOffset),
            lineHeight: 1.5,
            fontFamily: 'inherit',
            resize: 'vertical',
          }}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              onClick={handleSaveLessonNote}
              disabled={!noteDraft.trim()}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: noteDraft.trim() ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.22)',
                background: noteDraft.trim() ? 'rgba(0, 212, 255, 0.18)' : 'rgba(15, 23, 42, 0.5)',
                color: noteDraft.trim() ? '#00D4FF' : '#94A3B8',
                fontSize: 12.5,
                fontWeight: 800,
                cursor: noteDraft.trim() ? 'pointer' : 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Save size={14} aria-hidden="true" />
              <span>{savedLessonNote ? 'Update Takeaway' : 'Save Takeaway'}</span>
            </button>

            {savedLessonNote && (
              <button
                type="button"
                onClick={handleDeleteLessonNote}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(248, 113, 113, 0.35)',
                  background: 'rgba(248, 113, 113, 0.12)',
                  color: '#FCA5A5',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Delete Note</span>
              </button>
            )}
          </div>

          <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
            {noteDraft.length} / 280
          </span>
        </div>
      </section>
        </div>
      </details>
      </div>, readerToolsHost)}
    </article>
  );
}
