import { useEffect, useMemo, useRef, useState } from 'react';
import { travelGps } from './travelGps.mjs';

export function useTravelGps(callbacks) {
  const latest = useRef(callbacks);
  latest.current = callbacks;
  const controller = useRef(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    controller.current = travelGps({
      target: window,
      onPending: (explicit, precise) => { setLive(false); latest.current.onPending(explicit, precise); },
      onFix: (...args) => { setLive(true); latest.current.onFix(...args); },
      onFailure: (...args) => { setLive(false); latest.current.onFailure(...args); },
    });
    return () => { controller.current.dispose(); controller.current = null; };
  }, []);
  const controls = useMemo(() => ({
    start: explicit => controller.current?.start(explicit),
    stop: () => { controller.current?.stop(); setLive(false); },
  }), []);
  return [controls, live];
}
