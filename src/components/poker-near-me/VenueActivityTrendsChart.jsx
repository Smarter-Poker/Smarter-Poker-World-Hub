import React, { useEffect, useState } from 'react';

/**
 * Typical Activity By Hour ("Best Time To Go") chart powered by /api/poker/peak-activity.
 * Renders observed 14-day table volume in the venue's local timezone; hides cleanly
 * when no observed historical snapshots exist for the room.
 */
export default function VenueActivityTrendsChart({ venueId, venueName }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    setData(null);
    if (!venueId || !/^\d+$/.test(String(venueId).trim())) return;
    let cancelled = false;
    fetch(`/api/poker/peak-activity?venue_id=${encodeURIComponent(venueId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((payload) => {
        if (cancelled || !payload) return;
        if (payload.data_mode === 'observed_history' && Number(payload.data_points) > 0) {
          setData(payload);
        }
      })
      .catch(() => { /* optional enhancement */ });
    return () => { cancelled = true; };
  }, [venueId]);

  if (!data || !Array.isArray(data.peak_hours) || data.peak_hours.length === 0) {
    return null;
  }

  const orderedHours = [...data.peak_hours.slice(0, 6)].sort(
    (a, b) => (Number(a?.hour) || 0) - (Number(b?.hour) || 0),
  );
  const maxTables = Math.max(...orderedHours.map((h) => Number(h.avg_tables) || 0), 1);
  const peakDays = Array.isArray(data.peak_days) ? data.peak_days.slice(0, 4) : [];

  return (
    <section className="pnm-trends-card" aria-label={`Typical Activity At ${venueName || 'This Room'}`}>
      <div className="pnm-trends-head">
        <div>
          <h3 className="pnm-trends-title">Typical Activity By Hour</h3>
          <p className="pnm-trends-sub">
            Based On {Number(data.data_points).toLocaleString()} Observed Table Snapshots ({data.period || '14 Days'})
          </p>
        </div>
        {data.best_time && (
          <span className="pnm-trends-best">Peak: {data.best_time}</span>
        )}
      </div>

      {(peakDays[0] || data.best_time) && (
        <div
          data-testid="pnm-trends-forecast"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '12px',
            padding: '10px 12px',
            borderRadius: '10px',
            background: 'rgba(3, 105, 161, 0.18)',
            border: '1px solid rgba(56, 189, 248, 0.32)',
            fontSize: '13px',
            color: '#e0f2fe',
          }}
        >
          <strong style={{ color: '#7dd3fc' }}>Best Night &amp; Best Time:</strong>
          <span>
            {peakDays[0] ? `${peakDays[0].label} (${peakDays[0].avg_tables} Avg Tables)` : 'Peak Volume'}
            {data.best_time ? ` Around ${data.best_time}` : ''}
          </span>
        </div>
      )}

      <div className="pnm-trends-bars">
        {orderedHours.map((slot) => {
          const pct = Math.max(12, Math.round(((Number(slot.avg_tables) || 0) / maxTables) * 100));
          return (
            <div key={slot.hour} className="pnm-trends-bar-row">
              <span className="pnm-trends-hour">{slot.label}</span>
              <div className="pnm-trends-track" aria-hidden="true">
                <div className="pnm-trends-fill" style={{ width: `${pct}%` }} />
              </div>
              <span className="pnm-trends-val">{slot.avg_tables} Avg Tables</span>
            </div>
          );
        })}
      </div>

      {peakDays.length > 0 && (
        <div className="pnm-trends-days">
          <span className="pnm-trends-days-label">Busiest Days:</span>
          {peakDays.map((d) => (
            <span key={d.day} className="pnm-trends-day-chip">
              {d.label} ({d.avg_tables})
            </span>
          ))}
        </div>
      )}

      <style jsx>{`
        .pnm-trends-card {
          margin: 16px 0;
          padding: 16px;
          border-radius: 12px;
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid rgba(56, 189, 248, 0.22);
        }
        .pnm-trends-head {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
          flex-wrap: wrap;
          margin-bottom: 12px;
        }
        .pnm-trends-title {
          margin: 0;
          font-size: 16px;
          font-weight: 700;
          color: #f8fafc;
        }
        .pnm-trends-sub {
          margin: 4px 0 0;
          font-size: 12px;
          color: #94a3b8;
        }
        .pnm-trends-best {
          padding: 6px 10px;
          border-radius: 999px;
          background: rgba(16, 185, 129, 0.16);
          border: 1px solid rgba(16, 185, 129, 0.4);
          color: #6ee7b7;
          font-size: 12px;
          font-weight: 700;
        }
        .pnm-trends-bars {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .pnm-trends-bar-row {
          display: grid;
          grid-template-columns: 54px 1fr 98px;
          align-items: center;
          gap: 10px;
          font-size: 13px;
        }
        .pnm-trends-hour {
          color: #cbd5e1;
          font-weight: 600;
        }
        .pnm-trends-track {
          height: 10px;
          border-radius: 999px;
          background: rgba(148, 163, 184, 0.16);
          overflow: hidden;
        }
        .pnm-trends-fill {
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #0284c7, #38bdf8);
        }
        .pnm-trends-val {
          color: #7dd3fc;
          font-weight: 600;
          text-align: right;
          font-size: 12px;
        }
        .pnm-trends-days {
          margin-top: 12px;
          padding-top: 10px;
          border-top: 1px solid rgba(148, 163, 184, 0.15);
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .pnm-trends-days-label {
          font-size: 12px;
          color: #94a3b8;
          font-weight: 600;
        }
        .pnm-trends-day-chip {
          padding: 4px 10px;
          border-radius: 999px;
          background: rgba(56, 189, 248, 0.12);
          color: #e0f2fe;
          font-size: 12px;
          font-weight: 600;
        }
      `}</style>
    </section>
  );
}
