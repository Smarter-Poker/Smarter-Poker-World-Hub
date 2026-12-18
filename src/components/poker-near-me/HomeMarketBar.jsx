import { mapPoint } from '../../lib/poker-near-me/mapPoint.mjs';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  TRAVEL_HUB_PRESETS,
  readSavedHomeMarket,
  saveHomeMarket,
  clearSavedHomeMarket,
} from '../../lib/poker-near-me/homeMarket.mjs';
import {
  PNM_DISTANCE_UNIT_EVENT,
  PNM_DISTANCE_UNIT_STORAGE_KEY,
  readDistanceUnit,
  writeDistanceUnit,
} from '../../lib/poker-near-me/constants.mjs';
import { PNM_HOME_MARKET_EVENT } from '../../lib/poker-near-me/personalRanker.mjs';
import CasinoFloorModeToggle from './CasinoFloorModeToggle';

/**
 * Saved Home Market & One-Tap Travel Mode Bar for the Poker Near Me lobby.
 * Lets players save their current market and switch into major US poker hubs
 * in one tap without fighting browser geolocation prompts.
 */
export default function HomeMarketBar({ currentLocation, currentCity, currentState, onSelectMarket }) {
  const [savedHome, setSavedHome] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [distanceUnit, setDistanceUnit] = useState('mi');

  useEffect(() => {
    setSavedHome(readSavedHomeMarket());
    setDistanceUnit(readDistanceUnit());
    const onUnitChanged = (e) => {
      if (e?.detail?.unit) setDistanceUnit(e.detail.unit === 'km' ? 'km' : 'mi');
      else setDistanceUnit(readDistanceUnit());
    };
    const onMarketChanged = () => setSavedHome(readSavedHomeMarket());
    const onStorage = (e) => {
      if (!e || e.key === null || e.key === PNM_DISTANCE_UNIT_STORAGE_KEY) {
        setDistanceUnit(readDistanceUnit());
      }
      if (!e || e.key === null || e.key === 'sp_pnm_home_market_v1') {
        setSavedHome(readSavedHomeMarket());
      }
    };
    window.addEventListener(PNM_DISTANCE_UNIT_EVENT, onUnitChanged);
    window.addEventListener(PNM_HOME_MARKET_EVENT, onMarketChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(PNM_DISTANCE_UNIT_EVENT, onUnitChanged);
      window.removeEventListener(PNM_HOME_MARKET_EVENT, onMarketChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const handleUnitChange = (unit) => {
    const next = writeDistanceUnit(unit);
    setDistanceUnit(next);
  };

  // Keep the active highlight synchronized with the actual active market when GPS/manual search changes
  useEffect(() => {
    const cityNorm = String(currentCity || '').trim().toLowerCase();
    const stateNorm = String(currentState || '').trim().toUpperCase();
    if (!cityNorm && !stateNorm) {
      setActiveId(null);
      return;
    }
    if (
      savedHome
      && String(savedHome.city || '').trim().toLowerCase() === cityNorm
      && String(savedHome.state || '').trim().toUpperCase() === stateNorm
    ) {
      setActiveId('saved-home');
      return;
    }
    const matched = TRAVEL_HUB_PRESETS.find(
      (p) => String(p.city || '').trim().toLowerCase() === cityNorm
        && String(p.state || '').trim().toUpperCase() === stateNorm,
    );
    setActiveId(matched ? matched.id : null);
  }, [currentCity, currentState, savedHome]);

  const handleSelectPreset = (preset) => {
    setActiveId(preset.id);
    if (preset.defaultUnit === 'km' || preset.defaultUnit === 'mi') {
      handleUnitChange(preset.defaultUnit);
    }
    if (typeof onSelectMarket === 'function') {
      onSelectMarket(preset);
    }
    fetch('/api/poker/search-telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'hub_preset_selected',
        surface: 'lobby',
        query_bucket: preset.id,
        state_code: preset.state,
      }),
    }).catch(() => {});
  };

  const handleSaveCurrentAsHome = () => {
    if (!mapPoint(currentLocation)) return;
    const market = {
      label: [currentCity, currentState].filter(Boolean).join(', ') || 'My Home Market',
      city: currentCity || '',
      state: currentState || '',
      lat: Number(currentLocation.lat),
      lng: Number(currentLocation.lng),
      radius: 50,
    };
    if (saveHomeMarket(market)) {
      setSavedHome(readSavedHomeMarket());
    }
  };

  const handleClearHome = () => {
    clearSavedHomeMarket();
    setSavedHome(null);
  };

  return (
    <div className="pnm-hm-bar" role="region" aria-label="Travel Mode And Home Market Presets">
      <div className="pnm-hm-row">
        <span className="pnm-hm-label">Travel Mode:</span>
        {savedHome && (
          <button
            type="button"
            className={`pnm-hm-chip pnm-hm-chip-home ${activeId === 'saved-home' ? 'pnm-hm-chip-active' : ''}`}
            onClick={() => handleSelectPreset({ ...savedHome, id: 'saved-home' })}
          >
            Home: {savedHome.label}
          </button>
        )}
        {TRAVEL_HUB_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`pnm-hm-chip ${activeId === preset.id ? 'pnm-hm-chip-active' : ''}`}
            onClick={() => handleSelectPreset(preset)}
          >
            {preset.label}
          </button>
        ))}
        {currentLocation && !savedHome && (
          <button type="button" className="pnm-hm-action" onClick={handleSaveCurrentAsHome}>
            Save Home Market
          </button>
        )}
        {savedHome && (
          <button type="button" className="pnm-hm-action" onClick={handleClearHome}>
            Clear Home
          </button>
        )}
        <div className="pnm-hm-unit-group" role="group" aria-label="Distance Unit">
          <button
            type="button"
            className={`pnm-hm-unit-btn ${distanceUnit === 'mi' ? 'pnm-hm-unit-active' : ''}`}
            aria-pressed={distanceUnit === 'mi' ? 'true' : 'false'}
            onClick={() => handleUnitChange('mi')}
          >
            Mi
          </button>
          <button
            type="button"
            className={`pnm-hm-unit-btn ${distanceUnit === 'km' ? 'pnm-hm-unit-active' : ''}`}
            aria-pressed={distanceUnit === 'km' ? 'true' : 'false'}
            onClick={() => handleUnitChange('km')}
          >
            Km
          </button>
        </div>
        <CasinoFloorModeToggle />
        <Link href="/hub/poker-near-me/compare" className="pnm-hm-compare">
          Compare Rooms
        </Link>
      </div>

      <style jsx>{`
        .pnm-hm-bar {
          margin: 10px 0 14px;
          padding: 10px 12px;
          border-radius: 10px;
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid rgba(148, 163, 184, 0.2);
        }
        .pnm-hm-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .pnm-hm-label {
          font-size: 12px;
          font-weight: 700;
          color: #94a3b8;
        }
        .pnm-hm-chip,
        .pnm-hm-action,
        .pnm-hm-compare {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          padding: 0 12px;
          border-radius: 999px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          text-decoration: none;
        }
        .pnm-hm-chip {
          background: rgba(30, 41, 59, 0.9);
          border: 1px solid rgba(148, 163, 184, 0.25);
          color: #e2e8f0;
        }
        .pnm-hm-chip-home {
          border-color: rgba(16, 185, 129, 0.45);
          color: #6ee7b7;
        }
        .pnm-hm-chip-active {
          background: rgba(2, 132, 199, 0.28);
          border-color: #38bdf8;
          color: #ffffff;
        }
        .pnm-hm-action {
          background: transparent;
          border: 1px dashed rgba(148, 163, 184, 0.4);
          color: #cbd5e1;
        }
        .pnm-hm-unit-group {
          display: inline-flex;
          align-items: center;
          border-radius: 999px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          overflow: hidden;
          margin-left: auto;
        }
        .pnm-hm-unit-btn {
          min-height: 44px;
          min-width: 44px;
          padding: 0 12px;
          border: 0;
          background: transparent;
          color: #cbd5e1;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .pnm-hm-unit-active {
          background: #0369a1;
          color: #ffffff;
        }
        .pnm-hm-compare {
          background: rgba(2, 132, 199, 0.2);
          border: 1px solid rgba(56, 189, 248, 0.4);
          color: #7dd3fc;
        }
      `}</style>
    </div>
  );
}
