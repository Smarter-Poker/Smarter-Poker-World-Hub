import { topicForLessonId } from '../lessonRegistry.mjs';
import { LESSON_HEADLINES_ES } from './lessonHeadlines.es.mjs';

// Small navigation labels only. The five volumes of lesson prose and the
// server's graded question banks stay outside the navigation bundles.
const COURSE_TITLES = {
  'course-1-1': 'Cartas, Ciegas Y Tu Primera Mano', 'course-1-2': '¿Qué Mano Gana?',
  'course-1-3': 'Fichas, Subidas Y All-In', 'course-1-4': 'Tu Posición En La Mesa',
  'course-2-1': 'Palabras Que Escucharás', 'course-2-2': 'Cómo Actuar En Tu Turno En Vivo',
  'course-2-3': 'Buenos Modales En La Mesa', 'course-2-4': 'Tu Primera Partida En Vivo',
  'course-3-1': 'Elige Tus Cartas Iniciales', 'course-3-2': 'Cuando Eres El Primero En Subir',
  'course-3-3': 'Cuando Alguien Sube', 'course-3-4': 'Proyectos Y El Precio De Igualar',
  'course-4-1': 'Lee El Flop', 'course-4-2': 'Apuestas Después Del Flop',
  'course-4-3': 'Cuándo Apostar, Pasar O Retirarte', 'course-4-4': 'El Turn, Los Faroles Y El River',
  'course-5-1': 'Observa A Tus Rivales', 'course-5-2': 'Practica Decisiones De Torneo',
  'course-5-3': 'Maneja Tu Presupuesto Y Tu Concentración', 'course-5-4': 'Revisa Manos Y Juega Tu Primera Sesión',
};

const PHASE_TITLES = {
  'phase-1': 'Los Fundamentos', 'phase-2': 'Vocabulario, Reglas Y Etiqueta',
  'phase-3': 'Estrategia Preflop Y Matemáticas Básicas', 'phase-4': 'El Juego Después Del Flop',
  'phase-5': 'Ponlo Todo En Práctica',
};
const PHASE_EXAMS = {
  'phase-1': 'Examen De Reglas Y Mecánica Del Juego', 'phase-2': 'Examen De Reglas Y Etiqueta En El Casino',
  'phase-3': 'Examen De Estrategia Preflop Y Matemáticas', 'phase-4': 'Examen De Juego Del Flop Al River',
  'phase-5': 'Examen De Estrategia Y Mentalidad',
};

export function academyNavigationTitle(lang, id, fallback) {
  if (lang !== 'es') return fallback;
  return COURSE_TITLES[id] || PHASE_TITLES[id] || LESSON_HEADLINES_ES[topicForLessonId(id)] || fallback;
}

export function academyAssessmentTitle(lang, type, targetId, fallback) {
  if (lang !== 'es') return fallback;
  if (type === 'placement') return 'Diagnóstico Inicial De 60 Segundos';
  if (type === 'warmup') return 'Repaso De Errores En Dos Minutos';
  if (type === 'capstone') return 'Examen Final De Graduación Del Día 30';
  if (type === 'phase_exam') return PHASE_EXAMS[targetId] || fallback;
  const course = COURSE_TITLES[targetId];
  if (!course) return fallback;
  const number = targetId.slice(7).replace('-', '.');
  if (type === 'course_testout') return `Prueba De Nivel Del Curso ${number}: ${course}`;
  if (type === 'course_quiz') return `Cuestionario Del Curso ${number}: ${course}`;
  return fallback;
}
