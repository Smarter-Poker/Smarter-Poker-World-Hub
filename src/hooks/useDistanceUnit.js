import { useEffect, useState } from 'react';
import {
  PNM_DISTANCE_UNIT_EVENT,
  PNM_DISTANCE_UNIT_STORAGE_KEY,
  readDistanceUnit,
} from '../lib/poker-near-me/constants.mjs';

/**
 * Subscribe to the user's Mi / Km distance unit preference across all PNM surfaces.
 * Starts at 'mi' for SSR parity and hydrates post-mount from localStorage.
 */
export default function useDistanceUnit() {
  const [unit, setUnit] = useState('mi');

  useEffect(() => {
    setUnit(readDistanceUnit());
    const handleCustom = (e) => {
      if (e?.detail?.unit) setUnit(e.detail.unit === 'km' ? 'km' : 'mi');
      else setUnit(readDistanceUnit());
    };
    const handleStorage = (e) => {
      if (!e || e.key === null || e.key === PNM_DISTANCE_UNIT_STORAGE_KEY) {
        setUnit(readDistanceUnit());
      }
    };
    window.addEventListener(PNM_DISTANCE_UNIT_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(PNM_DISTANCE_UNIT_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  return unit;
}
