import { Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { lobbyLabel, LOBBY_CATEGORY_META, countAdvancedFilters } from '../../../lib/training/trainingLobbyFilter.mjs';
import styles from './TrainingLobby.module.css';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const CATEGORIES = [
  { id: 'ALL', label: 'All Games' },
  { id: 'CASH', label: 'Cash Games' },
  { id: 'MTT', label: 'Tournaments' },
  { id: 'ADVANCED', label: 'Strategy' },
  { id: 'PSYCHOLOGY', label: 'Mental Games' },
  { id: 'SPINS', label: 'Spins' },
];

export default function TrainingLobbyControls({
  pt,
  filters,
  onUpdateFilters,
  onResetFilters,
  onOpenFiltersSheet,
  counts,
  favoriteCount,
  filteredCount,
  totalCount,
  searchInputRef,
  controlsRef,
  headingRef,
}) {
  const advancedCount = countAdvancedFilters(filters);
  const hasAnyActiveFilter = filters.group !== 'ALL' || filters.category !== 'ALL'
    || filters.favoritesOnly || (filters.truthClassification && filters.truthClassification !== 'ALL') || Boolean(filters.query?.trim()) || advancedCount > 0;

  const handleGroupToggle = (groupId) => {
    onUpdateFilters({
      group: filters.group === groupId ? 'ALL' : groupId,
      category: 'ALL',
      favoritesOnly: false,
    });
  };
  const handleCategorySelect = (category) => {
    // All categories stay visible. Selecting one changes its owning mode too,
    // so switching directly from a drill category to a lab never yields a false empty result.
    onUpdateFilters({
      category,
      group: category === 'ALL' ? 'ALL' : LOBBY_CATEGORY_META[category].group,
      favoritesOnly: false,
    });
  };
  const handleFavoritesToggle = () => {
    const nextFav = !filters.favoritesOnly;
    onUpdateFilters({
      favoritesOnly: nextFav,
      ...(nextFav ? { group: 'ALL', category: 'ALL', quickFilter: 'ALL' } : {}),
    });
  };

  const categories = CATEGORIES.filter(({ id }) => id === 'ALL' || counts?.[id] !== 0).map(({ id, label }) => (
    <button
      key={id}
      type="button"
      className={styles.chromeButton}
      data-category-tab={id.toLowerCase()}
      aria-pressed={filters.category === id && !filters.favoritesOnly}
      aria-label={pt ? `${lobbyLabel(label)} (${id === 'ALL' ? totalCount : counts?.[id] ?? 0})` : `${label}, ${id === 'ALL' ? totalCount : counts?.[id] ?? 0} Games`}
      onClick={() => handleCategorySelect(id)}
    >{pt ? lobbyLabel(label) : label}</button>
  ));

  return (
    <div className={styles.controls} ref={controlsRef} id="training-lobby-controls">
      <div className={styles.keyboardShortcuts}>
        <h2 ref={headingRef} id="lib-h" tabIndex={-1}>{pt ? 'Encontre seu jogo' : 'Find Your Game'}</h2>
        <a href="#training-results">{pt ? (filteredCount == null ? 'Ver favoritos' : `Ver jogos (${filteredCount})`) : filteredCount == null ? 'View Favorites' : `View ${countLabel(filteredCount, 'Game')}`}</a>
      </div>
      <div className={styles.searchRow} data-tutorial="search">
        <div className={styles.searchWell}>
          <Search size={24} aria-hidden="true" />
          <label htmlFor="training-lobby-search" className={styles.srOnly}>{pt ? 'Buscar jogos' : 'Search Games'}</label>
          <input
            id="training-lobby-search"
            ref={searchInputRef}
            type="search"
            placeholder={pt ? 'Buscar em todos os jogos' : 'Search All Games'}
            value={filters.query}
            onChange={(event) => onUpdateFilters({ query: event.target.value })}
            autoComplete="off"
            spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Escape' && (filters.query)) { e.preventDefault(); e.stopPropagation(); onUpdateFilters({ query: '' }); } }}
          />
          {filters.query && (
            <button type="button" className={styles.clearSearch} aria-label={pt ? 'Limpar busca' : 'Clear Search'} onClick={() => onUpdateFilters({ query: '' })}>
              <X size={20} aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          type="button"
          className={`${styles.chromeButton} ${styles.filtersButton}`}
          data-open-filters-sheet="true"
          aria-haspopup="dialog"
          onClick={onOpenFiltersSheet}
        >
          <SlidersHorizontal size={22} aria-hidden="true" />
          <span>{pt ? 'Filtros' : 'Filters'}{advancedCount > 0 ? ` (${advancedCount})` : ''}</span>
        </button>
      </div>

      <details className={styles.moreOptions}>
        <summary>{pt ? (filters.favoritesOnly ? 'Favoritos' : lobbyLabel(LOBBY_CATEGORY_META[filters.category]?.label) || (filters.group === 'LABS' ? 'Estratégia' : filters.group === 'DRILLS' ? 'Exercícios' : 'Categorias e favoritos')) : filters.favoritesOnly ? 'Favorites' : LOBBY_CATEGORY_META[filters.category]?.label || (filters.group === 'LABS' ? 'Strategy Labs' : filters.group === 'DRILLS' ? 'Game Drills' : 'Categories And Favorites')}</summary>
        {pt ? (
          <div className={styles.categoryGrid} role="group" aria-label="Categorias de jogos" data-tutorial="categories">{categories}</div>
        ) : (
          <div className={styles.categoryGrid} role="group" aria-label="Training Game Categories" data-tutorial="categories">{categories}</div>
        )}

      <div className={styles.modeGrid} role="group" aria-label={pt ? 'Modo de treino' : 'Training Mode'}>
        <button type="button" className={styles.chromeButton} data-group-plate="DRILLS" aria-pressed={filters.group === 'DRILLS'} onClick={() => handleGroupToggle('DRILLS')}>{pt ? 'Exercícios' : 'Game Drills'}</button>
        <button type="button" className={styles.chromeButton} data-group-plate="LABS" aria-pressed={filters.group === 'LABS'} onClick={() => handleGroupToggle('LABS')}>{pt ? 'Estratégia' : 'Strategy Labs'}</button>
        <button type="button" className={styles.chromeButton} data-favorites-toggle="true" aria-pressed={filters.favoritesOnly} onClick={handleFavoritesToggle}>
          <Star size={20} aria-hidden="true" fill={filters.favoritesOnly ? 'currentColor' : 'none'} />
          <span>{pt ? 'Favoritos' : 'Favorites'}{favoriteCount > 0 ? ` (${favoriteCount})` : ''}</span>
        </button>
      </div>
      </details>
      {hasAnyActiveFilter && (
        <div className={styles.activeFilters}>
          {filters.variant !== 'ALL' && <span>{filters.variant.toUpperCase()}</span>}
          {filters.query && <span>{pt ? 'Busca' : 'Search'}: {filters.query}</span>}
          <button type="button" className={styles.textButton} onClick={onResetFilters}><X size={15} aria-hidden="true" /> {pt ? 'Limpar filtros' : 'Reset Filters'}</button>
        </div>
      )}
    </div>
  );
}
