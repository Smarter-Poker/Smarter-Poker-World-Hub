import React from 'react';
import { TRIP_NIGHTS } from '../../lib/home-games/travelSearch.mjs';
import { activeFilters, moneyLabel } from '../../lib/home-games/searchFilters.mjs';

const BUYINS = [100, 200, 300, 500, 1000];

// One-tap filters under the search box, and every filter in force as a chip
// that takes it off. `prompt` is a typed sentence waiting to become filters.
export default function HomeGameQuickFilters({ filters, prefs, onNight, onPref, onRemove, onClear, prompt, onPrompt, onExactText, savedOnly, onSavedOnly }) {
  const chips = activeFilters({ filters, prefs });
  const budget = Number(prefs.maxBuyin) || 0;
  const budgets = budget && !BUYINS.includes(budget) ? [...BUYINS, budget].sort((a, b) => a - b) : BUYINS;
  return <div className="hgd-quick-filters">
    {prompt && <div role="status" className="hgd-chips">
      <span>Search For {prompt.labels.join(', ')}</span>
      <button type="button" className="hgd-chip" onClick={onPrompt}>Use These Filters</button>
      {prompt.sentence && <button type="button" className="hgd-chip" onClick={onExactText}>Search The Exact Text</button>}
    </div>}
    <div role="group" aria-label="Quick Filters" className="hgd-chips">
      {Object.entries(TRIP_NIGHTS).map(([when, label]) => <button type="button" key={when} className="hgd-chip"
        aria-pressed={filters.tripWhen === when} onClick={() => onNight(when)}>{label}</button>)}
      <button type="button" className="hgd-chip" aria-pressed={!!prefs.hostVerified}
        onClick={() => onPref('hostVerified', !prefs.hostVerified)}>Verified Host</button>
      {onSavedOnly && <button type="button" className="hgd-chip" aria-pressed={savedOnly} onClick={onSavedOnly}>Saved Only</button>}
      <label className="hgd-chip">Max Buy-In
        <select aria-label="Max Buy-In" value={budget || ''} onChange={e => onPref('maxBuyin', e.target.value)}>
          <option value="">Any</option>
          {budgets.map(value => <option key={value} value={value}>{moneyLabel(value)}</option>)}
        </select>
      </label>
    </div>
    {budget > 0 && <p>Games That Do Not List A Buy-In Are Hidden.</p>}
    {chips.length > 0 && <div role="group" aria-label="Filters In Use" className="hgd-chips">
      {chips.map(chip => <button type="button" key={chip.key} className="hgd-chip is-on" aria-label={'Remove Filter ' + chip.label}
        onClick={() => onRemove(chip.key)}>{chip.label} <span aria-hidden="true">&times;</span></button>)}
      <button type="button" className="hgd-chip" onClick={onClear}>Clear All</button>
    </div>}
  </div>;
}
