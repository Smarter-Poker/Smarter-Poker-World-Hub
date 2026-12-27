import { reviewedGameId, trainingTruthClassificationForGame } from '../../lib/training/trainingReviewCoverage.mjs';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { ArrowLeft, Play } from 'lucide-react';
import SEOHead from '../seo/SEOHead';
import SmarterConversionCta from '../seo/SmarterConversionCta';
import PublicDiscoverySection from '../seo/PublicDiscoverySection';
import TrainingGameArt from './TrainingGameArt';
import TrainingImageHeader from './TrainingImageHeader';
import { getGameById, CATEGORIES } from '../../data/TRAINING_LIBRARY';
import { GAME_CONFIGS } from '../../config/gameConfigs';
import { discoveryPageFor } from '../../lib/seo/sitewideDiscoveryPages.mjs';
import { hubProductSchema } from '../../lib/seo/hubPageSchema';
import s from '../../styles/training/training-play.module.css';

const toTitle = (value) => String(value || '')
  .split(/(\s+|-)/)
  .map((part) => (/^[a-z]/.test(part) ? part[0].toUpperCase() + part.slice(1) : part))
  .join('');

/**
 * A Training game entry page under #SMARTERDESIGN: Back row above the image
 * header, then one steel-rimmed briefing panel (what the game trains, its
 * table format, stack depth and difficulty from the game catalog) with the
 * cobalt Play action, and a short how-it-works panel.
 */
export default function TrainingGameEntry({
  title: entryTitle,
  description: entryDescription,
  gameId,
  gameHref,
  allowAutoRedirect = false,
  canonical,
  indexable = true,
  jsonLd,
}) {
  const router = useRouter();
  const hrefGameId = String(gameHref || '').match(/\/arena\/([^?/]+)/)?.[1];
  const playable = reviewedGameId(hrefGameId);
  const [navigationFailed, setNavigationFailed] = useState(false);
  useEffect(() => {
    if (!playable) {
      void router.replace('/hub/training');
      return undefined;
    }
    if (!allowAutoRedirect || !router.isReady || router.query.autoRedirect !== '1') return undefined;
    let active = true;
    router.replace(gameHref).catch(() => {
      if (active) setNavigationFailed(true);
    });
    return () => { active = false; };
  }, [allowAutoRedirect, gameHref, router, playable]);

  // Click anywhere on the briefing (outside its own controls) opens the game.
  const handleCardClick = (event) => {
    if (event.target?.closest?.('a, button, input, select, textarea, [role="button"]')) return;
    router.push(gameHref).catch(() => setNavigationFailed(true));
  };

  // Each entry page has its own header art keyed by its route.
  // Public entry pages stay indexable. A missing review packet still keeps
  // the briefing off the table, but crawlers must not receive an empty shell.
  const slug = 'training-' + String(router.pathname || '').split('/').pop();
  const resolvedPath = canonical
    || (router.pathname && !String(router.pathname).includes('[') ? router.pathname : null);
  const discovery = discoveryPageFor(resolvedPath);
  const game = getGameById(gameId) || getGameById(hrefGameId) || null;
  const config = GAME_CONFIGS[gameId] || GAME_CONFIGS[hrefGameId] || null;
  const category = game ? Object.values(CATEGORIES).find((c) => c.id === String(game.category).toLowerCase()) : null;
  const difficulty = Math.max(0, Math.min(5, Number(game?.difficulty) || 0));
  const title = discovery?.title || entryTitle;
  const description = discovery?.description
    || (hrefGameId === 'adv-006' ? 'Calculate Break Even Equity And Call EV For River Bets With Stated Odds.' : entryDescription);
  const seoMetaDescription =
    typeof description === 'string' && description.trim().length >= 110
      ? description.trim()
      : `${title} On Smarter.Poker. ${description || ''} Free To Open. No Buy-In Necessary.`.trim();
  const resolvedJsonLd = jsonLd || (indexable && resolvedPath
    ? {
        '@context': 'https://schema.org',
        '@graph': hubProductSchema({
          path: resolvedPath,
          name: title,
          description: seoMetaDescription,
          trail: discovery?.trail || [['Hub', '/hub'], ['Training', '/hub/training'], [title, resolvedPath]],
          faqs: discovery?.faqs || null,
        }),
      }
    : undefined);

  if (!playable) {
    return (
      <>
        <SEOHead
          title={title}
          description={seoMetaDescription}
          canonical={resolvedPath}
          noindex={!indexable}
          jsonLd={indexable ? (jsonLd || resolvedJsonLd) : undefined}
        />
        {discovery ? <PublicDiscoverySection page={discovery} /> : null}
      </>
    );
  }
  const truthClassification = trainingTruthClassificationForGame(hrefGameId || gameId);
  const facts = [
    ...(game?.isCatalogExercise || game?.category === 'PSYCHOLOGY' || ['adv-002', 'adv-006', 'adv-013'].includes(hrefGameId) ? [] : [
      config?.format && { label: 'Table Format', value: config.format },
      config?.stackDepth && { label: 'Stack Depth', value: config.stackDepth.replace(/BB/g, ' BB') },
    ]),
    { label: 'Content Basis', value: truthClassification.label, truthCode: truthClassification.code },
  ].filter(Boolean);

  return (
    <>
      <SEOHead title={title} description={seoMetaDescription} canonical={resolvedPath} noindex={!indexable} jsonLd={indexable ? (jsonLd || resolvedJsonLd) : undefined} />
      <div className={s.shell}>
        <main className={s.page}>
          <div className="sp-training-head">
            <div className="sd-back-row">
              <Link href="/hub/training" className="sd-button">
                <ArrowLeft size={16} aria-hidden /> Back To Training Games
              </Link>
              <Link href="/hub/training/glossary?section=methodology" className="sd-button" data-training-methodology-link="true">
                Proof Of Math
              </Link>
            </div>
            <TrainingImageHeader slug={slug} title={title} help={description} titleId="training-game-title" />
          </div>

          <section className="entry-card" onClick={handleCardClick} aria-label="Game Briefing">
          <section className={`sd-panel ${s.panel}`} aria-labelledby="training-game-title">
            <Link
              href={gameHref}
              className={s.entryArt}
              aria-label={`Play ${title}`}
              data-entry-art-launch={gameId}
            >
              <TrainingGameArt gameId={gameId} sizes="(max-width: 640px) 100vw, 720px" />
            </Link>
            {(category || game) && (
              <p className={s.tag}>
                <span className={s.dot} aria-hidden />
                {[category?.name, game?.name].filter(Boolean).join(' · ')}
              </p>
            )}
            <p className={s.entryLead}>{description}</p>
            {game?.focus && !game.isCatalogExercise && hrefGameId !== 'adv-006' && (
              <p className={s.copy}>
                Focus: <span className={s.ice}>{toTitle(game.focus)}</span>
              </p>
            )}

            {(facts.length > 0 || difficulty > 0) && (
              <div className={s.entryFacts} aria-label="Game Details">
                {facts.map((fact) => (
                  <div
                    key={fact.label}
                    className={`sd-metric ${s.metric}`}
                    {...(fact.truthCode ? { 'data-truth-classification': fact.truthCode } : {})}
                  >
                    <span className={s.metricLabel}>{fact.label}</span>
                    <strong className={s.metricValue}>{fact.value}</strong>
                  </div>
                ))}
                {difficulty > 0 && (
                  <div className={`sd-metric ${s.metric}`}>
                    <span className={s.metricLabel}>Difficulty</span>
                    <strong className={s.metricValue} data-tone="ice">{difficulty} / 5</strong>
                    <span className={s.difficulty} aria-hidden>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span key={n} className={`${s.pip} ${n <= difficulty ? s.pipOn : ''}`} />
                      ))}
                    </span>
                  </div>
                )}
              </div>
            )}

            {navigationFailed && <p role="status" className={s.error}>Could Not Open The Game. Select Play To Try Again.</p>}
            <Link href={gameHref} className={`sd-button sd-primary ${s.primaryAction}`}>
              <Play size={20} aria-hidden /> Play
            </Link>
          </section>
          </section>

          <section className={`sd-panel ${s.panel}`} aria-labelledby="training-game-how">
            <h2 id="training-game-how" className={s.sectionTitle}>How It Works</h2>
            <ol className={s.steps}>
              {game?.isCatalogExercise ? <>
                <li><span><strong>Read The Inputs.</strong> Use The Numbers And Assumptions Given In Each Question.</span></li>
                <li><span><strong>Check Your Math.</strong> Choose An Answer And Review The Calculation.</span></li>
              </> : game?.category === 'PSYCHOLOGY' ? <>
                <li><span><strong>Review The Situation.</strong> Find The Response That Fits The Stated Goal.</span></li>
                <li><span><strong>Check Your Reasoning.</strong> Read The Explanation After Each Choice.</span></li>
              </> : hrefGameId === 'adv-013' ? <>
                <li><span><strong>Remove Known Cards.</strong> Count Only Available Two-Card Holdings.</span></li>
                <li><span><strong>Check Your Count.</strong> Review The Breakdown By Hand Class.</span></li>
              </> : hrefGameId === 'adv-002' ? <>
                <li><span><strong>Compare The Suits.</strong> Both Holdings Have The Same Ranks And Face The Same Check.</span></li>
                <li><span><strong>Compare Check Rates.</strong> Choose The Higher Rate, An Equal Positive Rate Or Two Zero Rates.</span></li>
              </> : hrefGameId === 'adv-006' ? <>
                <li><span><strong>Read The Pot.</strong> Start With The Amount Before The Bet. Add The Bet And Your Call.</span></li>
                <li><span><strong>Check Your Math.</strong> Choose The Break-Even Equity Or Call EV And Review The Calculation.</span></li>
              </> : <>
              <li><span><strong>Open The Table.</strong> Play Starts Level 1 On The Club Arena Training Table.</span></li>
              <li><span><strong>Make Each Decision.</strong> Every Hand Is Graded With An Explanation Of The Best Line.</span></li>
              </>}
              <li><span><strong>Climb The Levels.</strong> Pass A Level To Advance To The Next One.</span></li>
            </ol>
          </section>

          <SmarterConversionCta
            compact
            eyebrow="Free GTO Training Account"
            title={`Track Your ${title} Progress & Play Reviewed Games`}
            description="Create A Free Smarter.Poker Account To Save Session Accuracy, Track Skill Tree Mastery, And Earn Daily Training Rewards."
            primaryLabel="Create Free Account"
            primaryHref={`/auth/signup?redirect=${encodeURIComponent(gameHref || '/hub/training')}&src=training-entry`}
            secondaryLabel="Sign In"
            secondaryHref={`/auth/login?redirect=${encodeURIComponent(gameHref || '/hub/training')}`}
          />
          {discovery ? <PublicDiscoverySection page={discovery} /> : null}
        </main>
      </div>
    </>
  );
}
