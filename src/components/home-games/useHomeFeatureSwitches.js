import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { readFeatureSwitches, switchesFromRows } from '../../lib/home-games/featureSwitches.mjs';

// The Home Games feature switches for screens. Starts with every feature on
// and only hides a feature once a read says staff paused it, so a slow or
// failed read never hides anything.
export default function useHomeFeatureSwitches() {
  const [switches, setSwitches] = useState(() => switchesFromRows(null));
  useEffect(() => {
    let live = true;
    readFeatureSwitches(supabase).then(({ switches: next }) => { if (live) setSwitches(next); });
    return () => { live = false; };
  }, []);
  return switches;
}
