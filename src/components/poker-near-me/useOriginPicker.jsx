import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { getAuthUserId, getFreshAccessToken } from '../../lib/authUtils';
import { syncAlertArea } from '../../lib/poker-near-me/syncAlertArea.mjs';
import { manualOnly, manualArea, migrateManualArea, saveManualRadius, AREA_EVENT } from '../../lib/poker-near-me/manualOrigin.mjs';

const OriginPicker = dynamic(() => import('./OriginPicker'), { ssr: false });

export default function useOriginPicker(center, select, radius) {
  // Keep the server and initial render consistent. Acquisition paths also
  // check the device synchronously before consulting browser permissions.
  const [mobile, setMobile] = useState(null);
  const [mode, setMode] = useState(null);
  useEffect(() => { setMobile(manualOnly()); }, []);
  const open = useCallback((kind) => {
    window.dispatchEvent(new Event('pnm:close-map-fullscreen'));
    setMode(kind === 'pin' ? 'pin' : 'zip');
  }, []);
  const [warning, setWarning] = useState('');
  const sync = useCallback(event => {
    if (!manualOnly()) return;
    const account = getAuthUserId();
    try { migrateManualArea(window.localStorage, account); }
    catch { setWarning('Could Not Save Area On This Device.'); return; }
    setWarning('');
    syncAlertArea({
      account, changed:event?.type === AREA_EVENT, token:getFreshAccessToken,
      read:() => account && getAuthUserId() === account ? manualArea() : null,
      notify:row => window.dispatchEvent(new CustomEvent('pnm:alert-area-saved', {detail:row})),
    }).catch(() => setWarning('Could Not Confirm Alert Area.'));
  }, []);
  useEffect(() => {
    sync();
    window.addEventListener(AREA_EVENT, sync);
    window.addEventListener('online', sync);
    return () => {
      window.removeEventListener(AREA_EVENT, sync);
      window.removeEventListener('online', sync);
    };
  }, [sync]);
  const rememberRadius = useCallback(value => {
    if (!manualOnly()) return;
    try { saveManualRadius(value, window, getAuthUserId()); }
    catch { setWarning('Could Not Save Radius On This Device.'); }
  }, []);
  const picker = <>
    {warning && <p role="alert" className="pnm-gps-status">{warning} <button type="button" onClick={sync}>Retry Alert Sync</button></p>}
    {mode && <OriginPicker initialMode={mode} center={center} radius={radius}
      onSelect={select} onClose={() => setMode(null)} />}
  </>;
  return { manual: mobile !== false, open, picker, rememberRadius };
}
