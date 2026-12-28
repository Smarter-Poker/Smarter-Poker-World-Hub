import React, { useEffect, useRef, useState } from 'react';
import { loadPokerMapRuntime, createPokerMapSession } from '../../lib/poker-near-me/mapRuntime';
import { saveManualPoint } from '../../lib/poker-near-me/manualOrigin.mjs';
import styles from './OriginPicker.module.css';

function PinMap({ center, onPick }) {
  const container = useRef(null);
  const [failure, setFailure] = useState(false);
  useEffect(() => {
    let closed = false, session;
    loadPokerMapRuntime().then(({ L }) => {
      if (closed) return;
      session = createPokerMapSession({
        L, container: container.current, tileStyle: 'dark_all',
        mapOptions: { zoomAnimation: false, worldCopyJump: true },
        onTileStatus: ({status}) => { if (!closed) setFailure(status === 'unavailable'); },
      });
      const map = session.map;
      const selected = Number.isFinite(center?.lat) && Number.isFinite(center?.lng);
      map.setView(selected ? [center.lat, center.lng] : [39, -98], selected ? 12 : 3);
      let marker;
      map.on('click', ({latlng}) => {
        const { lat, lng } = latlng.wrap();
        if (marker) marker.remove();
        marker = L.marker(latlng, { icon: L.divIcon({
          className: styles.pin, iconSize: [26,26], iconAnchor: [13,29],
        }), interactive: false }).addTo(map);
        onPick({lat, lng, source:'pin', label:'Dropped Pin'});
      });
    }).catch(() => { if (!closed) setFailure(true); });
    return () => { closed = true; session?.destroy(); };
  }, [center, onPick]);
  return <>
    <div ref={container} className={styles.map} aria-label="Tap the map to place your pin" />
    {failure && <p role="alert">Map unavailable. Try a ZIP code.</p>}
  </>;
}

export default function OriginPicker({ center, initialMode, onClose, onSelect }) {
  const dialog = useRef(null);
  const request = useRef(null);
  const [mode, setMode] = useState(initialMode);
  const [zip, setZip] = useState('');
  const [pin, setPin] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => { request.current?.abort(); node.close(); };
  }, []);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    let point = pin;
    setError('');
    if (mode === 'zip') {
      if (!/^\d{5}$/.test(zip)) return setError('Enter a five-digit US ZIP code.');
      const controller = new AbortController();
      request.current = controller;
      setBusy(true);
      try {
        const res = await fetch('/api/poker/zip?zip=' + zip, {signal:controller.signal});
        if (res.status === 404) return setError('ZIP code not found. Try another or drop a pin.');
        if (!res.ok) throw new Error();
        point = await res.json();
        if (controller.signal.aborted) return;
      } catch {
        if (!controller.signal.aborted) setError('ZIP lookup unavailable. Try again or drop a pin.');
        return;
      } finally { setBusy(false); }
    }
    if (!point) return setError('Tap the map to drop a pin.');
    try { saveManualPoint(point); }
    catch { return setError('Could not save this location. Check site storage and retry.'); }
    onSelect(point);
    onClose();
  }
  return <dialog className={styles.sheet} ref={dialog} onCancel={onClose} aria-labelledby="pnm-choose">
    <form onSubmit={submit}>
      <header><strong id="pnm-choose">Search area</strong><button type="button" onClick={onClose}>Cancel</button></header>
      <div className={styles.tabs}>
        {['zip','pin'].map(key => <button key={key} type="button" disabled={busy} aria-pressed={mode === key}
          onClick={() => { setMode(key); setError(''); setPin(null); }}>{key === 'zip' ? 'ZIP code' : 'Drop a pin'}</button>)}
      </div>
      {mode === 'zip' ? <label>US ZIP code
        <input type="text" inputMode="numeric" autoComplete="postal-code" placeholder="5 digits" disabled={busy}
          value={zip} onChange={e => { setZip(e.target.value.trim()); setError(''); }} />
      </label> : <>
        <p>Pinch to zoom. Tap to place or move your pin.</p>
        <PinMap center={center} onPick={setPin} />
        {pin && <output>{pin.lat.toFixed(4)}, {pin.lng.toFixed(4)}</output>}
      </>}
      {error && <p role="alert">{error}</p>}
      <button className={styles.submit} disabled={busy || (mode === 'pin' && !pin)}>
        {busy ? 'Looking up ZIP…' : mode === 'pin' ? 'Use this pin' : 'Find nearby games'}
      </button>
    </form>
  </dialog>;
}
