import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { manualOnly } from '../../lib/poker-near-me/manualOrigin.mjs';

const OriginPicker = dynamic(() => import('./OriginPicker'), { ssr: false });

export default function useOriginPicker(center, select) {
  // Keep the server and initial render consistent. Acquisition paths also
  // check the device synchronously before consulting browser permissions.
  const [mobile, setMobile] = useState(null);
  const [mode, setMode] = useState(null);
  useEffect(() => { setMobile(manualOnly()); }, []);
  const open = useCallback((kind) => {
    window.dispatchEvent(new Event('pnm:close-map-fullscreen'));
    setMode(kind === 'pin' ? 'pin' : 'zip');
  }, []);
  const picker = mode && <OriginPicker initialMode={mode} center={center}
    onSelect={select} onClose={() => setMode(null)} />;
  return { manual: mobile !== false, open, picker };
}
