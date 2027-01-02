import { scopeTourDirectory } from '../../../lib/poker-near-me/scheduleDiscovery.mjs';
import React from 'react';
import TourCard from '../TourCard';
import LobbyPodConsole, {
  LobbyPodCardList,
  LobbyPodControlPanel,
  LobbyPodField,
  LobbyPodResultsBar,
  LobbyPodState,
  PNM_US_STATE_CODES,
} from './LobbyPodConsole';

export default function PodTours({
  filters, setFilters,
  tours, toursLoaded, failed = false, areaPrompt = null,
  favorites, handleToggleFavorite,
  router
}) {
  const tourSearch = filters.tourSearch || '';
  const tourState = filters.tourState || 'all';
  // Match the stop itself. A national operating region or headquarters
  // cannot prove that a particular event runs in this state.
  const filteredTours = scopeTourDirectory(tours, tourState, tourSearch, null);

  return (
    <LobbyPodConsole className="pnm-lobby-pod--tours">
      <LobbyPodControlPanel
        title="Poker Tour Directory"
        description="Search Touring Poker Brands And Stops By Name Or State."
        icon="trophy"
      >
        <div className="pnm-lobby-pod__field-row">
          <LobbyPodField label="Tour Search" icon="search">
            <input
              type="text"
              aria-label="Search Tours"
              placeholder="Search Tours..."
              value={tourSearch}
              autoComplete="off"
              onChange={(e) => setFilters(prev => ({ ...prev, tourSearch: e.target.value }))}
              spellCheck={false}
              onKeyDown={(e) => { if (e.key === 'Escape' && (tourSearch)) { e.preventDefault(); e.stopPropagation(); setFilters(prev => ({ ...prev, tourSearch: '' })); } }}
            />
          </LobbyPodField>
          <LobbyPodField label="State" icon="filter">
            <select
              aria-label="Filter Tours By State"
              value={tourState}
              onChange={(e) => setFilters(prev => ({ ...prev, tourState: e.target.value }))}
            >
              <option value="all">All States</option>
              {PNM_US_STATE_CODES.map(st => <option key={st} value={st}>{st}</option>)}
            </select>
          </LobbyPodField>
        </div>
      </LobbyPodControlPanel>

      {filteredTours.length > 0 && <LobbyPodResultsBar>
        <strong>{filteredTours.length}</strong> {filteredTours.length === 1 ? 'Tour' : 'Tours'}
      </LobbyPodResultsBar>}

      {!toursLoaded && filteredTours.length === 0 ? (
        <LobbyPodState kind="loading" title="Loading Poker Tours">
          <p>Connecting To The National Tour Directory.</p>
        </LobbyPodState>
      ) : null}

      {filteredTours.length > 0 ? (
        <LobbyPodCardList>
          {filteredTours.map((t, i) => {
            const tourKey = t.tour_code || t.id;
            return (
              <TourCard
                key={tourKey || `tour-${i}`}
                tour={t}
                isFavorited={!!(favorites['tour-' + tourKey] || favorites['tour-' + t.id])}
                onFavorite={(e) => { e?.stopPropagation(); handleToggleFavorite(tourKey, t, 'tour'); }}
                onNavigate={(path) => router.push(path)}
              />
            );
          })}
        </LobbyPodCardList>
      ) : null}

      {toursLoaded && filteredTours.length === 0 && (failed ? (
        <LobbyPodState kind="error" title="Tours Could Not Load">
          <p>Please Try Again Shortly.</p>
        </LobbyPodState>
      ) : areaPrompt || (
        <LobbyPodState kind="empty" title="No Tours Found">
          <p>Try Adjusting Your Search Criteria.</p>
        </LobbyPodState>
      ))}
    </LobbyPodConsole>
  );
}
