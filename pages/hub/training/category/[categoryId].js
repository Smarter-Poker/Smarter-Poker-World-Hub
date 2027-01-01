import { watchLanguage } from '../../../../src/lib/training/lessonLanguage.mjs';
import { trainingPortugueseTitle } from '../../../../src/lib/training/trainingPortugueseTitles.mjs';
import TrainingLessonDialog from '../../../../src/components/training/lobby/TrainingLessonDialog';
import { useEffect, useState, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { ArrowLeft, Atom, DollarSign, Rocket, Trophy, Brain, Search, X, SlidersHorizontal, Star } from 'lucide-react';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { countLabel } from '../../../../src/lib/format/countLabel.mjs';
import { getGamesByCategory } from '../../../../src/data/TRAINING_LIBRARY';
import useTrainingProgress from '../../../../src/hooks/useTrainingProgress';
import useTrainingFavorites from '../../../../src/hooks/useTrainingFavorites';
import { useAvatar } from '../../../../src/contexts/AvatarContext';
import TrainingFavoritesNotice from '../../../../src/components/training/lobby/TrainingFavoritesNotice';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import PageTransition from '../../../../src/components/transitions/PageTransition';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import TrainingImageHeader from '../../../../src/components/training/TrainingImageHeader';
import TrainingLobbyResults from '../../../../src/components/training/lobby/TrainingLobbyResults';
const TrainingFiltersSheet = dynamic(
  () => import('../../../../src/components/training/lobby/TrainingFiltersSheet'),
  { ssr: false }
);
import TrainingSortBar from '../../../../src/components/training/lobby/TrainingSortBar';
import lobbyStyles from '../../../../src/components/training/lobby/TrainingLobby.module.css';
import { VARIANT_METADATA } from '../../../../src/lib/training/trainingPresets.mjs';
import {
  canStartTrainingGame,
  DEFAULT_LOBBY_FILTERS,
  buildLobbyGameMeta,
  countAdvancedFilters,
  filterAndSortTrainingGames,
} from '../../../../src/lib/training/trainingLobbyFilter.mjs';
import { getGameAnswerSource } from '../../../../src/lib/training/gameAnswerSourceRegistry.mjs';
import { recordTrainingJourney, startTrainingJourney } from '../../../../src/lib/training/trainingJourney';
import { consumeTrainingCatalog, rememberTrainingCatalog } from '../../../../src/lib/training/trainingCatalogReturn.mjs';

const CATEGORY_META = {
  MTT: {
    title: 'Tournaments',
    Icon: Trophy,
    accent: '#86daff',
    description: 'Calculate stack depths, payout jumps, bounty splits and ICM probabilities.',
  },
  CASH: {
    title: 'Cash Games',
    Icon: DollarSign,
    accent: '#f4f8ff',
    description: 'Practice pot math and study specific flop decisions from solved hands.',
  },
  SPINS: {
    title: 'Spins & SNGs',
    Icon: Rocket,
    accent: '#86daff',
    description: 'Calculate prize pools, blind costs and heads-up payouts.',
  },
  PSYCHOLOGY: {
    title: 'Mental Game',
    Icon: Brain,
    accent: '#86daff',
    description: 'Decision discipline, emotional control and resilient performance under pressure.',
  },
  ADVANCED: {
    title: 'Poker Strategy',
    Icon: Atom,
    accent: '#68d8ff',
    description: 'Count combinations, compare check rates and calculate expected value.',
  },
};

export default function CategoryPage() {
  const router = useRouter();
  const categoryId = typeof router.query.categoryId === 'string'
    ? router.query.categoryId.toUpperCase()
    : '';
  const { getGameProgress } = useTrainingProgress();
  useTrainingBus('training-category', { categoryId });

  const { user: authUser, initializing } = useAvatar();

  const { favoriteIds, favoritesLoading, favoritesError, retryFavorites, toggleFavorite } =
    useTrainingFavorites(authUser, initializing);
  const favoritesUnavailable = favoritesLoading || Boolean(favoritesError);
  const [categoryFilters, setCategoryFilters] = useState(DEFAULT_LOBBY_FILTERS);
  const [viewMode, setViewMode] = useState('grid');
  const [lessonGame, setLessonGame] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { query, favoritesOnly, variant } = categoryFilters;
  const advancedCount = countAdvancedFilters(categoryFilters);
  const updateFilters = (patch) => setCategoryFilters((previous) => ({ ...previous, ...patch }));
  const resetFilters = () => setCategoryFilters(DEFAULT_LOBBY_FILTERS);
  const controlsRef = useRef(null);
  const searchRef = useRef(null);

  const categoryPath = `/hub/training/category/${categoryId.toLowerCase()}`;
  useEffect(() => {
    if (!router.isReady || router.query.resumeCatalog !== '1' || initializing) return;
    const restored = consumeTrainingCatalog(categoryPath, authUser?.id);
    if (!restored) return;
    setCategoryFilters(current => ({ ...current, query: restored.query, variant: restored.variant }));
    setViewMode(restored.viewMode);
  }, [router.isReady, router.query.resumeCatalog, initializing, categoryPath, authUser?.id]);

  const [language, setLanguage] = useState('en');
  useEffect(() => watchLanguage(setLanguage), []);
  const pt = language === 'pt';
  const category = CATEGORY_META[categoryId];
  const copy = pt && category ? {
    MTT: ['Torneios', 'Calcule pilhas, saltos de premiação, recompensas e probabilidades de ICM.'],
    CASH: ['Jogos a dinheiro', 'Calcule o pote e estude decisões no flop.'],
    SPINS: ['Spins e SNGs', 'Calcule prêmios, blinds e pagamentos no heads-up.'],
    PSYCHOLOGY: ['Jogo mental', 'Pratique o controle emocional e a disciplina sob pressão.'],
    ADVANCED: ['Estratégia', 'Conte combinações, compare frequências de check e calcule o valor esperado.'],
  }[categoryId] : null;
  const pageHead = (
    <SEOHead
      title={category ? `${category.title} | Training` : 'GTO Training Category'}
      description={category?.description || 'A Category Of Smarter.Poker GTO Training Drills.'}
      noindex={true}
    />
  );

  const games = useMemo(() => (category ? getGamesByCategory(categoryId).filter(canStartTrainingGame) : []), [category, categoryId]);

  const favoriteCount = games.filter(game => favoriteIds.has(game.id)).length;
  const metaMap = useMemo(() => {
    const map = new Map();
    for (const g of games) map.set(g.id, buildLobbyGameMeta(g));
    return map;
  }, [games]);

  const items = useMemo(() => (
    filterAndSortTrainingGames(games, categoryFilters, {
      pt,
      metaMap,
      favoriteIds,
      getProgress: (id) => getGameProgress?.(id)?.completionPercent ?? 0,
      getAnswerSource: (id) => getGameAnswerSource(id).id,
    })
  ), [pt, games, categoryFilters, metaMap, favoriteIds, getGameProgress]);

  if (!router.isReady) return pageHead;

  const featuredGame = items.find(item => canStartTrainingGame(item.game))?.game || null;

  if (!category || games.length === 0) {
    return (
      <PageTransition>
        <UniversalHeader pageDepth={2} />
        <main className="sp-category-missing">
          <p>{pt ? 'Categoria indisponível.' : 'Training Sector Unavailable.'}</p>
          <button type="button" className="sd-button" onClick={() => router.push('/hub/training')}>
            {pt ? 'Voltar ao treino' : 'Return To Training'}
          </button>
        </main>
      </PageTransition>
    );
  }

  const playGame = (game, overrides = variant !== 'ALL' && !game.isCatalogExercise && game.category !== 'PSYCHOLOGY' && !['adv-002', 'adv-006', 'adv-013'].includes(game.id)
    ? { variant, bettingStructure: VARIANT_METADATA[variant]?.defaultStructure }
    : null) => {
    if (!canStartTrainingGame(game)) return;
    const focusPosition = overrides?.heroPosition || overrides?.position || (Array.isArray(overrides?.targetPositions) ? overrides.targetPositions[0] : overrides?.targetPositions) || null;
    const journeySession = startTrainingJourney(game.id);
    const returnTo = rememberTrainingCatalog(categoryPath, authUser?.id, { ...categoryFilters, viewMode });
    void router.push({
      pathname: '/hub/training/arena/[gameId]',
      query: {
        gameId: game.id,
        start: '1',
        source: 'training-category',
        ...(returnTo ? { returnTo } : {}),
        ...(journeySession ? { session: journeySession } : {}),
        ...(overrides?.variant ? { variant: overrides.variant } : {}),
        ...(overrides?.bettingStructure ? { bettingStructure: overrides.bettingStructure } : {}),
        ...(overrides?.format ? { format: overrides.format } : {}),
        ...(overrides?.targetStreet ? { targetStreet: overrides.targetStreet } : {}),
        ...(focusPosition ? { position: focusPosition } : {}),
        ...(Number.isInteger(overrides?.questionsCount) ? { hands: String(overrides.questionsCount) } : {}),
      },
    }).then((navigated) => {
      if (!navigated) recordTrainingJourney(game.id, journeySession, 'launch-failed');
    }).catch(() => recordTrainingJourney(game.id, journeySession, 'launch-failed'));
  };

  return (
    <PageTransition>
      {pageHead}
      <div className="sp-training-category" style={{ '--category-accent': 'var(--sd-ice)' }}>
        <UniversalHeader pageDepth={2} />

        <main className={`sp-arena-lobby-shell ${lobbyStyles.shell}`}>
          <div className="sp-training-head">
            <div className="sd-back-row">
              <button
                className={`sd-button sp-cat-back-btn ${lobbyStyles.chromeButton}`}
                type="button"
                onClick={() => router.push('/hub/training')}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{pt ? 'Todos os jogos' : 'All Training Games'}</span>
              </button>
            </div>
            <TrainingImageHeader slug={`training-category-${String(categoryId).toLowerCase()}`} title={copy?.[0] || category.title} help={copy?.[1] || category.description}>
              <p className="sp-head-note"><strong className="sp-num">{pt ? `Jogos: ${games.length}` : countLabel(games.length, 'Game')}</strong></p>
            </TrainingImageHeader>
          </div>

          {featuredGame && (
            <section
              className="sp-category-hero-launch sp-arena-quickbar sp-cat-quickbar"
              data-category-preset-summary="true"
              data-category-hero-launch={featuredGame.id}
              onClick={(event) => {
                if (event.target?.closest?.('button, a, input, select, textarea, [role="button"]')) return;
                playGame(featuredGame);
              }}
            >
              <div className="sp-arena-quickbar__copy">
                <span className="sp-arena-quickbar__tag">{pt ? 'Treino em destaque' : 'Top Drill'}</span>
                <span className="sp-arena-quickbar__text">
                  {pt ? trainingPortugueseTitle(featuredGame.id) : <>{featuredGame.name} · {featuredGame.focus}</>}
                </span>
              </div>
              <button
                type="button"
                data-category-quick-start="true"
                className={`sp-arena-quickbar__cta sd-button sd-primary ${lobbyStyles.chromeButton} ${lobbyStyles.primaryButton}`}
                onClick={() => playGame(featuredGame)}
              >
                {pt ? 'Jogar agora' : 'Play Now'}
              </button>
            </section>
          )}

          <section className={`sp-arena-lobby-section ${lobbyStyles.library}`} aria-labelledby="category-library-title">
            <div className={`sp-arena-deck ${lobbyStyles.controls}`} ref={controlsRef}>
              <div className="sp-arena-deck__heading-row">
                <h2 id="category-library-title" className="sp-arena-deck__heading">
                  {pt ? 'Escolha um jogo' : 'Choose A Game'}
                </h2>
                <span className="sp-arena-deck__count sp-num">
                  {favoritesOnly && favoritesUnavailable ? (pt ? 'Favoritos' : 'Favorites') : pt ? `${items.length} de ${games.length}` : `${items.length} Of ${games.length}`}
                </span>
              </div>

              <div className={lobbyStyles.searchRow}>
                <label className={lobbyStyles.searchWell}>
                  <Search size={18} aria-hidden="true" />
                  <input
                    ref={searchRef}
                    type="search"
                    aria-label={pt ? `Buscar em ${copy[0]}` : `Search ${category.title}`}
                    placeholder={pt ? `Buscar em ${copy[0]}` : `Search ${category.title}…`}
                    value={query}
                    onChange={(e) => updateFilters({ query: e.target.value })}
                    autoComplete="off"
                    spellCheck={false}
                    onKeyDown={(e) => { if (e.key === 'Escape' && (query)) { e.preventDefault(); e.stopPropagation(); updateFilters({ query: '' }); } }}
                  />
                  {query && (
                    <button
                      type="button"
                      className={lobbyStyles.clearSearch}
                      aria-label={pt ? 'Limpar busca' : 'Clear Search'}
                      onClick={() => updateFilters({ query: '' })}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  )}
                </label>
                <div className="sp-cat-filter-actions">
                  <button
                    type="button"
                    className={`sp-arena-pill sd-button ${lobbyStyles.chromeButton} ${lobbyStyles.iconButton}`}
                    aria-label={pt ? 'Jogos favoritos' : 'Favorite Games'}
                    aria-pressed={favoritesOnly}
                    onClick={() => updateFilters({ favoritesOnly: !favoritesOnly })}
                  >
                    <Star size={18} aria-hidden="true" fill={favoritesOnly ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    type="button"
                    className={`sp-arena-pill sd-button ${lobbyStyles.chromeButton} ${lobbyStyles.filtersButton}`}
                    aria-haspopup="dialog"
                    onClick={() => setFiltersOpen(true)}
                  >
                    <SlidersHorizontal size={18} aria-hidden="true" /> {pt ? 'Filtros' : 'Filters'}{advancedCount > 0 ? ` (${advancedCount})` : ''}
                  </button>
                </div>
              </div>
            </div>

            <details className={lobbyStyles.moreOptions}>
              <summary>{pt ? 'Ordenar e treinar' : 'Sort And Practice Options'}</summary>
            <TrainingSortBar
              pt={pt}
              filters={categoryFilters}
              filteredCount={favoritesOnly && favoritesUnavailable ? null : items.length}
              totalCount={games.length}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              fiveMinuteLeakFix={featuredGame ? {
                game: featuredGame,
                basis: 'daily-warmup',
                title: pt ? `Aquecimento: ${trainingPortugueseTitle(featuredGame.id)}` : `10-Hand Warmup: ${featuredGame.name}`,
                overrides: {
                  ...(variant !== 'ALL' && !featuredGame.isCatalogExercise && featuredGame.category !== 'PSYCHOLOGY' && !['adv-002', 'adv-006', 'adv-013'].includes(featuredGame.id)
                    ? { variant, bettingStructure: VARIANT_METADATA[variant]?.defaultStructure }
                    : {}),
                  questionsCount: 10,
                },
              } : null}
              onPlayGame={playGame}
              onSortChange={(sortKey, sortDir) => updateFilters({ sortKey, sortDir })}
              onToggleFavorites={() => updateFilters({ favoritesOnly: !favoritesOnly })}
              onOpenFilters={() => setFiltersOpen(true)}
              onJumpToControls={(focusSearch) => {
                controlsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                if (focusSearch) searchRef.current?.focus({ preventScroll: true });
              }}
              controlsRef={controlsRef}
              favoriteCount={favoriteCount}
            />

            </details>
            <TrainingFavoritesNotice
              pt={pt}
              loading={favoritesOnly && favoritesLoading}
              error={favoritesError}
              onRetry={retryFavorites}
            />
            {favoritesOnly && favoritesUnavailable ? null : items.length > 0 ? (
              <TrainingLobbyResults
                key={JSON.stringify([categoryId, categoryFilters])}
                pt={pt}
                sections={[{ id: categoryId, label: copy?.[0] || category.title, items }]}
                filters={{ ...categoryFilters, category: categoryId }}
                viewMode={viewMode}
                onLearn={setLessonGame}
                onStart={playGame}
                favoritesUnavailable={favoritesUnavailable}
                onToggleFavorite={toggleFavorite}
                selectedVariant={variant}
              />
            ) : (
              <div className="sp-arena-empty" role="status">
                <p>{favoritesOnly && favoriteCount === 0
                  ? (pt ? 'Toque na estrela para adicionar um favorito.' : 'No Favorite Games Yet. Tap The Star On Any Game To Pin It Here.')
                  : pt ? 'Nenhum treino encontrado.' : `No ${category.title} Drills Match Your Filter.`}</p>
                <button
                  type="button"
                  className={`sd-button ${lobbyStyles.chromeButton}`}
                  onClick={resetFilters}
                >
                  {pt ? 'Limpar filtros' : 'Reset Filters'}
                </button>
              </div>
            )}
          </section>

          <TrainingLessonDialog ownerId={authUser?.id} game={lessonGame} onClose={() => setLessonGame(null)} onPlay={playGame} />
          <TrainingFiltersSheet
            isOpen={filtersOpen}
            pt={pt}
            onClose={() => setFiltersOpen(false)}
            filters={categoryFilters}
            onUpdateFilters={updateFilters}
            onResetFilters={resetFilters}
            matchingCount={items.length}
          />

        </main>
      </div>

      <style jsx>{`
        .sp-training-category {
          min-height: 100dvh;
          color: #f2f7ff;
          background: #040d18;
        }
        .sp-cat-filter-actions {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          flex-shrink: 0;
        }
        .sp-cat-quickbar {
          margin-top: 10px;
          cursor: pointer;
        }
        .sp-cat-quickbar__text {
          min-width: 0;
        }
        .sp-cat-back-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          min-height: 44px;
          padding: 0 12px;
          font-size: 13px;
          font-weight: 800;
        }
        .sp-category-missing {
          min-height: calc(100dvh - 60px);
          display: grid;
          place-content: center;
          gap: 14px;
          color: #f2f7ff;
          background: #040d18;
          text-align: center;
        }
      `}</style>
    </PageTransition>
  );
}
