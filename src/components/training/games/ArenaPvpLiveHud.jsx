import React, { useEffect, useMemo, useRef, useState } from 'react';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';
import { supabase } from '../../../lib/supabase';
import { countLabel } from '../../../lib/format/countLabel.mjs';

function formatCountdown(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function ArenaPvpLiveHud({
  matchCode = '',
  userId = '',
  heroHandsCompleted = 0,
  totalHands = 10,
  heroAccuracyPct = 100,
  shotClockSec = 15,
}) {
  const cleanCode = String(matchCode || '').trim().toUpperCase();
  const [matchRecord, setMatchRecord] = useState(null);
  const [opponentProgress, setOpponentProgress] = useState({
    name: 'Opponent',
    handsCompleted: 0,
    accuracyPct: null,
  });
  const [secondsLeft, setSecondsLeft] = useState(() => Math.max(15, (Number(totalHands) || 10) * (Number(shotClockSec) || 15)));
  const [connected, setConnected] = useState(false);
  const channelRef = useRef(null);

  useEffect(() => {
    if (!cleanCode) return undefined;
    const controller = new AbortController();

    const hydrateMatch = async () => {
      if (typeof window === 'undefined' || !getAccessToken()) return;
      try {
        const res = await authedFetch('/api/training/pvp-match', { signal: controller.signal });
        if (controller.signal.aborted || !res.ok) return;
        const json = await res.json().catch(() => null);
        if (controller.signal.aborted || !json?.success) return;
        const allMatches = [
          ...(Array.isArray(json.myMatches) ? json.myMatches : []),
          ...(Array.isArray(json.openRooms) ? json.openRooms : []),
        ];
        const found = allMatches.find(
          (m) => String(m?.match_code || '').trim().toUpperCase() === cleanCode,
        );
        if (!found) return;
        setMatchRecord(found);
        const isChallenger = Boolean(userId && String(found.challenger_id || '') === String(userId));
        const oppScore = isChallenger ? found.opponent_score : found.challenger_score;
        const handTarget = Number(found.hand_count) || Number(totalHands) || 10;
        if (Number.isFinite(Number(oppScore)) && Number(oppScore) > 0) {
          const oppAcc = Math.round((Number(oppScore) / Math.max(1, handTarget)) * 100);
          setOpponentProgress((prev) => ({
            ...prev,
            handsCompleted: Math.max(prev.handsCompleted, Number(oppScore)),
            accuracyPct: Math.max(0, Math.min(100, oppAcc)),
          }));
        }
        if (found.created_at) {
          const startedMs = Date.parse(found.created_at);
          const totalWindowSec = handTarget * (Number(found.shot_clock_sec) || Number(shotClockSec) || 15);
          if (Number.isFinite(startedMs)) {
            const elapsedSec = Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
            setSecondsLeft(Math.max(0, totalWindowSec - elapsedSec));
          }
        }
      } catch (_) {
        // Non-blocking PvP initial hydration
      }
    };

    void hydrateMatch();

    let channel = null;
    if (typeof window !== 'undefined' && supabase && typeof supabase.channel === 'function') {
      try {
        channel = supabase
          .channel(`training-pvp-arena-${cleanCode}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'training_pvp_matches',
              filter: `match_code=eq.${cleanCode}`,
            },
            (payload) => {
              if (controller.signal.aborted) return;
              const nextRow = payload?.new;
              if (!nextRow) return;
              setMatchRecord(nextRow);
              const isChallenger = Boolean(userId && String(nextRow.challenger_id || '') === String(userId));
              const oppScore = isChallenger ? nextRow.opponent_score : nextRow.challenger_score;
              const handTarget = Number(nextRow.hand_count) || Number(totalHands) || 10;
              if (Number.isFinite(Number(oppScore))) {
                const oppAcc = Math.round((Number(oppScore) / Math.max(1, handTarget)) * 100);
                setOpponentProgress((prev) => ({
                  ...prev,
                  handsCompleted: Math.max(prev.handsCompleted, Number(oppScore)),
                  accuracyPct: Math.max(0, Math.min(100, oppAcc)),
                }));
              }
            },
          )
          .on('broadcast', { event: 'pvp-progress' }, (msg) => {
            if (controller.signal.aborted) return;
            const data = msg?.payload;
            if (!data || (userId && String(data.userId || '') === String(userId))) return;
            setOpponentProgress((prev) => ({
              name: data.name || prev.name,
              handsCompleted: Number.isFinite(Number(data.handsCompleted))
                ? Math.max(0, Number(data.handsCompleted))
                : prev.handsCompleted,
              accuracyPct: Number.isFinite(Number(data.accuracyPct))
                ? Math.max(0, Math.min(100, Math.round(Number(data.accuracyPct))))
                : prev.accuracyPct,
            }));
          })
          .subscribe((status) => {
            if (!controller.signal.aborted) {
              setConnected(status === 'SUBSCRIBED');
            }
          });
        channelRef.current = channel;
      } catch (_) {
        setConnected(false);
      }
    }

    return () => {
      controller.abort();
      channelRef.current = null;
      if (channel && supabase && typeof supabase.removeChannel === 'function') {
        try {
          supabase.removeChannel(channel);
        } catch (_) {
          // Ignore cleanup errors
        }
      }
    };
  }, [cleanCode, userId, totalHands, shotClockSec]);

  useEffect(() => {
    if (!cleanCode) return undefined;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [cleanCode]);

  useEffect(() => {
    if (!cleanCode || !channelRef.current || !connected) return;
    try {
      void channelRef.current.send({
        type: 'broadcast',
        event: 'pvp-progress',
        payload: {
          userId: userId || 'guest',
          handsCompleted: Number(heroHandsCompleted) || 0,
          accuracyPct: Math.round(Number(heroAccuracyPct) || 0),
        },
      });
    } catch (_) {
      // Non-blocking broadcast
    }
  }, [cleanCode, userId, heroHandsCompleted, heroAccuracyPct, connected]);

  const effectiveTotalHands = Number(matchRecord?.hand_count) || Number(totalHands) || 10;
  const heroAccRounded = Math.max(0, Math.min(100, Math.round(Number(heroAccuracyPct) || 0)));
  const oppAccRounded = opponentProgress.accuracyPct;
  const accuracyDelta = useMemo(() => {
    if (oppAccRounded === null || oppAccRounded === undefined) return null;
    return heroAccRounded - oppAccRounded;
  }, [heroAccRounded, oppAccRounded]);

  if (!cleanCode) return null;

  const deltaColor = accuracyDelta === null
    ? '#94A3B8'
    : accuracyDelta > 0
      ? '#22C55E'
      : accuracyDelta < 0
        ? '#EF4444'
        : '#38BDF8';

  return (
    <div
      data-arena-pvp-live-hud="true"
      data-pvp-match-code={cleanCode}
      data-pvp-channel-connected={String(connected)}
      role="region"
      aria-label="PvP Blitz Live Match Status"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 10,
        padding: '8px 12px',
        margin: '4px 8px',
        borderRadius: 8,
        background: 'rgba(6, 20, 36, 0.92)',
        border: '1px solid #00D4FF',
        color: '#E4E6EB',
        fontSize: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span
          style={{
            padding: '2px 8px',
            borderRadius: 6,
            background: 'rgba(0, 212, 255, 0.18)',
            border: '1px solid #00D4FF',
            color: '#00D4FF',
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          {`PvP Blitz | ${cleanCode}`}
        </span>
        <span style={{ color: '#E4E6EB', fontWeight: 700, fontSize: 12 }}>
          {`Hero: ${countLabel(heroHandsCompleted, 'Hand')} / ${effectiveTotalHands} (${heroAccRounded}%)`}
        </span>
        <span style={{ color: '#94A3B8', fontWeight: 700, fontSize: 12 }}>
          {`${opponentProgress.name}: ${countLabel(opponentProgress.handsCompleted, 'Hand')} / ${effectiveTotalHands}${oppAccRounded !== null ? ` (${oppAccRounded}%)` : ''}`}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span
          data-pvp-accuracy-delta={accuracyDelta === null ? 'pending' : String(accuracyDelta)}
          style={{
            padding: '2px 8px',
            borderRadius: 6,
            background: 'rgba(15, 23, 42, 0.8)',
            border: `1px solid ${deltaColor}`,
            color: deltaColor,
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          {accuracyDelta === null
            ? 'Accuracy Delta: Syncing'
            : `Accuracy Delta: ${accuracyDelta > 0 ? '+' : ''}${accuracyDelta}%`}
        </span>
        <span
          data-pvp-countdown={String(secondsLeft)}
          style={{
            padding: '2px 8px',
            borderRadius: 6,
            background: secondsLeft <= 30 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(56, 189, 248, 0.16)',
            border: `1px solid ${secondsLeft <= 30 ? '#EF4444' : '#38BDF8'}`,
            color: secondsLeft <= 30 ? '#EF4444' : '#38BDF8',
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          {`Clock: ${formatCountdown(secondsLeft)}`}
        </span>
      </div>
    </div>
  );
}
