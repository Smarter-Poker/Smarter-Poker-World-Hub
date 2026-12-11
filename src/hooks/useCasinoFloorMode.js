import { useEffect, useState } from 'react';

export const PNM_CASINO_FLOOR_MODE_KEY = 'sp_pnm_casino_floor_mode_v1';
export const PNM_CASINO_FLOOR_MODE_EVENT = 'pnm-casino-floor-mode-changed';

export function readCasinoFloorMode() {
  if (typeof window === 'undefined') return { dimMode: false, saveData: false };
  const connSaveData = Boolean(typeof navigator !== 'undefined' && navigator.connection?.saveData);
  try {
    const raw = window.localStorage.getItem(PNM_CASINO_FLOOR_MODE_KEY);
    if (!raw) return { dimMode: false, saveData: connSaveData };
    const parsed = JSON.parse(raw);
    return {
      dimMode: Boolean(parsed?.dimMode),
      saveData: parsed?.saveData === undefined ? connSaveData : Boolean(parsed.saveData),
    };
  } catch {
    return { dimMode: false, saveData: connSaveData };
  }
}

export function writeCasinoFloorMode(next) {
  const clean = {
    dimMode: Boolean(next?.dimMode),
    saveData: Boolean(next?.saveData),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PNM_CASINO_FLOOR_MODE_KEY, JSON.stringify(clean));
      window.dispatchEvent(new CustomEvent(PNM_CASINO_FLOOR_MODE_EVENT, { detail: clean }));
    } catch {
      // Ignore quota / privacy mode errors
    }
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.pnmDim = clean.dimMode ? '1' : '0';
      document.documentElement.dataset.pnmSaveData = clean.saveData ? '1' : '0';
    }
  }
  return clean;
}

export default function useCasinoFloorMode() {
  const [mode, setMode] = useState({ dimMode: false, saveData: false });

  useEffect(() => {
    const initial = readCasinoFloorMode();
    setMode(initial);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.pnmDim = initial.dimMode ? '1' : '0';
      document.documentElement.dataset.pnmSaveData = initial.saveData ? '1' : '0';
    }
    const sync = () => setMode(readCasinoFloorMode());
    window.addEventListener(PNM_CASINO_FLOOR_MODE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PNM_CASINO_FLOOR_MODE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const updateMode = (patch) => {
    const next = writeCasinoFloorMode({ ...mode, ...patch });
    setMode(next);
  };

  return { ...mode, updateMode };
}
