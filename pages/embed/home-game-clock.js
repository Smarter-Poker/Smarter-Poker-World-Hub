/**
 * Embeddable Zero-Cookie Home Game Tournament Blind Clock & Chip Calculator
 * ============================================================================
 * Route: /embed/home-game-clock
 *
 * Designed for iframe embedding on poker blogs, college club pages, Meetup
 * groups, and home game community forums. Zero cookies, zero DB writes on load,
 * edge-cached SSR HTML, and canonical attribution to /start/home-game.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  buildPoweredByOrganizerUrl,
  calculateHomeGamePlan,
} from '../../src/lib/growth/pokerLeadEngine.mjs';
import {
  announceBlindLevel,
  playBlindClockChime,
} from '../../src/lib/growth/blindClockAudio.mjs';

export async function getServerSideProps({ res }) {
  setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });
  return { props: {} };
}

const EMBED_SNIPPET =
  '<iframe src="https://smarter.poker/embed/home-game-clock" title="Smarter.Poker Home Game Blind Clock And Chip Calculator" width="100%" height="640" style="border:0;border-radius:12px;overflow:hidden;" loading="lazy"></iframe>';

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function EmbedHomeGameClockWidget() {
  const [players, setPlayers] = useState(9);
  const [durationHours, setDurationHours] = useState(3.5);
  const [smallestChip, setSmallestChip] = useState(25);
  const [levelIdx, setLevelIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(20 * 60);
  const [running, setRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const soundEnabledRef = useRef(false);
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const plan = useMemo(
    () =>
      calculateHomeGamePlan({
        players,
        buyIn: 40,
        durationHours,
        smallestChip,
      }),
    [players, durationHours, smallestChip]
  );

  useEffect(() => {
    if (!running) {
      const lvl = plan.blindLevels[levelIdx] || plan.blindLevels[0];
      if (lvl) setSecondsLeft(lvl.minutes * 60);
    }
  }, [plan.levelMinutes]);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev === 61 && soundEnabledRef.current) {
          playBlindClockChime('warning_60s');
        }
        if (prev > 1) return prev - 1;
        setLevelIdx((idx) => {
          const nextIdx = Math.min(plan.blindLevels.length - 1, idx + 1);
          const nextLvl = plan.blindLevels[nextIdx] || plan.blindLevels[plan.blindLevels.length - 1];
          setSecondsLeft((nextLvl?.minutes || 20) * 60);
          if (soundEnabledRef.current && nextLvl) {
            playBlindClockChime('level_up');
            announceBlindLevel({
              level: nextLvl.level,
              smallBlind: nextLvl.smallBlind,
              bigBlind: nextLvl.bigBlind,
              ante: nextLvl.ante || 0,
              lang: 'en',
            });
          }
          return nextIdx;
        });
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, plan.blindLevels]);

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'embed_home_game_clock',
        vertical: 'home_games',
      }),
    []
  );

  const activeLevel = plan.blindLevels[levelIdx] || plan.blindLevels[0];
  const nextLevel = plan.blindLevels[levelIdx + 1] || null;

  const selectLevel = (nextIdx) => {
    const clamped = Math.max(0, Math.min(plan.blindLevels.length - 1, nextIdx));
    setLevelIdx(clamped);
    const lvl = plan.blindLevels[clamped];
    setSecondsLeft((lvl?.minutes || 20) * 60);
  };

  const handleCopyEmbed = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(EMBED_SNIPPET)
        .then(() => {
          setCopiedEmbed(true);
          window.setTimeout(() => setCopiedEmbed(false), 2600);
        })
        .catch(() => {});
    }
  };

  return (
    <>
      <Head>
        <title>Embed Home Game Blind Clock | Smarter.Poker</title>
        <meta
          name="description"
          content="Embeddable Zero-Cookie Home Poker Tournament Blind Clock And Starting Chip Stack Calculator Widget Powered By Smarter.Poker."
        />
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href="https://smarter.poker/start/home-game" />
      </Head>

      <div
        style={{
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          background: '#070b14',
          color: '#f8fafc',
          padding: '16px',
          minHeight: '100vh',
          boxSizing: 'border-box',
          display: 'grid',
          gap: '14px',
        }}
      >
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            paddingBottom: '10px',
            borderBottom: '1px solid rgba(56, 189, 248, 0.28)',
          }}
        >
          <div>
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
              Zero-Cookie Interactive Poker Host Widget
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
              Home Game Blind Clock And Chip Stack Planner
            </h1>
          </div>

          <a
            href="https://smarter.poker/start/home-game"
            target="_blank"
            rel="noopener"
            style={{
              minHeight: '42px',
              padding: '0 14px',
              borderRadius: '10px',
              background: '#00d4ff',
              color: '#070b14',
              fontSize: '13.5px',
              fontWeight: 900,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            Open Full Tool On Smarter.Poker
          </a>
        </header>

        {/* LIVE BLIND TIMER CARD */}
        <section
          style={{
            background: '#111827',
            border: '1px solid rgba(16, 185, 129, 0.4)',
            borderRadius: '16px',
            padding: '16px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#34d399', textTransform: 'uppercase' }}>
            {`Blind Level ${activeLevel?.level || 1} Of ${plan.blindLevels.length}`}
          </div>
          <div
            style={{
              fontSize: 'clamp(42px, 9vw, 64px)',
              fontWeight: 900,
              fontVariantNumeric: 'tabular-nums',
              color: running ? '#34d399' : '#ffffff',
              margin: '4px 0',
            }}
          >
            {formatClock(secondsLeft)}
          </div>
          <div style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8', marginBottom: '4px' }}>
            {`${activeLevel?.smallBlind?.toLocaleString()} / ${activeLevel?.bigBlind?.toLocaleString()}`}
            {activeLevel?.ante ? ` (BB Ante ${activeLevel.ante.toLocaleString()})` : ''}
          </div>
          <div style={{ fontSize: '13px', color: '#cbd5e1', marginBottom: '12px' }}>
            {nextLevel
              ? `Next Level ${nextLevel.level}: ${nextLevel.smallBlind.toLocaleString()} / ${nextLevel.bigBlind.toLocaleString()}`
              : 'Final Scheduled Level'}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              style={{
                minHeight: '42px',
                padding: '0 18px',
                borderRadius: '10px',
                border: 'none',
                background: running ? '#00d4ff' : '#10b981',
                color: '#070b14',
                fontWeight: 900,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              {running ? 'Pause Clock' : 'Start Clock'}
            </button>
            <button
              type="button"
              onClick={() => selectLevel(levelIdx - 1)}
              disabled={levelIdx === 0}
              style={{
                minHeight: '42px',
                padding: '0 12px',
                borderRadius: '10px',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                background: '#070b14',
                color: '#e2e8f0',
                fontWeight: 700,
                cursor: levelIdx === 0 ? 'not-allowed' : 'pointer',
                opacity: levelIdx === 0 ? 0.5 : 1,
              }}
            >
              Prev Level
            </button>
            <button
              type="button"
              onClick={() => selectLevel(levelIdx + 1)}
              disabled={levelIdx >= plan.blindLevels.length - 1}
              style={{
                minHeight: '42px',
                padding: '0 12px',
                borderRadius: '10px',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                background: '#070b14',
                color: '#e2e8f0',
                fontWeight: 700,
                cursor: levelIdx >= plan.blindLevels.length - 1 ? 'not-allowed' : 'pointer',
                opacity: levelIdx >= plan.blindLevels.length - 1 ? 0.5 : 1,
              }}
            >
              Next Level
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next && activeLevel) {
                  playBlindClockChime('level_up');
                  announceBlindLevel({
                    level: activeLevel.level,
                    smallBlind: activeLevel.smallBlind,
                    bigBlind: activeLevel.bigBlind,
                    ante: activeLevel.ante || 0,
                    lang: 'en',
                  });
                }
              }}
              style={{
                minHeight: '42px',
                padding: '0 12px',
                borderRadius: '10px',
                border: soundEnabled ? '1.5px solid #10b981' : '1px solid rgba(255, 255, 255, 0.16)',
                background: soundEnabled ? 'rgba(16, 185, 129, 0.18)' : '#070b14',
                color: soundEnabled ? '#34d399' : '#cbd5e1',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {soundEnabled ? 'Sound & Voice Alerts: On' : 'Sound & Voice Alerts: Off'}
            </button>
          </div>
        </section>

        {/* CONTROLS + CHIP STACKS */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
            gap: '12px',
          }}
        >
          <div
            style={{
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '14px',
              padding: '14px',
              display: 'grid',
              gap: '10px',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700 }}>
                <label htmlFor="emb-hg-players">Players</label>
                <span style={{ color: '#34d399' }}>{`${plan.players} (${plan.tablesNeeded} Table)`}</span>
              </div>
              <input
                id="emb-hg-players"
                type="range"
                min="4"
                max="54"
                value={players}
                onChange={(e) => setPlayers(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#10b981' }}
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700 }}>
                <label htmlFor="emb-hg-hours">Duration (Hours)</label>
                <span style={{ color: '#38bdf8' }}>{`${durationHours}h (${plan.levelMinutes}m)`}</span>
              </div>
              <input
                id="emb-hg-hours"
                type="range"
                min="2"
                max="6"
                step="0.5"
                value={durationHours}
                onChange={(e) => setDurationHours(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#00d4ff' }}
              />
            </div>

            <div>
              <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>
                Smallest Chip Denomination
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
                {[1, 5, 25, 100].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSmallestChip(d)}
                    style={{
                      minHeight: '36px',
                      borderRadius: '8px',
                      border: smallestChip === d ? '2px solid #10b981' : '1px solid rgba(255, 255, 255, 0.14)',
                      background: smallestChip === d ? 'rgba(16, 185, 129, 0.18)' : '#070b14',
                      color: smallestChip === d ? '#34d399' : '#e2e8f0',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div
            style={{
              background: '#111827',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '14px',
              padding: '14px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px' }}>
              <span style={{ fontWeight: 800, color: '#cbd5e1' }}>Starting Stack</span>
              <span style={{ fontWeight: 900, color: '#34d399' }}>{`${plan.startingStack.toLocaleString()} Chips`}</span>
            </div>
            <div style={{ display: 'grid', gap: '6px' }}>
              {plan.chipsPerPlayer.map((c) => (
                <div
                  key={c.denom}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '12.5px',
                    padding: '6px 10px',
                    borderRadius: '8px',
                    background: '#070b14',
                  }}
                >
                  <span style={{ fontWeight: 700 }}>{`${c.color} (${c.denom})`}</span>
                  <span style={{ fontWeight: 800, color: '#38bdf8' }}>{`${c.count}x = ${c.subtotal.toLocaleString()}`}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <footer
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            paddingTop: '10px',
            borderTop: '1px solid rgba(148, 163, 184, 0.18)',
            fontSize: '12.5px',
            color: '#cbd5e1',
          }}
        >
          <button
            type="button"
            onClick={handleCopyEmbed}
            style={{
              minHeight: '40px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: 'rgba(56, 189, 248, 0.12)',
              color: '#38bdf8',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {copiedEmbed ? 'Embed Code Copied' : 'Copy Free Embed Code'}
          </button>

          <a
            href={poweredByHref}
            target="_blank"
            rel="noopener"
            style={{ color: '#34d399', fontWeight: 800, textDecoration: 'none' }}
          >
            Powered By Smarter.Poker - Unlock Live Mobile Pocket Clock & Printable QR Table-Tents
          </a>
        </footer>
      </div>
    </>
  );
}
