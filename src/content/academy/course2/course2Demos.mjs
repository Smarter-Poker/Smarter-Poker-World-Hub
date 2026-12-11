/**
 * COURSE 2 DEMONSTRATION VIDEOS
 * ===========================================================================
 * Twenty short demonstrations, one per Course 2 lesson, each opening on the
 * first reader page of the section it demonstrates. Each carries an English
 * narration (Kokoro-82M, voice af_heart) that speaks its English captions word
 * for word, so the player offers the sound control. The files live in
 * public/academy/course2/<slug>.{mp4,webp,vtt,es.vtt,transcript.json}; their
 * scripts and captions are in scripts/academy-video/course2DemoScripts.mjs and
 * scripts/academy-video/renderCourse2Demos.mjs renders them.
 *
 * This module is imported by the reader (lessonReaderPages.mjs), so it holds
 * only what the reader needs: no scripts, no captions.
 * ===========================================================================
 */

import { COURSE2_DEMO_REVISIONS } from './course2DemoRevisions.mjs';

export const COURSE2_DEMO_BASE = '/academy/course2';

// Before a demonstration's first recorded render it has no revision yet.
const UNRECORDED = '20261209';

const demo = (slug, lessonId, section, seconds, en, es) =>
  Object.freeze({ slug, lessonId, section, seconds, title: Object.freeze({ en, es }) });

export const COURSE2_DEMOS = Object.freeze([
  demo('c2-bankroll-buy-ins', 'lesson-c2-a-1', 2, 32, 'Bankroll In Buy-Ins And Risk Of Ruin', 'Bankroll En Buy-Ins Y Riesgo De Ruina'),
  demo('c2-shot-budget', 'lesson-c2-a-2', 2, 24, 'Plan A Shot And The Way Back Down', 'Planea Un Intento Y Cómo Volver A Bajar'),
  demo('c2-win-rate-range', 'lesson-c2-a-3', 2, 25, 'Win Rate Per Hour, Per 100 Hands And Its Range', 'Ganancia Por Hora, Por 100 Manos Y Su Rango'),
  demo('c2-rake-per-100', 'lesson-c2-a-4', 2, 30, 'What The Rake Takes Per 100 Hands', 'Lo Que Se Lleva El Rake Cada 100 Manos'),
  demo('c2-seat-selection', 'lesson-c2-a-5', 2, 19, 'Choose The Seat Behind The Loose Player', 'Elige El Asiento Detrás Del Jugador Flojo'),
  demo('c2-narrow-range', 'lesson-c2-b-1', 3, 22, 'Narrow A Range From 88 Combos To 27', 'Reduce Un Rango De 88 Combos A 27'),
  demo('c2-blockers', 'lesson-c2-b-2', 2, 25, 'Count Combos And See Blockers Work', 'Cuenta Combos Y Mira Cómo Bloquean'),
  demo('c2-betting-patterns', 'lesson-c2-b-3', 2, 16, 'Read Bet Sizes Before Timing', 'Lee Los Tamaños De Apuesta Antes Que El Tiempo'),
  demo('c2-stat-sample-size', 'lesson-c2-b-4', 2, 30, 'How Many Hands A Stat Needs', 'Cuántas Manos Necesita Una Estadística'),
  demo('c2-isolate-recreational', 'lesson-c2-b-5', 2, 18, 'Isolate A Recreational Player', 'Aísla A Un Jugador Recreativo'),
  demo('c2-tournament-stages', 'lesson-c2-c-1', 3, 25, 'Stacks In Big Blinds At Each Tournament Stage', 'Stacks En Ciegas Grandes En Cada Fase Del Torneo'),
  demo('c2-icm-who-covers', 'lesson-c2-c-2', 2, 25, 'ICM: Who Can Bust You Changes The Call', 'ICM: Quién Puede Eliminarte Cambia El Call'),
  demo('c2-satellite-bounty', 'lesson-c2-c-3', 1, 21, 'Satellite Folds And Bounty Calls', 'Folds De Satélite Y Calls Con Recompensa'),
  demo('c2-plo-starting-hands', 'lesson-c2-c-4', 3, 26, 'Choose Pot-Limit Omaha Starting Hands', 'Elige Manos Iniciales De Pot-Limit Omaha'),
  demo('c2-pot-sized-raise', 'lesson-c2-c-5', 1, 31, 'Count A Pot-Sized Raise And A Wrap', 'Cuenta Una Subida Al Bote Y Un Wrap'),
  demo('c2-tilt-reset-plan', 'lesson-c2-d-1', 2, 20, 'Run Your Tilt Reset Plan', 'Aplica Tu Plan Contra El Tilt'),
  demo('c2-session-plan', 'lesson-c2-d-2', 2, 20, 'Plan A Session Before You Sit', 'Planea La Sesión Antes De Sentarte'),
  demo('c2-weekly-study', 'lesson-c2-d-3', 1, 16, 'A Weekly Study Routine In Four Blocks', 'Una Rutina Semanal De Estudio En Cuatro Bloques'),
  demo('c2-hand-review-routine', 'lesson-c2-d-4', 2, 19, 'Review A Hand In Five Steps', 'Revisa Una Mano En Cinco Pasos'),
  demo('c2-process-goals', 'lesson-c2-d-5', 2, 24, 'Process Goals And Responsible Play', 'Metas De Proceso Y Juego Responsable'),
]);

const BY_LESSON = new Map(COURSE2_DEMOS.map((entry) => [entry.lessonId, entry]));

export function course2DemoForLesson(lessonId) {
  return (typeof lessonId === 'string' && BY_LESSON.get(lessonId)) || null;
}

/**
 * Every served file of one demonstration, same-origin paths, each requested
 * under the demonstration's render revision (course2DemoRevisions.mjs,
 * written by renderCourse2Demos.mjs): a re-render always gets new URLs, so no
 * browser, offline pack or CDN keeps serving the older recording.
 */
export function course2DemoFiles(slug) {
  const base = `${COURSE2_DEMO_BASE}/${slug}`;
  const v = `?v=${COURSE2_DEMO_REVISIONS[slug] || UNRECORDED}`;
  return {
    video: `${base}.mp4${v}`,
    poster: `${base}.webp${v}`,
    captions: { en: `${base}.vtt${v}`, es: `${base}.es.vtt${v}` },
    transcript: `${base}.transcript.json${v}`,
  };
}

/** The player descriptor the reader page carries. */
export function course2DemoMedia(entry) {
  if (!entry) return null;
  const files = course2DemoFiles(entry.slug);
  return {
    id: 'course2:' + entry.slug,
    kind: 'course2-demo',
    title: entry.title,
    seconds: entry.seconds,
    src: files.video,
    poster: files.poster,
    captions: files.captions,
    transcriptUrl: files.transcript,
  };
}
