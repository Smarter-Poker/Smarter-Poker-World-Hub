/**
 * Live Freeroll Qualification Progress Tracker (`P4-27`)
 *
 * Fetches `GET /api/commander/freerolls/my` with the signed-in player's Bearer
 * token and renders `#SMARTERDESIGN` Cobalt / Satin hours & points qualification
 * progress bars toward upcoming club freerolls. Gracefully hides with zero errors
 * when signed out or when the player has zero active freeroll tracks.
 */
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Trophy, Clock, CheckCircle, ChevronRight } from 'lucide-react';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';

function cleanAscii(value) {
  return String(value ?? '').replace(/[\u2012\u2013\u2014\u2015]/g, '-').trim();
}

export function normalizeFreerollQualificationList(rawPayload) {
  if (!rawPayload || typeof rawPayload !== 'object') return [];
  const root = rawPayload.data && typeof rawPayload.data === 'object' && !Array.isArray(rawPayload.data)
    ? rawPayload.data
    : rawPayload;

  const list = Array.isArray(root.freerolls)
    ? root.freerolls
    : Array.isArray(root.qualifications)
      ? root.qualifications
      : Array.isArray(root.items)
        ? root.items
        : Array.isArray(rawPayload.data)
          ? rawPayload.data
          : Array.isArray(rawPayload)
            ? rawPayload
            : [];

  return list
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const hoursCurrent = Number(
        item.hours_logged
        ?? item.current_hours
        ?? item.hours_played
        ?? item.player_hours
        ?? 0
      ) || 0;
      const hoursTarget = Number(
        item.hours_required
        ?? item.target_hours
        ?? item.min_hours
        ?? item.qualification_hours
        ?? 0
      ) || 0;

      const pointsCurrent = Number(
        item.points_earned
        ?? item.current_points
        ?? item.player_points
        ?? 0
      ) || 0;
      const pointsTarget = Number(
        item.points_required
        ?? item.target_points
        ?? item.min_points
        ?? item.qualification_points
        ?? 0
      ) || 0;

      const metricType = hoursTarget > 0 || (pointsTarget <= 0 && String(item.qualification_type || '').toLowerCase() !== 'points')
        ? 'hours'
        : 'points';

      const currentVal = metricType === 'hours' ? Number(hoursCurrent.toFixed(1)) : Math.round(pointsCurrent);
      const targetVal = metricType === 'hours' ? Number(hoursTarget.toFixed(1)) : Math.round(pointsTarget);

      let pct = Number(item.progress_pct ?? item.percent_complete);
      if (!Number.isFinite(pct)) {
        pct = targetVal > 0 ? Math.min(100, Math.round((currentVal / targetVal) * 100)) : (item.qualified ? 100 : 0);
      }
      const clampedPct = Math.max(0, Math.min(100, Math.round(pct)));
      const isQualified = Boolean(
        item.qualified === true
        || item.is_qualified === true
        || item.status === 'qualified'
        || (targetVal > 0 && currentVal >= targetVal)
      );

      const prizeRaw = item.prize_pool_cents != null
        ? Number(item.prize_pool_cents) / 100
        : Number(item.prize_pool ?? item.guarantee ?? item.guaranteed_prize_pool ?? 0);
      const prizePoolUsd = Number.isFinite(prizeRaw) && prizeRaw > 0 ? prizeRaw : 0;

      return {
        id: String(item.id || item.freeroll_id || `freeroll-${idx}`),
        tournament_id: item.tournament_id || null,
        name: cleanAscii(item.name || item.title || item.freeroll_name || 'Club Loyalty Freeroll'),
        venue_name: cleanAscii(item.venue_name || item.poker_venues?.name || 'Club Commander Room'),
        scheduled_at: item.scheduled_at || item.start_time || item.tournament_date || null,
        metric_type: metricType,
        current_value: currentVal,
        target_value: targetVal,
        progress_pct: isQualified ? 100 : clampedPct,
        qualified: isQualified,
        prize_pool_usd: prizePoolUsd,
      };
    })
    .filter(Boolean);
}

export default function FreerollQualificationCard({ className = '' }) {
  const { t } = usePlayerLocale();
  const [freerolls, setFreerolls] = useState([]);

  useEffect(() => {
    let active = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;

    (async () => {
      try {
        let token = typeof getAccessToken === 'function' ? getAccessToken() : null;
        if (!token && typeof getFreshAccessToken === 'function') {
          token = await getFreshAccessToken().catch(() => null);
        }
        if (!token || !active) return;

        const res = await fetch('/api/commander/freerolls/my', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (!active || !res.ok) return;
        const json = await res.json().catch(() => null);
        if (!active || !json) return;
        setFreerolls(normalizeFreerollQualificationList(json).slice(0, 4));
      } catch {
        /* signed-out or unavailable freeroll feed stays hidden cleanly */
      }
    })();

    return () => {
      active = false;
      if (controller) controller.abort();
    };
  }, []);

  if (!Array.isArray(freerolls) || freerolls.length === 0) {
    return null;
  }

  return (
    <section
      data-testid="freeroll-qualification-card"
      aria-labelledby="freeroll-qualification-heading"
      className={`rounded-2xl bg-[#0A192F] border border-[#445E77] p-4 space-y-3.5 ${className}`.trim()}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#1054AE]/25 border border-[#86DAFF]/50 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5 text-[#86DAFF]" aria-hidden="true" />
          </div>
          <div>
            <h2 id="freeroll-qualification-heading" className="text-base font-bold text-[#F2F7FF]">
              {t('freeroll_tracker_title')}
            </h2>
            <p className="text-xs text-[#D7E5F8]/80">
              Verified Live Cash Hours &amp; Loyalty Points Toward Club Freeroll Seats
            </p>
          </div>
        </div>
        <Link
          href="/hub/commander/tournaments"
          className="min-h-[44px] inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#040D18] border border-[#445E77] hover:border-[#86DAFF] text-xs font-bold text-[#D7E5F8] transition-colors"
        >
          <span>All Events</span>
          <ChevronRight className="w-3.5 h-3.5 text-[#86DAFF]" aria-hidden="true" />
        </Link>
      </div>

      <div className="space-y-3">
        {freerolls.map((fr) => {
          const unitLabel = fr.metric_type === 'hours' ? 'Hours' : 'Points';
          const progressText = fr.target_value > 0
            ? `${fr.current_value} / ${fr.target_value} ${unitLabel}`
            : `${fr.current_value} ${unitLabel} Logged`;
          const targetHref = fr.tournament_id
            ? `/hub/commander/tournament-hub?id=${encodeURIComponent(String(fr.tournament_id))}`
            : '/hub/commander/tournaments';

          return (
            <div
              key={fr.id}
              data-testid={`freeroll-track-row-${fr.id}`}
              className="rounded-xl bg-[#040D18] border border-[#2A4560] p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={targetHref} className="text-sm font-bold text-[#F2F7FF] hover:text-[#86DAFF] transition-colors block truncate">
                    {fr.name}
                  </Link>
                  <p className="text-xs text-[#9FB3C8] truncate">
                    {fr.venue_name}
                    {fr.prize_pool_usd > 0 ? ` · $${fr.prize_pool_usd.toLocaleString('en-US')} Prize Pool` : ''}
                  </p>
                </div>

                {fr.qualified ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#10B981]/20 border border-[#10B981]/60 text-[#10B981] text-xs font-extrabold shrink-0">
                    <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Qualified</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1054AE]/30 border border-[#86DAFF]/50 text-[#D7E5F8] text-xs font-bold shrink-0">
                    <Clock className="w-3.5 h-3.5 text-[#86DAFF]" aria-hidden="true" />
                    <span>{`${fr.progress_pct}%`}</span>
                  </span>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-[#D7E5F8] mb-1.5">
                  <span>{progressText}</span>
                  <span>{fr.qualified ? 'Seat Unlocked' : `${Math.max(0, Number((fr.target_value - fr.current_value).toFixed(1)))} ${unitLabel} Remaining`}</span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${fr.name} Qualification Progress`}
                  aria-valuenow={fr.progress_pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="w-full h-2.5 rounded-full bg-[#0A192F] border border-[#2A4560] overflow-hidden"
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${fr.progress_pct}%`,
                      background: fr.qualified
                        ? 'linear-gradient(90deg, #1054AE, #10B981)'
                        : 'linear-gradient(90deg, #1054AE, #5AA9FF)',
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
