/**
 * VenueLiveSnapshotBadges - Zero-PII Real-Time Room Telemetry Pills (P5-19)
 *
 * Fetches GET /api/commander/public/venue-live-snapshot?venue_id=<id> with a
 * 30-second in-memory TTL cache, AbortController cleanup, and silent fallback
 * when a venue has no active telemetry snapshot.
 *
 * UI: #SMARTERDESIGN Cobalt/Satin (#0B1426 / #1054AE / #F2F7FF), 5-locale
 * (`EN`/`ES`/`VI`/`ZH`/`KO`) support, zero PII, zero emojis, zero em/en-dashes.
 */
import { useState, useEffect } from 'react';
import { Radio, Users, Armchair, Clock, Trophy } from 'lucide-react';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';

export const SNAPSHOT_CACHE_TTL_MS = 30000;

const snapshotMemoryCache = new Map();

export function clearVenueLiveSnapshotCache() {
  snapshotMemoryCache.clear();
}

function safeNonNegativeInt(val, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

export function normalizeVenueLiveSnapshot(payload) {
  const raw = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
  if (!raw || typeof raw !== 'object') return null;

  const tablesRunning = safeNonNegativeInt(raw.tables_running ?? raw.active_tables, 0);
  const seatsOpen = safeNonNegativeInt(raw.seats_open ?? raw.open_cash_seats, 0);
  const totalWaiting = safeNonNegativeInt(raw.total_waiting ?? raw.waitlist_count, 0);

  const rawGames = Array.isArray(raw.games_summary)
    ? raw.games_summary
    : Array.isArray(raw.games_running)
      ? raw.games_running
      : [];

  const gamesSummary = rawGames
    .map((entry) => {
      if (!entry) return null;
      if (typeof entry === 'string') {
        const cleanLabel = entry.replace(/[\u2013\u2014]/g, '-').trim();
        return cleanLabel ? { label: cleanLabel, tables_running: 1, seats_open: 0, waiting_count: 0 } : null;
      }
      if (typeof entry !== 'object') return null;
      const gameType = String(entry.game_type || 'NLH').trim().toUpperCase();
      const stakes = String(entry.stakes || '').replace(/[\u2013\u2014]/g, '-').trim();
      const label = String(entry.label || (stakes ? `${stakes} ${gameType}` : gameType))
        .replace(/[\u2013\u2014]/g, '-')
        .trim();
      if (!label) return null;
      return {
        label,
        game_type: gameType,
        stakes,
        tables_running: safeNonNegativeInt(entry.tables_running, 1),
        seats_open: safeNonNegativeInt(entry.seats_open, 0),
        waiting_count: safeNonNegativeInt(entry.waiting_count, 0),
      };
    })
    .filter(Boolean);

  const rawNextTourney = raw.next_tournament
    || (Array.isArray(raw.upcoming_tournaments) ? raw.upcoming_tournaments[0] : null)
    || null;

  const nextTournament = rawNextTourney && typeof rawNextTourney === 'object'
    ? {
        id: rawNextTourney.id ?? null,
        name: String(rawNextTourney.name || 'Tournament').replace(/[\u2013\u2014]/g, '-').trim(),
        status: String(rawNextTourney.status || 'scheduled').toLowerCase(),
        buyin_amount: safeNonNegativeInt(rawNextTourney.buyin_amount, 0),
        scheduled_start: rawNextTourney.scheduled_start ? String(rawNextTourney.scheduled_start) : null,
      }
    : null;

  return {
    venue_id: raw.venue_id ?? null,
    tables_running: tablesRunning,
    seats_open: seatsOpen,
    total_waiting: totalWaiting,
    games_summary: gamesSummary,
    next_tournament: nextTournament,
    has_activity:
      tablesRunning > 0
      || seatsOpen > 0
      || totalWaiting > 0
      || gamesSummary.length > 0
      || Boolean(nextTournament),
  };
}

export async function fetchVenueLiveSnapshot(
  venueId,
  {
    signal,
    fetchImpl = typeof fetch === 'function' ? fetch : null,
    forceRefresh = false,
    nowMs = Date.now(),
  } = {}
) {
  const cleanId = String(venueId ?? '').trim();
  if (!cleanId || !/^[0-9a-zA-Z_-]{1,64}$/.test(cleanId)) {
    return null;
  }

  if (!forceRefresh) {
    const cached = snapshotMemoryCache.get(cleanId);
    if (cached && nowMs - cached.timestamp < SNAPSHOT_CACHE_TTL_MS) {
      return cached.snapshot;
    }
  }

  if (typeof fetchImpl !== 'function') {
    return null;
  }

  try {
    const url = `/api/commander/public/venue-live-snapshot?venue_id=${encodeURIComponent(cleanId)}`;
    const res = await fetchImpl(url, signal ? { signal } : undefined);
    if (!res || !res.ok) {
      return null;
    }
    const json = await res.json().catch(() => null);
    if (!json || json.success === false) {
      return null;
    }
    const normalized = normalizeVenueLiveSnapshot(json);
    snapshotMemoryCache.set(cleanId, {
      snapshot: normalized,
      timestamp: Date.now(),
    });
    return normalized;
  } catch {
    return null;
  }
}

function formatTourneyStartLabel(isoString) {
  if (!isoString) return '';
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return '';
  try {
    return new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function VenueLiveSnapshotBadges({
  venueId,
  initialSnapshot = null,
  compact = false,
  className = '',
}) {
  const { t } = usePlayerLocale();
  const [snapshot, setSnapshot] = useState(() =>
    initialSnapshot ? normalizeVenueLiveSnapshot(initialSnapshot) : null
  );

  useEffect(() => {
    if (!venueId) return undefined;
    const controller = new AbortController();
    let active = true;

    fetchVenueLiveSnapshot(venueId, { signal: controller.signal }).then((result) => {
      if (active && !controller.signal.aborted && result) {
        setSnapshot(result);
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [venueId]);

  if (!snapshot || !snapshot.has_activity) {
    return null;
  }

  const nextStart = formatTourneyStartLabel(snapshot.next_tournament?.scheduled_start);

  return (
    <div
      data-testid={`venue-live-snapshot-${venueId}`}
      aria-label={t('live_room_live_badge')}
      className={`rounded-lg bg-[#0B1426] border border-[#1054AE]/60 p-2.5 space-y-2 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#1054AE]/30 border border-[#86DAFF]/50 text-[11px] font-bold text-[#F2F7FF]">
          <Radio className="w-3 h-3 text-[#1D9BF0]" aria-hidden="true" />
          <span>{t('live_room_live_badge')}</span>
        </span>

        {snapshot.tables_running > 0 && (
          <span
            data-testid="live-snapshot-tables-pill"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0A1829] border border-[#445E77] text-[11px] font-bold text-[#F2F7FF]"
          >
            <Users className="w-3 h-3 text-[#86DAFF]" aria-hidden="true" />
            <span>{t('live_room_active_tables', { count: snapshot.tables_running })}</span>
          </span>
        )}

        {snapshot.seats_open > 0 && (
          <span
            data-testid="live-snapshot-open-seats-pill"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0A1829] border border-[#1D9BF0]/60 text-[11px] font-bold text-[#F2F7FF]"
          >
            <Armchair className="w-3 h-3 text-[#1D9BF0]" aria-hidden="true" />
            <span>{t('live_room_open_seats', { count: snapshot.seats_open })}</span>
          </span>
        )}

        {snapshot.total_waiting > 0 && (
          <span
            data-testid="live-snapshot-waiting-pill"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0A1829] border border-[#86DAFF]/50 text-[11px] font-bold text-[#86DAFF]"
          >
            <Clock className="w-3 h-3 text-[#86DAFF]" aria-hidden="true" />
            <span>{t('live_room_waiting', { count: snapshot.total_waiting })}</span>
          </span>
        )}
      </div>

      {snapshot.games_summary.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="live-snapshot-stakes-list">
          {snapshot.games_summary.slice(0, compact ? 3 : 5).map((game, idx) => (
            <span
              key={`${game.label}-${idx}`}
              className="px-2 py-0.5 rounded bg-[#0D192E] border border-[#2A4560] text-[11px] font-semibold text-[#BDD0E2]"
            >
              {game.label}
              {game.tables_running > 1 ? ` (${game.tables_running})` : ''}
            </span>
          ))}
        </div>
      )}

      {snapshot.next_tournament && (
        <div
          data-testid="live-snapshot-next-tournament"
          className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#BDD0E2] pt-1 border-t border-[#2A4560]"
        >
          <Trophy className="w-3.5 h-3.5 text-[#86DAFF] shrink-0" aria-hidden="true" />
          <span className="font-bold text-[#86DAFF]">{t('live_room_next_tourney')}:</span>
          <span className="font-semibold text-[#F2F7FF] truncate">{snapshot.next_tournament.name}</span>
          {snapshot.next_tournament.buyin_amount > 0 && (
            <span className="text-[#9FB3C8]">(${snapshot.next_tournament.buyin_amount})</span>
          )}
          {nextStart && <span className="text-[#9FB3C8]">At {nextStart}</span>}
        </div>
      )}
    </div>
  );
}
