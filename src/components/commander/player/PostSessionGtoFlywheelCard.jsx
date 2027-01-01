/**
 * Live-to-Online Smarter.Poker GTO Hand Analyzer & Personalized Leak-Drill
 * Post-Session Flywheel Card (#22)
 *
 * Mounted on:
 *   - `/hub/commander/history`
 *   - `/hub/commander/hand-history`
 *
 * Uses `buildPostSessionFlywheelPayload` from `@smarter-poker/commander-shared`
 * and follows `#SMARTERDESIGN` palette + Rule 0 (zero em-dashes).
 */
import Link from 'next/link';
import { Award, Cpu, Target, Play, ChevronRight } from 'lucide-react';
import { buildPostSessionFlywheelPayload } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';
import { usePlayerLocale } from '../../../lib/commander/usePlayerLocale';

export default function PostSessionGtoFlywheelCard({
  session = null,
  hands = [],
  className = '',
}) {
  const { t } = usePlayerLocale();

  const durationMinutes =
    Number(session?.duration_minutes)
    || Number(session?.total_time_minutes)
    || (Number.isFinite(Number(session?.duration_hours)) && Number(session.duration_hours) > 0
      ? Math.round(Number(session.duration_hours) * 60)
      : 0)
    || (session ? 60 : 0);

  const clearedHandIds =
    Array.isArray(session?.embargo_cleared_hand_ids) && session.embargo_cleared_hand_ids.length > 0
      ? session.embargo_cleared_hand_ids
      : Array.isArray(hands) && hands.length > 0
        ? hands.map((h) => h?.id).filter(Boolean)
        : [];

  const payload = buildPostSessionFlywheelPayload({
    session_id: session?.session_id || session?.id || session?.game_id || '',
    venue_id: session?.venue_id ?? null,
    venue_name: session?.venue_name || session?.poker_venues?.name || 'Club Commander',
    game_type: session?.game_type || 'NLH',
    stakes: session?.stakes || '1/3',
    duration_minutes: durationMinutes,
    embargo_cleared_hand_ids: clearedHandIds,
  });

  return (
    <section
      data-testid="post-session-gto-flywheel-card"
      aria-labelledby="post-session-flywheel-heading"
      className={`cmd-panel overflow-hidden border border-[#22D3EE]/50 ${className}`.trim()}
    >
      <div className="p-4 border-b border-[#445E77] flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-lg bg-[#0A1525] border border-[#22D3EE]/50 flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
          </div>
          <div>
            <h2 id="post-session-flywheel-heading" className="font-bold text-[#F2F7FF] text-base">
              {t('flywheel_recap_title')}
            </h2>
            <p className="text-xs text-[#9FB3C8]">
              {payload.venue_name} · {payload.stakes} {payload.game_type}
              {payload.embargo_cleared_hand_count > 0
                ? ` · ${payload.embargo_cleared_hand_count} Embargo-Cleared Hands`
                : ' · Live-To-Online Study Bridge'}
            </p>
          </div>
        </div>

        <span
          data-testid="flywheel-loyalty-xp-badge"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8] text-xs font-extrabold shrink-0"
        >
          <Award className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{`+${payload.loyalty_xp_earned} Loyalty XP`}</span>
        </span>
      </div>

      <div className="p-4 grid grid-cols-1 gap-2.5">
        <Link
          href={payload.gto_analyzer_url}
          data-testid="flywheel-analyze-hands-link"
          className="w-full rounded-xl px-3.5 py-3 bg-[#0C55C0] hover:bg-[#1981EC] border border-[#86DAFF] text-[#F2F7FF] text-sm font-bold flex items-center justify-between gap-2 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#86DAFF] shrink-0" aria-hidden="true" />
            <span>{t('flywheel_analyze_hands')}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[#86DAFF] shrink-0" aria-hidden="true" />
        </Link>

        <Link
          href={payload.leak_drill_url}
          data-testid="flywheel-leak-drill-link"
          className="w-full rounded-xl px-3.5 py-3 bg-[#0A1525] hover:bg-[#132A42] border border-[#22D3EE]/50 text-[#F2F7FF] text-sm font-bold flex items-center justify-between gap-2 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Target className="w-4 h-4 text-[#22D3EE] shrink-0" aria-hidden="true" />
            <span>{t('flywheel_run_drills')}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[#22D3EE] shrink-0" aria-hidden="true" />
        </Link>

        <Link
          href={payload.club_arena_url}
          data-testid="flywheel-club-arena-link"
          className="w-full rounded-xl px-3.5 py-2.5 bg-[#040D18] hover:bg-[#132A42] border border-[#445E77] text-[#BDD0E2] text-xs font-bold flex items-center justify-between gap-2 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Play className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <span>Play Online In Club Arena</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[#86DAFF] shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
