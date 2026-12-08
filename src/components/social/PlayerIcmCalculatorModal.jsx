/**
 * PlayerIcmCalculatorModal
 *
 * Free, zero-paywall Malmuth-Harville ICM & Chip-Chop Tournament Deal Calculator
 * accessible directly from live club tournament cards on Smarter.Poker.
 *
 * Uses strictly approved dark-console cyan/emerald/slate palette.
 */
import React, { useState, useMemo } from 'react';
import { Calculator, X, Plus, Trash2 } from 'lucide-react';
import { computeTournamentDealBreakdown, MAX_ICM_PLAYERS } from '../../lib/social/playerIcmMath.mjs';

function buildInitialState(tournament) {
  const pool = Math.max(0, Number(tournament?.prize_pool || tournament?.guaranteed_pool || 10000));
  return {
    players: [
      { name: 'Player 1', chips: 180000 },
      { name: 'Player 2', chips: 120000 },
      { name: 'Player 3', chips: 60000 },
    ],
    prizes: [Math.round(pool * 0.5), Math.round(pool * 0.3), Math.round(pool * 0.2)],
  };
}

export default function PlayerIcmCalculatorModal({ open, onClose, tournament = null }) {
  const initial = useMemo(() => buildInitialState(tournament), [tournament]);
  const [players, setPlayers] = useState(initial.players);
  const [prizes, setPrizes] = useState(initial.prizes);
  const [saveForFirst, setSaveForFirst] = useState('0');

  const breakdown = useMemo(
    () =>
      computeTournamentDealBreakdown({
        players,
        prizes,
        saveForFirst: Number(saveForFirst) || 0,
      }),
    [players, prizes, saveForFirst]
  );

  if (!open) return null;

  const updatePlayer = (idx, field, value) => {
    setPlayers((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, [field]: field === 'chips' ? Math.max(0, Number(value) || 0) : value } : p))
    );
  };

  const updatePrize = (idx, value) => {
    setPrizes((prev) => prev.map((p, i) => (i === idx ? Math.max(0, Number(value) || 0) : p)));
  };

  const addPlayer = () => {
    if (players.length >= MAX_ICM_PLAYERS) return;
    setPlayers((prev) => [...prev, { name: `Player ${prev.length + 1}`, chips: 50000 }]);
    setPrizes((prev) => [...prev, 0]);
  };

  const removePlayer = (idx) => {
    if (players.length <= 2) return;
    setPlayers((prev) => prev.filter((_, i) => i !== idx));
    setPrizes((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div
      role="dialog"
      aria-label="Tournament ICM And Chip-Chop Calculator"
      data-testid="player-icm-calculator-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9800,
        background: 'rgba(2, 6, 23, 0.8)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(720px, 100%)',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#0F172A',
          border: '1px solid #38BDF8',
          borderRadius: 14,
          padding: 18,
          color: '#F8FAFC',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calculator size={18} color="#22D3EE" />
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
                Free Tournament ICM &amp; Chip-Chop Calculator
              </h3>
              <div style={{ fontSize: 12, color: '#94A3B8' }}>
                {tournament?.name ? `${tournament.name} · Exact Malmuth-Harville Equity` : 'Exact Malmuth-Harville Equity'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Calculator"
            style={{
              padding: 6,
              borderRadius: 8,
              border: '1px solid #334155',
              background: '#1E293B',
              color: '#CBD5E1',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>
            Save For 1st ($):
            <input
              type="number"
              min="0"
              value={saveForFirst}
              onChange={(e) => setSaveForFirst(e.target.value)}
              style={{
                width: 110,
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid #334155',
                background: '#1E293B',
                color: '#F8FAFC',
                fontSize: 13,
              }}
            />
          </label>
          <button
            type="button"
            disabled={players.length >= MAX_ICM_PLAYERS}
            onClick={addPlayer}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid #38BDF8',
              background: 'rgba(56, 189, 248, 0.14)',
              color: '#38BDF8',
              fontSize: 12,
              fontWeight: 700,
              cursor: players.length >= MAX_ICM_PLAYERS ? 'not-allowed' : 'pointer',
              opacity: players.length >= MAX_ICM_PLAYERS ? 0.5 : 1,
            }}
          >
            <Plus size={14} />
            Add Player
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 32px', gap: 8, alignItems: 'center', fontSize: 11, fontWeight: 700, color: '#94A3B8' }}>
          <div>Player</div>
          <div>Chip Stack</div>
          <div>Remaining Prize ($)</div>
          <div />
          {players.map((p, idx) => (
            <React.Fragment key={idx}>
              <input
                type="text"
                value={p.name}
                onChange={(e) => updatePlayer(idx, 'name', e.target.value)}
                style={{ padding: '7px 8px', borderRadius: 8, border: '1px solid #334155', background: '#1E293B', color: '#F8FAFC', fontSize: 12 }}
              />
              <input
                type="number"
                min="0"
                value={p.chips}
                onChange={(e) => updatePlayer(idx, 'chips', e.target.value)}
                style={{ padding: '7px 8px', borderRadius: 8, border: '1px solid #334155', background: '#1E293B', color: '#F8FAFC', fontSize: 12 }}
              />
              <input
                type="number"
                min="0"
                value={prizes[idx] ?? 0}
                onChange={(e) => updatePrize(idx, e.target.value)}
                style={{ padding: '7px 8px', borderRadius: 8, border: '1px solid #334155', background: '#1E293B', color: '#F8FAFC', fontSize: 12 }}
              />
              <button
                type="button"
                disabled={players.length <= 2}
                onClick={() => removePlayer(idx)}
                aria-label={`Remove ${p.name}`}
                style={{
                  padding: 6,
                  borderRadius: 6,
                  border: '1px solid #334155',
                  background: '#1E293B',
                  color: '#94A3B8',
                  cursor: players.length <= 2 ? 'not-allowed' : 'pointer',
                  opacity: players.length <= 2 ? 0.4 : 1,
                }}
              >
                <Trash2 size={13} />
              </button>
            </React.Fragment>
          ))}
        </div>

        <div style={{ borderRadius: 10, border: '1px solid #334155', background: '#0B1324', padding: 12, overflowX: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94A3B8', marginBottom: 8 }}>
            <span>Total Pool: <strong style={{ color: '#F8FAFC' }}>${breakdown.total_prize_pool.toLocaleString()}</strong></span>
            <span>Distributable: <strong style={{ color: '#34D399' }}>${breakdown.distributable_pool.toLocaleString()}</strong></span>
            <span>Total Chips: <strong style={{ color: '#22D3EE' }}>{breakdown.total_chips.toLocaleString()}</strong></span>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #334155', color: '#94A3B8', textAlign: 'left' }}>
                <th style={{ padding: '6px 4px' }}>Player</th>
                <th style={{ padding: '6px 4px', textAlign: 'right' }}>Stack %</th>
                <th style={{ padding: '6px 4px', textAlign: 'right', color: '#34D399' }}>ICM Deal</th>
                <th style={{ padding: '6px 4px', textAlign: 'right', color: '#22D3EE' }}>Chip Chop</th>
                <th style={{ padding: '6px 4px', textAlign: 'right' }}>Even Chop</th>
              </tr>
            </thead>
            <tbody>
              {breakdown.rows.map((r, i) => (
                <tr key={i} style={{ borderBottom: '1px solid rgba(51,65,85,0.5)', color: '#F8FAFC' }}>
                  <td style={{ padding: '7px 4px', fontWeight: 700 }}>{r.name}</td>
                  <td style={{ padding: '7px 4px', textAlign: 'right', fontFamily: 'monospace' }}>{r.chip_pct.toFixed(1)}%</td>
                  <td style={{ padding: '7px 4px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, color: '#34D399' }}>
                    ${r.icm_payout.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td style={{ padding: '7px 4px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#22D3EE' }}>
                    ${r.chip_chop_payout.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td style={{ padding: '7px 4px', textAlign: 'right', fontFamily: 'monospace', color: '#CBD5E1' }}>
                    ${r.even_chop_payout.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
