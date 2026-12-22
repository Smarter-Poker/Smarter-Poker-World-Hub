/**
 * usePersistedState — useState backed by localStorage
 * ═══════════════════════════════════════════════════════
 *
 * Drop-in replacement for useState that survives page refresh.
 * SSR-safe: returns defaultValue during server render, hydrates on mount.
 *
 * Usage:
 *   const [tab, setTab] = usePersistedState('settings-section', 'account');
 *   const [filters, setFilters] = usePersistedState('my-filters', {}, { ttl: 7 * 24 * 60 * 60 * 1000 });
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { sanitizePersistedFilterObject } from '../lib/searchInputHardening.mjs';

function sanitizePersistedValue(val) {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return sanitizePersistedFilterObject(val);
  }
  return val;
}

/**
 * @param {string} key — localStorage key
 * @param {*} defaultValue — value when nothing is stored
 * @param {object} [options]
 * @param {number} [options.ttl] — time-to-live in ms (auto-expire)
 * @param {number} [options.debounceMs] — debounce writes (for forms)
 * @returns {[*, function]}
 */
export function usePersistedState(key, defaultValue, options = {}) {
  const { ttl, debounceMs } = options;
  const timerRef = useRef(null);
  const defaultValueRef = useRef(defaultValue);
  defaultValueRef.current = defaultValue;
  const lastKeyRef = useRef(key);

  // IMPORTANT: Always initialize with defaultValue (SSR-safe). Reading
  // localStorage inside useState(() => ...) causes React error #418 (hydration
  // mismatch) whenever a returning user has a saved value that differs from
  // the server-rendered default.
  const [value, setValueRaw] = useState(defaultValue);

  // Hydrate from localStorage after mount and whenever key/ttl changes.
  useEffect(() => {
    const keyChanged = lastKeyRef.current !== key;
    lastKeyRef.current = key;
    if (keyChanged && timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      if (keyChanged) {
        const init = defaultValueRef.current;
        setValueRaw(typeof init === 'function' ? init() : init);
      }
      return;
    }

    try {
      const raw = localStorage.getItem(key);
      if (raw === null) {
        if (keyChanged) {
          const init = defaultValueRef.current;
          setValueRaw(typeof init === 'function' ? init() : init);
        }
        return;
      }
      const parsed = JSON.parse(raw);

      // TTL check
      if (ttl && parsed && typeof parsed === 'object' && parsed.__exp) {
        if (Date.now() > parsed.__exp) {
          localStorage.removeItem(key);
          if (keyChanged) {
            const init = defaultValueRef.current;
            setValueRaw(typeof init === 'function' ? init() : init);
          }
          return;
        }
        setValueRaw(sanitizePersistedValue(parsed.__v));
        return;
      }

      setValueRaw(sanitizePersistedValue(parsed));
    } catch {
      if (keyChanged) {
        const init = defaultValueRef.current;
        setValueRaw(typeof init === 'function' ? init() : init);
      }
    }
  }, [key, ttl]);

  // ── Write to localStorage when value changes ─────────────────────────
  const writeToStorage = useCallback((val) => {
    if (typeof window === 'undefined') return;
    try {
      const safeVal = sanitizePersistedValue(val);
      if (safeVal === undefined || safeVal === null) {
        localStorage.removeItem(key);
      } else if (ttl) {
        localStorage.setItem(key, JSON.stringify({ __v: safeVal, __exp: Date.now() + ttl }));
      } else {
        localStorage.setItem(key, JSON.stringify(safeVal));
      }
    } catch (error) {
      console.warn('[usePersistedState] Write failed:', key, error?.name);
    }
  }, [key, ttl]);

  // ── Setter that updates both React state and storage ─────────────────
  const setValue = useCallback((newValue) => {
    setValueRaw((prev) => {
      const resolved = typeof newValue === 'function' ? newValue(prev) : newValue;

      if (debounceMs) {
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => writeToStorage(resolved), debounceMs);
      } else {
        writeToStorage(resolved);
      }

      return resolved;
    });
  }, [writeToStorage, debounceMs]);

  // ── Cleanup debounce timer on unmount ────────────────────────────────
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return [value, setValue];
}

export default usePersistedState;
