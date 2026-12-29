import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  lobbyLabel, canStartTrainingGame,
  reviewedFirst,
  DEFAULT_LOBBY_FILTERS,
  LOBBY_CATEGORY_META,
  countAdvancedFilters,
  getCuratedGameValueRank,
  getLobbyResultsPage,
} from '../../../lib/training/trainingLobbyFilter.mjs';
import TrainingGameCard from './TrainingGameCard';
import TrainingGameShelf from './TrainingGameShelf';
import TrainingLeaderboardProgress from './TrainingLeaderboardProgress';
import styles from './TrainingLobby.module.css';

export default function TrainingLobbyResults({
  sections,
  filters = DEFAULT_LOBBY_FILTERS,
  viewMode = 'grid',
  allowShelves = true,
  onUpdateFilters,
  ...cardProps
}) {
  const { pt } = cardProps;
  const [requestedPage, setRequestedPage] = useState(1);
  const [expandedShelfId, setExpandedShelfId] = useState(null);
  const headingRef = useRef(null);
  const focusAfterPaging = useRef(false);
  const items = useMemo(() => {
    const catalog = sections.flatMap((section) => section.items);
    return filters.sortKey === 'recommended' ? reviewedFirst(catalog) : catalog;
  }, [sections, filters.sortKey]);
  const shelfGroups = useMemo(() => {
    const TARGET_RECOMMENDED_COUNT = 6;
    const featured = sections.find((section) => section.id === 'featured');
    const baseFeatured = featured ? featured.items.filter(item => canStartTrainingGame(item.game)) : [];
    const featuredIds = new Set(baseFeatured.map((item) => item.game.id));

    // Top up the Recommended shelf to 6 high-value, non-VIP essentials across formats
    // so players never see an almost-empty single-card Recommended shelf.
    if (baseFeatured.length < TARGET_RECOMMENDED_COUNT) {
      const seenCategories = new Set(baseFeatured.map((item) => item.meta.category));
      const pool = items.filter((item) => canStartTrainingGame(item.game) && !featuredIds.has(item.game.id) && !item.meta.vipOnly);
      // First pass: one top-ranked game from each unrepresented category for breadth
      for (const candidate of pool) {
        if (baseFeatured.length >= TARGET_RECOMMENDED_COUNT) break;
        if (seenCategories.has(candidate.meta.category)) continue;
        seenCategories.add(candidate.meta.category);
        featuredIds.add(candidate.game.id);
        baseFeatured.push({ ...candidate, isRecommended: true });
      }
      // Second pass: highest value-ranked remaining games across all formats
      const byGlobalValue = [...pool].sort((a, b) => getCuratedGameValueRank(a.game.id) - getCuratedGameValueRank(b.game.id));
      for (const candidate of byGlobalValue) {
        if (baseFeatured.length >= TARGET_RECOMMENDED_COUNT) break;
        if (featuredIds.has(candidate.game.id)) continue;
        featuredIds.add(candidate.game.id);
        baseFeatured.push({ ...candidate, isRecommended: true });
      }
    }

    const pending = featured?.items.filter(item => !canStartTrainingGame(item.game)) || [];
    if (baseFeatured.length === 0 && !featured) return sections;
    return [
      ...(baseFeatured.length ? [{ id: 'featured', label: 'Recommended', items: baseFeatured, basis: featured ? 'personalized-and-curated' : 'curated-value' }] : []),
      ...(pending.length ? [{ id: 'pending', label: 'Under Review', items: pending }] : []),
      ...sections
        .filter((section) => section.id !== 'featured')
        .map((section) => ({
          ...section,
          items: section.items.filter((item) => !featuredIds.has(item.game.id)),
        }))
        .filter((section) => section.items.length > 0),
    ];
  }, [items, sections]);

  const expandedShelf = expandedShelfId ? shelfGroups.find((group) => group.id === expandedShelfId) : null;
  const browseShelves = allowShelves && viewMode === 'grid' && !expandedShelf && !filters.favoritesOnly
    && !String(filters.query || '').trim() && filters.category === 'ALL'
    && filters.sortKey === 'recommended' && countAdvancedFilters(filters) === 0;
  const directItems = expandedShelf?.items || items;
  const directLabel = expandedShelf?.label || (sections.length === 1 ? sections[0].label : 'Training Games');
  const paged = getLobbyResultsPage([{ id: 'direct', label: directLabel, items: directItems }], requestedPage);
  const { groups, total, page, pageCount, first, last } = paged;

  useEffect(() => {
    if (page !== requestedPage) setRequestedPage(page);
    if (focusAfterPaging.current) {
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.scrollIntoView({ block: 'start' });
      focusAfterPaging.current = false;
    }
  }, [page, requestedPage, expandedShelfId, browseShelves]);

  const goToPage = (nextPage) => {
    focusAfterPaging.current = true;
    setRequestedPage(nextPage);
  };
  const viewAll = (group) => {
    const category = String(group.id).toUpperCase();
    if (LOBBY_CATEGORY_META[category] && onUpdateFilters) {
      onUpdateFilters({ category, group: LOBBY_CATEGORY_META[category].group, favoritesOnly: false });
    } else {
      focusAfterPaging.current = true;
      setRequestedPage(1);
      setExpandedShelfId(group.id);
    }
  };

  let rowOffset = 0;
  return (
    <div className={styles.results} data-tutorial="games" data-lobby-layout={browseShelves ? 'shelves' : viewMode}>
      {browseShelves ? (
        <>
          <h2 id="training-results" ref={headingRef} tabIndex={-1} className={styles.srOnly}>{items.length} {pt ? 'jogos de treino' : 'Training Games'}</h2>
          {shelfGroups.map((group) => {
            const offset = rowOffset;
            rowOffset += group.items.length;
            return <TrainingGameShelf key={group.id} group={pt ? { ...group, label: lobbyLabel(group.label) } : group} rowOffset={offset} onViewAll={viewAll} {...cardProps} />;
          })}
        </>
      ) : (
        <>
          <div className={styles.directHeading}>
            <h2 id="training-results" ref={headingRef} tabIndex={-1}>{pt ? lobbyLabel(directLabel) : directLabel}</h2>
            <span>{pt ? `Jogos ${first}-${last} de ${total}` : `Games ${first}-${last} Of ${total}`}</span>
            {expandedShelf && (
              <button type="button" className={styles.textButton} onClick={() => { setExpandedShelfId(null); setRequestedPage(1); }}><ArrowLeft size={17} aria-hidden="true" /> {pt ? 'Voltar às categorias' : 'Back To Shelves'}</button>
            )}
          </div>
          <div className={viewMode === 'list' ? styles.cardList : styles.cardGrid}>
            {groups.flatMap((group) => group.items).map((item, index) => <TrainingGameCard key={item.game.id} item={item} index={index} viewMode={viewMode} {...cardProps} />)}
          </div>
          {pageCount > 1 && (
            <nav className={styles.pagination} aria-label={pt ? 'Páginas de jogos' : 'Training Game Pages'}>
              <button type="button" className={styles.chromeButton} disabled={page === 1} onClick={() => goToPage(page - 1)}><ChevronLeft size={18} aria-hidden="true" /> {pt ? 'Anterior' : 'Previous'}</button>
              <span>{pt ? `Página ${page} de ${pageCount}` : `Page ${page} Of ${pageCount}`}</span>
              <button type="button" className={styles.chromeButton} disabled={page === pageCount} onClick={() => goToPage(page + 1)}>{pt ? 'Próxima' : 'Next'} <ChevronRight size={18} aria-hidden="true" /></button>
            </nav>
          )}
        </>
      )}
      <TrainingLeaderboardProgress pt={pt} />
    </div>
  );
}
