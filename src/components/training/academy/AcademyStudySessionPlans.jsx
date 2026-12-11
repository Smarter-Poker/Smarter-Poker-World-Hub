import Link from 'next/link';
import { Play, Target, Zap } from 'lucide-react';
import { academyNavigationTitle } from '../../../content/academy/es/navigation.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const ES_NAMES = {
  'Rules & Mechanics': 'Reglas y mecánica del juego',
  'Lingo & Etiquette': 'Vocabulario y etiqueta',
  'Preflop & Math': 'Preflop y matemáticas',
  'Postflop Tactics': 'Tácticas después del flop',
  'Exploits & Mindset': 'Adaptación a los rivales y mentalidad',
  'Showdown Judge Lab': 'Decide qué mano gana',
  'Table Flow Simulator Lab': 'Sigue el turno en la mesa',
  'Position Radar Lab': 'Reconoce la posición',
  'Lingo Decoder Lab': 'Interpreta el vocabulario de la mesa',
  'TDA Floor Ruling Lab': 'Resuelve situaciones con el director de sala',
  'Chip Stack Speed Lab': 'Cuenta las fichas',
  'Hand Matrix Tier Lab': 'Clasifica las manos iniciales',
  'Board Texture Action Lab': 'Elige una acción según las cartas comunes',
  '3-Street Villain Story Lab': 'Sigue las acciones del rival en tres calles',
  'The Felt Lab 6-Max Table': 'Mesa de práctica de seis jugadores',
  'Hand Rank Battle Lab': 'Compara la fuerza de las manos',
  'TDA Floor Rulings & Verbal Rehearsal Lab': 'Practica decisiones de sala y anuncios en voz alta',
  'Outs & Pot Odds Speed Lab': 'Calcula las cartas que te ayudan y el precio de igualar',
  'Postflop Board & Sizing Lab': 'Lee las cartas comunes y elige cuánto apostar',
  'The Felt Lab 6-Max Practice Table': 'Mesa de práctica de seis jugadores',
};

export default function AcademyStudySessionPlans({ courseLang, weakestWarmupOpen, smartSessionOpen, onCloseWarmup, onCloseSession,
  weakestSpotPlan, weakestPillar, dueWarmupCount, signedIn, pathname, nextLesson, reviewTopics }) {
  const es = courseLang === 'es';
  const t = (english, spanish) => es ? spanish : english;
  const name = (label) => es ? ES_NAMES[label] || label : label;
  const due = dueWarmupCount === 1 ? '1 repaso pendiente' : dueWarmupCount + ' repasos pendientes';
  const tags = weakestSpotPlan.uniqueVaultTags;
  const topics = reviewTopics.length ? reviewTopics.join(' · ') : String(tags.length);
  const tagSummary = es ? ' · Temas por repasar: ' + topics : ' · Active Leak Tags: ' + tags.join(', ');
  const tagPriority = es ? 'Temas prioritarios: ' + topics : 'Priority Tags: ' + tags.join(' · ');
  const spanishLaunch = weakestSpotPlan.primaryLaunch.isAnchor ? 'Completa ' + due : 'Abrir práctica: ' + name(weakestSpotPlan.lowestLab.label);
  const launch = t(weakestSpotPlan.primaryLaunch.label, spanishLaunch);
  return <>
    {/* Adaptive 3-Minute Weakest-Spot Warmup Diagnostic Panel */}
    {weakestWarmupOpen && (
      <section
        aria-label={t("3-Minute Weakest-Spot Warmup", "Calentamiento de tres minutos")}
        style={{
          padding: 18,
          borderRadius: 8,
          background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.14) 0%, rgba(11, 18, 32, 0.96) 65%)',
          border: '1px solid rgba(0, 212, 255, 0.45)',
          display: 'grid',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'grid', gap: 3 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Target size={16} color="#00D4FF" aria-hidden="true" />
              <strong style={{ fontSize: 15.5, color: '#F8FAFC' }}>
                {t("3-Min Weakest-Spot Warmup Diagnostic", "Calentamiento de tres minutos para reforzar tu punto débil")}
              </strong>
            </div>
            <span style={{ fontSize: 12.5, color: '#CBD5E1' }}>
              {t("Weakest Pillar:", "Área en la que necesitas más práctica:")} <strong style={{ color: '#00D4FF' }}>{name(weakestSpotPlan.weakestPillar.name)} ({weakestSpotPlan.weakestPillar.scorePct}%)</strong>
              {tags.length > 0
                ? tagSummary
                : t(' · Zero Active Leak Tags Yet', ' · Aún no tienes temas pendientes')}
              {weakestSpotPlan.lowestLab.accuracyPct !== null
                ? `${t(' · Lowest Lab: ', ' · Práctica con menor puntuación: ')}${name(weakestSpotPlan.lowestLab.label)} (${weakestSpotPlan.lowestLab.accuracyPct}%)`
                : `${t(' · Target Lab: ', ' · Práctica recomendada: ')}${name(weakestSpotPlan.lowestLab.label)}`}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {weakestSpotPlan.primaryLaunch.isAnchor ? (
              <a
                href={weakestSpotPlan.primaryLaunch.href}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  background: '#00D4FF',
                  color: '#06101F',
                  fontSize: 12.5,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Play size={14} aria-hidden="true" />
                <span>{launch}</span>
              </a>
            ) : (
              <Link
                href={weakestSpotPlan.primaryLaunch.href}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  background: '#00D4FF',
                  color: '#06101F',
                  fontSize: 12.5,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Play size={14} aria-hidden="true" />
                <span>{launch}</span>
              </Link>
            )}

            <button
              type="button"
              onClick={onCloseWarmup}
              style={{
                minHeight: 44,
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid rgba(148,163,184,0.32)',
                background: 'transparent',
                color: '#94A3B8',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {t("Close", "Cerrar")}
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 10 }}>
          <a
            href={signedIn && dueWarmupCount > 0 ? '#mistake-vault' : `${pathname}?tab=practice#daily-hand-of-the-day`}
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(6, 12, 24, 0.82)',
              border: '1px solid rgba(56, 189, 248, 0.34)',
              color: '#E0F2FE',
              textDecoration: 'none',
              display: 'grid',
              gap: 4,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>
              {t("MIN 1 · MISTAKE VAULT FOCUS", "MIN 1 · REPASA TUS ERRORES")}
            </span>
            <strong style={{ fontSize: 13.5 }}>
              {signedIn && dueWarmupCount > 0
                ? (es ? 'Completa ' + due : `Drill ${countLabel(dueWarmupCount, 'Due Mistake Card')}`)
                : t('Warm Up On Daily Academy Hand', 'Practica con la mano del día')}
            </strong>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              {tags.length > 0
                ? tagPriority
                : t('Lock In Active Recall Before Drifting Into Autopilot', 'Intenta resolver la mano de memoria antes de consultar la respuesta')}
            </span>
          </a>

          <Link
            href={weakestSpotPlan.lowestLab.href}
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(6, 12, 24, 0.82)',
              border: '1px solid rgba(0, 212, 255, 0.38)',
              color: '#E0F2FE',
              textDecoration: 'none',
              display: 'grid',
              gap: 4,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF' }}>
              {t("MIN 2 · LOWEST-SCORING LAB", "MIN 2 · PRACTICA EL EJERCICIO CON MENOR PUNTUACIÓN")}
              {weakestSpotPlan.lowestLab.accuracyPct !== null
                ? ` (${weakestSpotPlan.lowestLab.accuracyPct}%)`
                : ''}
            </span>
            <strong style={{ fontSize: 13.5 }}>{name(weakestSpotPlan.lowestLab.label)}</strong>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              {t("Run 5 Fast Reps To Raise Your Weakest Unlocked Lab", "Haz cinco repeticiones del ejercicio en el que más te cuesta acertar")}
            </span>
          </Link>

          <Link
            href={weakestSpotPlan.reviewLessonHref}
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(6, 12, 24, 0.82)',
              border: '1px solid rgba(74, 222, 128, 0.36)',
              color: '#DCFCE7',
              textDecoration: 'none',
              display: 'grid',
              gap: 4,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80' }}>
              {t("MIN 3 · WEAKEST PILLAR REVIEW", "MIN 3 · REPASA EL ÁREA QUE MÁS TE CUESTA")} ({weakestSpotPlan.weakestPillar.scorePct}%)
            </span>
            <strong style={{ fontSize: 13.5 }}>{academyNavigationTitle(courseLang, weakestSpotPlan.reviewLesson.id, weakestSpotPlan.reviewLesson.title)}</strong>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              {t("Close Your Biggest Gap In", "Refuerza tus conocimientos sobre")} {name(weakestSpotPlan.weakestPillar.name)}
            </span>
          </Link>
        </div>
      </section>
    )}

    {/* 3-Step Smart 5-Minute Autopilot Session Queue */}
    {smartSessionOpen && (
      <section
        aria-label={t("Today's 5-Minute Smart Study Session", "Sesión de estudio de cinco minutos")}
        style={{
          padding: 18,
          borderRadius: 8,
          background: 'linear-gradient(135deg, rgba(74, 222, 128, 0.12) 0%, rgba(11, 18, 32, 0.96) 65%)',
          border: '1px solid rgba(74, 222, 128, 0.42)',
          display: 'grid',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Zap size={16} color="#4ADE80" aria-hidden="true" />
            <strong style={{ fontSize: 15, color: '#F8FAFC' }}>
              {t("Your Personalized 5-Minute Smart Session Queue", "Tu sesión de estudio de cinco minutos")}
            </strong>
          </div>
          <button
            type="button"
            onClick={onCloseSession}
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '4px 10px',
              borderRadius: 6,
              border: '1px solid rgba(148,163,184,0.3)',
              background: 'transparent',
              color: '#94A3B8',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {t("Close", "Cerrar")}
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 10 }}>
          <a
            href={signedIn && dueWarmupCount > 0 ? '#mistake-vault' : `${pathname}?tab=practice#daily-hand-of-the-day`}
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(6, 12, 24, 0.78)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              color: '#E0F2FE',
              textDecoration: 'none',
              display: 'grid',
              gap: 4,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>{t("STEP 1 · 1 MIN WARM-UP", "PASO 1 · 1 MIN PARA CALENTAR")}</span>
            <strong style={{ fontSize: 13.5 }}>
              {signedIn && dueWarmupCount > 0
                ? (es ? 'Completa ' + due : `Clear ${countLabel(dueWarmupCount, 'Due Mistake Vault Spot')}`)
                : t("Solve Today's Daily Hand Of The Day", 'Resuelve la mano del día')}
            </strong>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>{t("Sharpen Active Recall Before New Material", "Intenta recordar lo aprendido antes de estudiar algo nuevo")}</span>
          </a>

          <Link
            href={weakestPillar.href}
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(6, 12, 24, 0.78)',
              border: '1px solid rgba(56, 189, 248, 0.36)',
              color: '#E0F2FE',
              textDecoration: 'none',
              display: 'grid',
              gap: 4,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>
              {t("STEP 2 · 2 MIN WEAKEST PILLAR", "PASO 2 · 2 MIN PARA REFORZAR UN ÁREA")} ({weakestPillar.scorePct}%)
            </span>
            <strong style={{ fontSize: 13.5 }}>{name(weakestPillar.label)}</strong>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              {t("Targeted Drill For", "Ejercicio para reforzar")} {name(weakestPillar.name)}
            </span>
          </Link>

          <Link
            href={`/hub/training/academy/${nextLesson.phaseId}/${nextLesson.courseId}?lesson=${nextLesson.id}`}
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(6, 12, 24, 0.78)',
              border: '1px solid rgba(74, 222, 128, 0.36)',
              color: '#DCFCE7',
              textDecoration: 'none',
              display: 'grid',
              gap: 4,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80' }}>{t("STEP 3 · 2 MIN MICRO-LESSON", "PASO 3 · 2 MIN PARA UNA LECCIÓN BREVE")}</span>
            <strong style={{ fontSize: 13.5 }}>{academyNavigationTitle(courseLang, nextLesson.id, nextLesson.title)}</strong>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>{t("Advance Your 30-Day Journey Streak", "Continúa tu plan de estudio de 30 días")}</span>
          </Link>
        </div>
      </section>
    )}
  </>;
}
