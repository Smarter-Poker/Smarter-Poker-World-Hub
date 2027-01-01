import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { upcomingPicks } from '../../lib/poker-near-me/lobbyGames.mjs';
import { milesFrom } from '../../lib/poker-near-me/localDiscovery.mjs';
import PokerIdentityMark from './PokerIdentityMark';
import { getVenueLogoUrl } from './pnm-utils';
import {
  DEFAULT_PERSONAL_PREFS,
  PNM_PERSONAL_PREFS_EVENT,
  exportPnmSetup,
  importPnmSetup,
  parseMoneyNumber,
  readPnmPersonalPrefs,
  rankTopPicksTonight,
  writePnmPersonalPrefs,
} from '../../lib/poker-near-me/personalRanker.mjs';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';

/**
 * Zero-Login "Upcoming Picks For You" Personal Ranker Card.
 * Stores lightweight game & buy-in preferences locally and ranks matching events.
 */
export default function TopPicksTonightCard({ tournaments = [], viewerNow, center }) {
  const [prefs, setPrefs] = useState(DEFAULT_PERSONAL_PREFS);
  const [exportStatus, setExportStatus] = useState('');
  const [showRestore, setShowRestore] = useState(false);
  const [restoreInput, setRestoreInput] = useState('');
  const [restoreStatus, setRestoreStatus] = useState('');

  useEffect(() => {
    setPrefs(readPnmPersonalPrefs());
    const onPrefsChanged = () => setPrefs(readPnmPersonalPrefs());
    window.addEventListener(PNM_PERSONAL_PREFS_EVENT, onPrefsChanged);
    window.addEventListener('storage', onPrefsChanged);
    return () => {
      window.removeEventListener(PNM_PERSONAL_PREFS_EVENT, onPrefsChanged);
      window.removeEventListener('storage', onPrefsChanged);
    };
  }, []);

  const updatePref = (patch) => {
    const next = writePnmPersonalPrefs({ ...prefs, ...patch });
    setPrefs(next);
  };

  const picks = useMemo(() => {
    if (!viewerNow || !Array.isArray(tournaments)) return [];
    const eligible = upcomingPicks(tournaments, '', Number(viewerNow)).flatMap(({row, date, time}) => {
      if (row.is_home_game || row.is_private || row.address_redacted || row.venueType === 'home_game') return [];
      const distance = center ? milesFrom(center,row) : undefined;
      if (center && !(distance <= prefs.maxDistanceMi)) return [];
      return [{...row, distance_mi:distance, startLabel:date + ' · ' + time}];
    });
    return rankTopPicksTonight(eligible, prefs, 5);
  }, [tournaments, prefs, viewerNow, center]);

  if (!Array.isArray(tournaments) || tournaments.length === 0) return null;

  const handleExportSetup = async () => {
    try {
      const json = exportPnmSetup();
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
        setExportStatus('Setup Copied');
        setTimeout(() => setExportStatus(''), 3000);
        return;
      }
      setExportStatus('Copy Unavailable');
      setTimeout(() => setExportStatus(''), 3000);
    } catch {
      setExportStatus('Copy Failed');
      setTimeout(() => setExportStatus(''), 3000);
    }
  };

  const handleRestoreSetup = () => {
    const res = importPnmSetup(restoreInput.trim());
    if (res.ok) {
      setPrefs(readPnmPersonalPrefs());
      setRestoreStatus(`Restored ${res.restored} Setting${res.restored === 1 ? '' : 's'}`);
      setRestoreInput('');
      setTimeout(() => {
        setShowRestore(false);
        setRestoreStatus('');
      }, 2200);
    } else {
      setRestoreStatus('Invalid Setup JSON');
    }
  };

  return (
    <section
      aria-label="Upcoming Picks For You"
      data-testid="top-picks-tonight-card"
      style={{
        margin: '12px 0 16px',
        padding: '14px 16px',
        borderRadius: '12px',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        background: 'radial-gradient(ellipse at top left,#1a3c65,#081728 70%)',
        boxShadow:'inset 0 1px 0 #99ceff55,0 10px 24px #0005',
        color: '#f8fafc',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#ffffff' }}>
            Upcoming Picks For You
          </h3>
          <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#cbd5e1' }}>
            Your Game · Up To ${prefs.maxBuyin}{center ? ' · Within ' + prefs.maxDistanceMi + ' Mi' : ''} · Venue Local Time
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
          {['ALL', 'NLH', 'PLO', 'MIXED'].map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={prefs.preferredGame === g ? 'true' : 'false'}
              onClick={() => updatePref({ preferredGame: g })}
              style={{
                minHeight: '44px',
                minWidth: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: prefs.preferredGame === g ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.3)',
                background: prefs.preferredGame === g ? '#0369a1' : 'rgba(30, 41, 59, 0.85)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {g === 'ALL' ? 'All Games' : g}
            </button>
          ))}
          {[150, 400, 1000].map((cap) => (
            <button
              key={cap}
              type="button"
              aria-pressed={prefs.maxBuyin === cap ? 'true' : 'false'}
              onClick={() => updatePref({ maxBuyin: cap })}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: prefs.maxBuyin === cap ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.3)',
                background: prefs.maxBuyin === cap ? '#0369a1' : 'rgba(30, 41, 59, 0.85)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Up To ${cap}
            </button>
          ))}
          <button
            type="button"
            onClick={handleExportSetup}
            data-testid="export-pnm-setup-btn"
            style={{
              minHeight: '44px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'transparent',
              color: '#e2e8f0',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {exportStatus || 'Backup Setup'}
          </button>
          <button
            type="button"
            onClick={() => { setShowRestore((prev) => !prev); setRestoreStatus(''); }}
            data-testid="restore-pnm-setup-btn"
            aria-expanded={showRestore ? 'true' : 'false'}
            style={{
              minHeight: '44px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'transparent',
              color: '#e2e8f0',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Restore Setup
          </button>
        </div>
      </div>

      {showRestore && (
        <div
          data-testid="restore-pnm-setup-panel"
          style={{
            marginBottom: '12px',
            padding: '10px 12px',
            borderRadius: '10px',
            background: 'rgba(30, 41, 59, 0.82)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            alignItems: 'center',
          }}
        >
          <input
            type="text"
            value={restoreInput}
            onChange={(e) => setRestoreInput(e.target.value)}
            placeholder="Paste Backup Setup JSON"
            aria-label="Paste Backup Setup JSON"
            style={{
              flex: '1 1 220px',
              minHeight: '44px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: '#0f172a',
              color: '#f8fafc',
              fontSize: '12px',
            }}
          />
          <button
            type="button"
            onClick={handleRestoreSetup}
            style={{
              minHeight: '44px',
              padding: '0 14px',
              borderRadius: '8px',
              border: '1px solid #38bdf8',
              background: '#0369a1',
              color: '#ffffff',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Apply Setup
          </button>
          {restoreStatus && (
            <span style={{ fontSize: '12px', color: '#7dd3fc', fontWeight: 600 }}>{restoreStatus}</span>
          )}
        </div>
      )}

      {center && <label>Maximum Distance{' '}
        <select aria-label="Maximum Pick Distance" value={prefs.maxDistanceMi}
          onChange={e=>updatePref({maxDistanceMi:Number(e.target.value)})}
          style={{minHeight:44,padding:'0 12px',color:'#fff',background:'#102847',border:'1px solid #366a99',borderRadius:12}}>
          {[...new Set([10,25,50,100,150,prefs.maxDistanceMi])].sort((a,b)=>a-b).map(mi=><option key={mi} value={mi}>{mi} Mi</option>)}
        </select>
      </label>}
      {!picks.length && <p role="status">No Upcoming Starts Match These Preferences In This Schedule.</p>}
      <div style={{ marginTop:10,display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%,220px), 1fr))', gap: '8px' }}>
        {picks.map((t, idx) => {
          const venueSlugOrId = t.venue_slug || t.venue_id;
          const buyInNum = parseMoneyNumber(t.buy_in ?? t.buyin);
          const gtdNum = parseMoneyNumber(t.guaranteed ?? t.guarantee);
          return (
            <div
              key={t.id || idx}
              style={{
                padding: '10px 12px',
                borderRadius: '10px',
                background:'linear-gradient(155deg,#214568,#071727 78%)',
                boxShadow:'inset 0 1px 0 #bfe2ff55,0 4px 10px #0004',
                border: '1px solid rgba(56, 189, 248, 0.2)',
                fontSize: '12px',
              }}
            >
              <PokerIdentityMark src={getVenueLogoUrl(t)} name={t.venue_name} size={40}/>
              <div style={{ fontWeight: 700, color: '#ffffff', marginBottom: '2px' }}>
                {t.tournament_name || t.event_name || 'Daily Tournament'}
              </div>
              <div style={{ color: '#cbd5e1', marginBottom: '6px' }}>
                {[
                  t.venue_name,
                  t.startLabel,
                  Number.isFinite(t.distance_mi) ? t.distance_mi.toFixed(1)+' Mi' : null,
                  Number.isFinite(buyInNum) && buyInNum > 0 ? `$${Math.round(buyInNum).toLocaleString()}` : null,
                  Number.isFinite(gtdNum) && gtdNum > 0 ? `$${Math.round(gtdNum).toLocaleString()} GTD` : null,
                ].filter(Boolean).join(' · ')}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {venueSlugOrId && (
                  <Link
                    href={`/hub/venues/${encodeURIComponent(venueSlugOrId)}`}
                    style={{
                      minHeight: '44px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '0 8px',
                      color: '#7dd3fc',
                      fontWeight: 600,
                      textDecoration: 'none',
                    }}
                  >
                    View Room
                  </Link>
                )}
                <Link
                  href={`/hub/bankroll-manager?view=log-session&category=tournament&venue_id=${encodeURIComponent(t.venue_id || '')}&venue_name=${encodeURIComponent(t.venue_name || '')}&buy_in=${encodeURIComponent(Number.isFinite(buyInNum) ? String(Math.round(buyInNum)) : '')}&description=${encodeURIComponent(t.tournament_name || '')}`}
                  onClick={() => trackPnmAttribution('bankroll_prefill', { surface: 'top_picks_card', venueId: t.venue_id, target: 'tournament' })}
                  style={{
                    minHeight: '44px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '0 8px',
                    color: '#6eb1e7',
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  Log Tournament
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
