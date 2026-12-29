import React from 'react';
import { PokerNearMeConsoleIcon } from './PokerNearMeConsole';

export default function MapCoverageReadout({
  total = 0,
  visible = 0,
  zoom = 0,
  ready = false,
  clustering = false,
  gps = false,
  busy = false,
  error = '',
  areaSearchAvailable = false,
  areaScoped = false,
  onSearchArea,
  onReset,
  onRecenter,
  onFitAll,
  overlay = true,
  verified = 0,
  approximate = 0,
  held = 0,
}) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeVisible = Math.min(safeTotal, Math.max(0, Number(visible) || 0));
  const zoomLabel = Number.isFinite(Number(zoom)) ? Math.round(Number(zoom)) : 0;
  const safeVerified = Math.max(0, Number(verified) || 0);
  const safeApproximate = Math.max(0, Number(approximate) || 0);
  const safeHeld = Math.max(0, Number(held) || 0);

  // One compact readout, without a second ornamental frame over the map.
  // Counts stay live DOM text: "In Frame"
  // and "Mapped" describe map geometry, never observed live play.
  return (
    <aside
      className={`pnm-map-coverage${overlay ? ' pnm-map-coverage--overlay' : ''}`}
      aria-label="Map coverage status"
      data-map-coverage="true"
      data-map-visible-count={safeVisible}
      data-map-total-count={safeTotal}
      data-map-zoom={zoomLabel}
      data-map-area-scoped={areaScoped ? 'true' : 'false'}
      data-map-verified-count={safeVerified}
      data-map-approximate-count={safeApproximate}
      data-map-integrity-held={safeHeld}
    >
      <div className="pnm-map-coverage__body">
      <PokerNearMeConsoleIcon name="globe" className="pnm-map-coverage__emblem" />
      <div className="pnm-map-coverage__copy">
        <span>{ready ? (areaScoped ? 'Area Coverage' : 'Map Coverage') : 'Calibrating Map'}</span>
        <div><strong>{safeVisible}</strong> In Frame <small>Of {safeTotal} Mapped · Z{zoomLabel}</small></div>
        {(safeVerified > 0 || safeApproximate > 0 || safeHeld > 0) && (
          <div className="pnm-map-coverage__integrity" aria-label="Map signal integrity">
            {safeVerified > 0 && <span>{safeVerified} Verified</span>}
            {safeApproximate > 0 && <span>{safeApproximate} Privacy-Safe</span>}
            {safeHeld > 0 && <span className="pnm-map-coverage__held">{safeHeld} Held For Review</span>}
          </div>
        )}
        <p role="status" aria-live="polite">
          {error || (busy ? 'Scanning this map area' : clustering ? 'Nearby rooms grouped at this zoom' : gps ? 'Search area active' : 'Venue signals ready')}
        </p>
      </div>
      {(areaSearchAvailable || areaScoped || onRecenter || onFitAll) && (
        <div className="pnm-map-coverage__actions">
          {onFitAll && <button type="button" onClick={onFitAll} style={{minHeight:44}}>Fit All Games</button>}
          {onRecenter && <button type="button" onClick={onRecenter} aria-label="Recenter On Search Area" style={{minHeight:44}}>Recenter</button>}
          {areaSearchAvailable && (
            <button type="button" onClick={onSearchArea} disabled={busy}>
              {busy ? 'Scanning…' : 'Search this area'}
            </button>
          )}
          {areaScoped && <button type="button" onClick={onReset} disabled={busy}>Show All</button>}
        </div>
      )}
      </div>
    </aside>
  );
}
