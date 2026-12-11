// The Course Menu's reader tools for one lesson: Reading & Audio Settings,
// Practice Tools, the lesson glossary, the review tips and My Notes. Split
// out of LessonCanvas on 2026-12-11 so they load after the page: they render
// only into the Course Menu (a portal LessonCanvas fills once the menu host
// exists, never on the server), so the course page's first script no longer
// carries them. `t` is the reader state and handlers LessonCanvas owns.
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  Eye,
  Headphones,
  Lightbulb,
  PenLine,
  Save,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import AcademyCopy from './AcademyCopy';
import InlineLingoHighlighter from './InlineLingoHighlighter';
import AcademyWidgetErrorBoundary from './AcademyWidgetErrorBoundary';
import styles from './AcademyLesson.module.css';
import reader from './LessonReader.module.css';
import { getSuitPalette } from '../../../lib/academy/academyPrefs';

// Both tools are reached only through the menu once the lesson is complete.
const AcademyWorkedExample = dynamic(() => import('./AcademyWorkedExample'));
const AcademyFirstHand = dynamic(() => import('./AcademyFirstHand'));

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


const AcademyBeginnerPractice = dynamic(() => import('./AcademyBeginnerPractice'), {
  ssr: false,
  loading: () => <p role="status" style={{ margin: 0, color: '#bdd0e2' }}>Preparing Your Practice…</p>,
});

import { lessonHasFeltSpot } from './labs/feltLabSpotLessons';
import { lessonHasBeginnerPractice } from './beginnerPracticeLessons.mjs';

const DECK_PREVIEW_SUITS = ['♠', '♥', '♦', '♣'];

const FONT_SIZE_OPTIONS = [
  { id: 'sm', label: 'A-', ariaLabel: 'Small Lesson Text Size' },
  { id: 'md', label: 'A', ariaLabel: 'Default Lesson Text Size' },
  { id: 'lg', label: 'A+', ariaLabel: 'Large Lesson Text Size' },
  { id: 'xl', label: 'A++', ariaLabel: 'Extra Large Lesson Text Size' },
];

const SPEECH_SPEED_OPTIONS = [
  { rate: 0.75, label: '0.75x' },
  { rate: 1, label: '1.0x' },
  { rate: 1.25, label: '1.25x' },
  { rate: 1.5, label: '1.5x' },
];

export default function LessonReaderTools({ t }) {
  const {
    activeLingo, activePlaylistMode, bodyLineHeight, cardSurfaceBg, colorBlindDeck, courseLang, deckPrefs, firstTableAction, firstTableDrill, fontBump, fontOffset, fontScale, fourColorDeck, handleDeleteLessonNote, handleSaveLessonNote, handleSelectFontSize, handleSelectSpeechRate, handleToggleAudioPlaylist, handleToggleBookmark, handleToggleFourColorDeck, handleToggleReadingComfort, handleToggleSpeech, lesson, lessonId, lingoItems, noteDraft, noteSavedNotice, practiceTools, practiceToolsOpen, prefs, primaryTextColor, proTipSaved, progress, readingComfort, renderText, savedLessonNote, secondaryTextColor, setActiveLingo, setNoteDraft, setNoteSavedNotice, setPracticeToolsOpen, speaking, speechRate, speechSupported, takeawaySaved, trapSaved, ui,
    renderTextWithCardPills, buildTableHighlightProps,
  } = t;
  return (
      <div className={reader.tools}>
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
                  <InlineLingoHighlighter text={paragraph} maxHighlights={3}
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
      </div>
  );
}
