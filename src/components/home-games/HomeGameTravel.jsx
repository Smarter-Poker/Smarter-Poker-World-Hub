import React, { useState } from 'react';
import { promptNight, readTravelPrompt, TRIP_NIGHTS, tripNights, tripStakeKey, validTrip } from '../../lib/home-games/travelSearch.mjs';
import { selectedKeys, toggleKey } from '../../lib/home-games/amenityFilters.mjs';
import { viewerTimeZone } from '../../lib/poker-near-me/pnmToday.mjs';
import { LobbyPodAction, LobbyPodField, LobbyPodPanel, PNM_US_STATE_CODES } from '../poker-near-me/lobby/LobbyPodConsole';

const empty = { tripCity: '', selectedState: 'all', tripFrom: '', tripTo: '', gameType: 'all', format: 'all', tripStakes: '' };

export default function HomeGameTravel({ filters, prefs, onApply, onClear, onSave }) {
  const planning = filters.tripCity != null;
  const [prompt, setPrompt] = useState('');
  const nights = tripNights(filters);
  const beginnersOn = selectedKeys(prefs.style).includes('beginners');
  const [draft, setDraft] = useState({ ...empty, ...filters, tripFrom: nights.from, tripTo: nights.to,
    open: !!prefs.open, beginners: beginnersOn, maxBuyin: prefs.maxBuyin || '', hostVerified: !!prefs.hostVerified });
  const [note, setNote] = useState('');
  const edit = (key, value) => {
    setNote('');
    // A date typed by hand replaces "Tonight" and its like.
    setDraft(previous => ({ ...previous, [key]: value, ...(['tripFrom', 'tripTo'].includes(key) && { tripWhen: '' }) }));
  };
  const field = key => ({
    value: draft[key],
    onChange: e => edit(key, e.target.value),
  });
  function fill(e) {
    e.preventDefault();
    const parsed = readTravelPrompt(prompt);
    if (!Object.keys(parsed).length) return setNote('Enter Your Destination And Dates Below.');
    setDraft({ ...empty, ...parsed, tripWhen: promptNight(prompt), maxBuyin: parsed.maxBuyin || '' });
    setNote('Check The Destination, Dates And Filters Before Searching.');
  }
  function apply(e) {
    e.preventDefault();
    const { open, beginners, maxBuyin, hostVerified, tripCity, tripStakes, tripWhen, tripZone, ...rest } = draft;
    const stakes = tripStakeKey(tripStakes.trim());
    if (tripStakes.trim() && !stakes) return setNote('Enter Both Blinds, Like $1/$2.');
    const trip = { ...rest, tripCity: tripCity.trim(), tripStakes: stakes, radius: 'Any' };
    if (!validTrip(trip)) return setNote('Check The City And Enter Both Dates Or Leave Both Blank.');
    // "Tonight" is kept by name: a saved search must not hold on to today's date.
    if (tripWhen) Object.assign(trip, { tripFrom: '', tripTo: '', tripWhen, tripZone: tripZone || viewerTimeZone() || '' });
    setNote('');
    e.currentTarget.closest('details').open = false;
    onApply(trip, { open: !!open, hostVerified: !!hostVerified, maxBuyin: String(maxBuyin || ''),
      style: !!beginners === beginnersOn ? prefs.style || '' : toggleKey(prefs.style, 'beginners') });
  }
  return <LobbyPodPanel aria-label="Travel Mode">
    {planning && <>
      <strong role="status" className="break-words">{filters.tripCity ? 'Trip To ' + filters.tripCity : 'Game Search'}{filters.selectedState !== 'all' && ', ' + filters.selectedState}{nights.from ? ' · ' + (filters.tripWhen ? TRIP_NIGHTS[filters.tripWhen] + ' · ' : '') + nights.from + ' Through ' + nights.to : ' · Any Date'}</strong>
      <div className="pnm-lobby-pod__actions">
        {onSave && <LobbyPodAction onClick={onSave}>{filters.tripCity ? 'Save Trip And Alerts' : 'Save Search And Alerts'}</LobbyPodAction>}
        <LobbyPodAction variant="secondary" onClick={onClear}>{filters.tripCity ? 'Exit Trip' : 'Clear Search'}</LobbyPodAction>
      </div>
    </>}
    <details>
      <summary className="cursor-pointer min-h-[44px] py-3">{planning ? filters.tripCity ? 'Edit Trip' : 'Edit Search' : 'Find Games Or Plan A Poker Trip'}</summary>
      <p>Find The First Matching Game Per Host In Local Time. Leave City Blank To Keep Your Search Area. Leave Dates Blank For Any Date.</p>
      <form onSubmit={fill} className="grid gap-3">
        <LobbyPodField label="Describe Your Search">
          <input value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="PLO In Austin, TX This Weekend" maxLength={200} required />
        </LobbyPodField>
        <div className="pnm-lobby-pod__actions"><LobbyPodAction type="submit" variant="secondary">Fill Filters</LobbyPodAction></div>
      </form>
      <p role="status">{note}</p>
      <form onSubmit={apply} className="grid gap-3">
        <div className="pnm-lobby-pod__field-row">
          <LobbyPodField label="City"><input {...field('tripCity')} maxLength={60} /></LobbyPodField>
          <LobbyPodField label="State"><select {...field('selectedState')}>
            <option value="all">All States</option>
            {PNM_US_STATE_CODES.map(code => <option key={code} value={code}>{code}</option>)}
          </select></LobbyPodField>
        </div>
        <div className="pnm-lobby-pod__field-row">
          <LobbyPodField label="From"><input type="date" {...field('tripFrom')} required={!!draft.tripTo} /></LobbyPodField>
          <LobbyPodField label="Through"><input type="date" min={draft.tripFrom} {...field('tripTo')} required={!!draft.tripFrom} /></LobbyPodField>
        </div>
        <div className="pnm-lobby-pod__field-row">
          <LobbyPodField label="Game"><select {...field('gameType')}>
            <option value="all">All Games</option><option value="nlh">NLH</option><option value="plo">PLO</option><option value="mixed">Mixed</option>
          </select></LobbyPodField>
          <LobbyPodField label="Format"><select {...field('format')}>
            <option value="all">All Formats</option><option value="cash">Cash</option><option value="tournament">Tournament</option>
          </select></LobbyPodField>
        </div>
        <LobbyPodField label="Blinds (Optional)"><input {...field('tripStakes')} placeholder="$1/$2" maxLength={24} /></LobbyPodField>
        <LobbyPodField label="Max Buy-In In Dollars (Optional)"><input type="number" inputMode="numeric" min="1" max="999999" {...field('maxBuyin')} /></LobbyPodField>
        <label className="min-h-[44px]"><input type="checkbox" checked={!!draft.hostVerified} onChange={e => edit('hostVerified', e.target.checked)} /> Verified Host Only</label>
        <label className="min-h-[44px]"><input type="checkbox" checked={!!draft.open} onChange={e => edit('open', e.target.checked)} /> Open Seats Only</label>
        <label className="min-h-[44px]"><input type="checkbox" checked={!!draft.beginners} onChange={e => edit('beginners', e.target.checked)} /> Beginner Friendly</label>
        <div className="pnm-lobby-pod__actions"><LobbyPodAction type="submit">{draft.tripCity ? 'Find Trip Games' : 'Find Games'}</LobbyPodAction></div>
      </form>
    </details>
  </LobbyPodPanel>;
}
