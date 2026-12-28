import { useEffect, useMemo, useRef, useState } from 'react';
import { travelGps } from './travelGps.mjs';

export function useTravelGps(callbacks) {
  const latest = useRef(callbacks);
  latest.current = callbacks;
  const controller = useRef(null);
  const [blocked, setBlocked] = useState(false);
  const [live, setLive] = useState(false);
  useEffect(() => {
    controller.current = travelGps({
      target: window,
      onPending: (explicit, precise) => { setBlocked(false); setLive(false); latest.current.onPending(explicit, precise); },
      onFix: (...args) => { setLive(true); latest.current.onFix(...args); },
      onFailure: (message, denied, interactive) => {
        setBlocked(denied);
        setLive(false);
        latest.current.onFailure(message, denied, interactive);
      },
    });
    return () => { controller.current.dispose(); controller.current = null; };
  }, []);
  const controls = useMemo(() => ({
    start: explicit => controller.current?.start(explicit),
    // Permission cleanup also calls stop. Preserve a denial until the next
    // acquisition, so the recovery dialog cannot lose its reload action.
    stop: () => { controller.current?.stop(); setLive(false); },
  }), []);
  return [controls, live, blocked];
}
