/**
 * The current exchange rates for the Bankroll Manager (2026-11-28).
 *
 * useLoadFxRates() is called once, by the page. It asks
 * /api/bankroll/fx-rates once per page load (one shared request, kept in
 * memory; client navigations reuse it) and hands the answer to
 * currencyUtils.setFxRates(). Until it answers, every formatter keeps the
 * dated constant, so nothing on screen changes until the real rate is known.
 * If the request fails, the constant stays and Settings says it is the saved
 * rate. No timer, no retry, no schedule.
 *
 * useFxRates() subscribes a component to the rates. A memoised component that
 * formats money calls it so it re-renders the one time the rate changes
 * (React.memo would otherwise keep figures drawn at the old rate).
 */

import { useEffect, useSyncExternalStore } from 'react';
import { getFxRates, setFxRates, subscribeFxRates } from '../../lib/bankroll/currencyUtils';
import { fetchFxRates } from '../../lib/bankroll/fxRates.mjs';

let request = null;

/** One request per page load; resolves after the rates are applied. */
export function loadFxRatesOnce(fetchImpl = typeof fetch === 'function' ? fetch : null) {
  if (!request) {
    request = fetchFxRates(fetchImpl).then((payload) => {
      setFxRates(payload);
      return getFxRates();
    });
  }
  return request;
}

export function useFxRates() {
  return useSyncExternalStore(subscribeFxRates, getFxRates, getFxRates);
}

export function useLoadFxRates() {
  useEffect(() => { loadFxRatesOnce(); }, []);
  return useFxRates();
}
