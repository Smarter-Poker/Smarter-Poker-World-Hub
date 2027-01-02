/**
 * The usual week at every listed room: when the most cash tables are going. Drawn from the same
 * estimate as the table counts, so "busiest" and "how many now" never disagree.
 */
import { Fragment, useEffect, useState } from 'react';
import { PokerNearMeConsoleIcon, PokerNearMePanelShell } from './PokerNearMeConsole';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const hourName = (hour) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
// The poker day starts in the morning: 1 AM after Friday night is still Friday.
const HOURS = Array.from({ length: 24 }, (_, step) => (step + 6) % 24);

function intensityColor(intensity) {
  if (intensity === 0) return 'rgba(255,255,255,0.03)';
  if (intensity < 20) return 'rgba(0, 212, 255, 0.12)';
  if (intensity < 40) return 'rgba(0, 212, 255, 0.25)';
  if (intensity < 60) return 'rgba(0, 212, 255, 0.45)';
  if (intensity < 80) return 'rgba(56, 189, 248, 0.55)';
  return 'rgba(56, 189, 248, 0.8)';
}

const about = (cell) => `${DAYS[cell.day]} At ${hourName(cell.hour)}: About ${cell.tables.toLocaleString('en-US')} Tables`;

export default function PeakActivityHeatmap() {
  const [week, setWeek] = useState(null);
  const [state, setState] = useState('loading');
  const [chosen, setChosen] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/poker/live-tables?week=1', { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
      .then((json) => { setWeek(json.week); setState(json.week ? 'ready' : 'failed'); })
      .catch((error) => { if (error.name !== 'AbortError') setState('failed'); });
    return () => controller.abort();
  }, []);

  return (
    <PokerNearMePanelShell
      as="section"
      className="peak-activity-heatmap pnm-console-tool"
      bodyClassName="pnm-console-tool__body"
      aria-labelledby="pnm-peak-activity-title"
      aria-busy={state === 'loading' ? 'true' : undefined}
    >
      <div className="pah-header">
        <PokerNearMeConsoleIcon name="calendar" className="pnm-console-tool__header-icon" />
        <div className="pah-heading">
          <h3 id="pnm-peak-activity-title">When Poker Is Busiest</h3>
          {week && <div className="pah-observed-days">{`Estimated From The Usual Games And Hours At ${week.rooms} Rooms, In Local Time`}</div>}
        </div>
        {week && <div className="pah-best-time">{`Busiest: ${DAYS[week.busiest.day]}s From About ${hourName(week.busiest.hour)}`}</div>}
      </div>

      {state === 'loading' && <div className="pah-state" role="status">Adding Up The Usual Week…</div>}
      {state === 'failed' && <div className="pah-state" role="status">The Usual Week Could Not Load. Please Try Again Shortly.</div>}

      {week && (
        <>
          <div role="grid" aria-label="Busiest hours by day" data-allow-small-target="true" className="pah-grid">
            <div aria-hidden="true" />
            <div className="pah-hour-axis" aria-hidden="true">
              {HOURS.filter((_, step) => step % 3 === 0).map((hour) => <div key={hour} className="pah-hour-label">{hourName(hour).replace(' ', '').toLowerCase().replace('m', '')}</div>)}
            </div>
            {DAYS.map((name, day) => (
              <Fragment key={name}>
                <div role="rowheader" className="pah-day-label">{name.slice(0, 3)}</div>
                <div role="row" className="pah-grid-row">
                  {HOURS.map((hour) => {
                    const cell = week.cells[day * 24 + hour];
                    return (
                      <div
                        key={hour}
                        role="gridcell"
                        tabIndex={0}
                        aria-selected={chosen === cell ? 'true' : 'false'}
                        aria-label={about(cell)}
                        title={about(cell)}
                        onClick={() => setChosen(cell)}
                        onFocus={() => setChosen(cell)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setChosen(cell);
                          }
                        }}
                        className={'pah-cell' + (chosen === cell ? ' is-selected' : '')}
                        style={{ backgroundColor: intensityColor(cell.intensity) }}
                      />
                    );
                  })}
                </div>
              </Fragment>
            ))}
          </div>
          {chosen && <div className="pah-readout" role="status">{about(chosen)}</div>}
          <div className="pah-legend" aria-label="From fewer tables to more">
            <span>Fewer</span>
            {[0, 20, 40, 60, 80].map((intensity) => (
              <span key={intensity} className="pah-legend-mark" style={{ backgroundColor: intensityColor(intensity + 10) }} aria-hidden="true" />
            ))}
            <span>More</span>
          </div>
        </>
      )}
    </PokerNearMePanelShell>
  );
}
