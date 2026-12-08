import React, { useEffect, useState } from 'react';
import {
  computeEntriesToCover,
  findNextStartingTournament,
} from '../../lib/poker-near-me/tournamentValue.mjs';

function safeHttpHref(url) {
  const s = String(url || '').trim();
  return /^https?:\/\//i.test(s) ? s : null;
}

/**
 * Highlights the next upcoming or currently late-registering tournament in the
 * venue's local timezone with a 60-second live countdown, optional structure PDF
 * link, and re-entry / freezeout badge.
 */
export default function NextStartingEventBanner({ tournaments = [], timeZone = null, title = 'Next Starting Event' }) {
  // Initialize to null on SSR/first render so server HTML and initial client hydration
  // never diverge on wall-clock ticks (eliminates React #418/#425 hydration warnings).
  const [nowTick, setNowTick] = useState(null);

  useEffect(() => {
    setNowTick(new Date());
    const timer = setInterval(() => setNowTick(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  if (!nowTick) return null;
  const next = findNextStartingTournament(tournaments, timeZone, nowTick);
  if (!next || !next.tournament) return null;

  const t = next.tournament;
  const buyinLabel = Number(t.buy_in) > 0 ? `$${Number(t.buy_in).toLocaleString('en-US')}` : 'See Room';
  const gtdLabel = Number(t.guaranteed) > 0 ? `$${Number(t.guaranteed).toLocaleString('en-US')} GTD` : null;
  const valueInfo = computeEntriesToCover(t.guaranteed, t.buy_in);
  const structHref = safeHttpHref(t.structure_sheet_url);
  const rebuyLabel = t.rebuy_addon ? String(t.rebuy_addon).trim() : null;
  const isLateReg = next.status === 'late_reg_open';

  return (
    <section
      className="pnm-next-event-banner"
      aria-label={title}
      aria-live="polite"
      data-testid="pnm-next-starting-banner"
    >
      <div className="pnm-next-event-top">
        <span className={`pnm-next-event-pill ${isLateReg ? 'pnm-next-event-pill-live' : ''}`}>
          {next.label}
        </span>
        <span className="pnm-next-event-time">{t.start_time}</span>
        {t.venue_name && <span className="pnm-next-event-venue">{t.venue_name}</span>}
      </div>

      <div className="pnm-next-event-body">
        <div className="pnm-next-event-name">
          {buyinLabel} {t.tournament_name || t.game_type || 'Daily Tournament'}
        </div>
        <div className="pnm-next-event-tags">
          {gtdLabel && <span className="pnm-next-event-tag">{gtdLabel}</span>}
          {valueInfo?.label && <span className="pnm-next-event-tag">{valueInfo.label}</span>}
          {t.structure_speed && <span className="pnm-next-event-tag">{t.structure_speed}</span>}
          {Number(t.starting_stack) > 0 && (
            <span className="pnm-next-event-tag">{Number(t.starting_stack).toLocaleString('en-US')} Chips</span>
          )}
          {rebuyLabel && <span className="pnm-next-event-tag">{rebuyLabel}</span>}
          {t.late_registration && (
            <span className="pnm-next-event-tag">Late Reg: {t.late_registration}</span>
          )}
          {structHref && (
            <a
              href={structHref}
              target="_blank"
              rel="noopener noreferrer"
              className="pnm-next-event-pdf"
            >
              Structure PDF
            </a>
          )}
        </div>
      </div>

      <style jsx>{`
        .pnm-next-event-banner {
          margin: 0 0 14px;
          padding: 12px 14px;
          border-radius: 10px;
          background: rgba(11, 28, 44, 0.92);
          border: 1px solid rgba(56, 189, 248, 0.42);
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .pnm-next-event-top {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          font-size: 12px;
        }
        .pnm-next-event-pill {
          display: inline-flex;
          align-items: center;
          padding: 3px 10px;
          border-radius: 999px;
          background: rgba(2, 132, 199, 0.28);
          border: 1px solid rgba(56, 189, 248, 0.55);
          color: #e0f2fe;
          font-weight: 700;
          font-size: 12px;
        }
        .pnm-next-event-pill-live {
          background: rgba(16, 185, 129, 0.22);
          border-color: rgba(16, 185, 129, 0.55);
          color: #6ee7b7;
        }
        .pnm-next-event-time {
          color: #f8fafc;
          font-weight: 700;
          font-size: 13px;
        }
        .pnm-next-event-venue {
          color: #94a3b8;
          font-weight: 600;
          font-size: 12px;
        }
        .pnm-next-event-body {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .pnm-next-event-name {
          color: #f8fafc;
          font-size: 14px;
          font-weight: 700;
        }
        .pnm-next-event-tags {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .pnm-next-event-tag {
          padding: 3px 8px;
          border-radius: 6px;
          background: rgba(30, 41, 59, 0.85);
          border: 1px solid rgba(148, 163, 184, 0.25);
          color: #cbd5e1;
          font-size: 12px;
          font-weight: 600;
        }
        .pnm-next-event-pdf {
          display: inline-flex;
          align-items: center;
          min-height: 32px;
          padding: 2px 10px;
          border-radius: 6px;
          background: rgba(2, 132, 199, 0.2);
          border: 1px solid rgba(56, 189, 248, 0.45);
          color: #7dd3fc;
          font-size: 12px;
          font-weight: 600;
          text-decoration: none;
        }
      `}</style>
    </section>
  );
}
