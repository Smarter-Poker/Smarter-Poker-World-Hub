import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAvatar } from '../contexts/AvatarContext';
import { authedFetch, getAuthUser } from '../lib/authUtils';

export const REWARD_INTEGRITY_TIMEOUT_MS = 20000;
export const REWARD_INTEGRITY_FRESH_MS = 60000;
const useAccountEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** One private snapshot per explicit read. No polling, payment or recovery calls. */
export default function useRewardIntegrity() {
  const { user, initializing } = useAvatar();
  const synchronousId = getAuthUser()?.id || null;
  const accountId = user?.id === synchronousId ? synchronousId : null;
  const [state, setState] = useState({ accountId: null, status: 'loading', data: null, error: '' });
  const [staleAt, setStaleAt] = useState(null);
  const generation = useRef(0);
  const abort = useRef(null);
  const activeAccount = useRef(accountId);

  useAccountEffect(() => {
    activeAccount.current = accountId;
    generation.current += 1;
    abort.current?.abort();
    abort.current = null;
    setState({ accountId, status: accountId ? 'loading' : 'signed-out', data: null, error: '' });
    setStaleAt(null);
    return () => {
      generation.current += 1;
      abort.current?.abort();
    };
  }, [accountId]);

  const load = useCallback(async () => {
    if (!accountId || activeAccount.current !== accountId || getAuthUser()?.id !== accountId) return;
    const request = ++generation.current;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const current = () => generation.current === request
      && activeAccount.current === accountId && getAuthUser()?.id === accountId;
    setState((previous) => ({
      accountId, status: 'loading', error: '',
      data: previous.accountId === accountId ? previous.data : null,
    }));
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('The Private Ledger Read Timed Out. Try Again.'));
      }, REWARD_INTEGRITY_TIMEOUT_MS);
    });
    try {
      const response = await Promise.race([
        authedFetch('/api/admin/diamond-liability', {
          method: 'GET', cache: 'no-store', signal: controller.signal,
          headers: { Accept: 'application/json' },
        }), deadline,
      ]);
      if (!current()) return;
      if (response.status === 401 || response.status === 403) {
        setState({ accountId, status: response.status === 401 ? 'signed-out' : 'denied', data: null, error: '' });
        return;
      }
      const data = await Promise.race([response.json(), deadline]);
      if (!current()) return;
      if (!response.ok) throw new Error('The Private Ledger Read Is Unavailable. Try Again.');
      if (!data || typeof data !== 'object' || !Number.isFinite(Date.parse(data.generatedAt))) {
        throw new Error('The Ledger Did Not Return A Dated Snapshot. Try Again.');
      }
      setState({ accountId, status: 'ready', data, error: '' });
    } catch (error) {
      if (!current()) return;
      setState((previous) => ({
        accountId, status: 'error',
        data: previous.accountId === accountId ? previous.data : null,
        error: error?.message || 'The Private Ledger Read Is Unavailable. Try Again.',
      }));
    } finally {
      clearTimeout(timer);
      if (abort.current === controller) abort.current = null;
    }
  }, [accountId]);

  useEffect(() => { if (accountId) load(); }, [accountId, load]);

  const visible = state.accountId === accountId
    ? state
    : { accountId, status: accountId ? 'loading' : 'signed-out', data: null, error: '' };
  const snapshotAt = visible.data?.generatedAt || null;
  useEffect(() => {
    if (!snapshotAt) return;
    const remaining = Date.parse(snapshotAt) + REWARD_INTEGRITY_FRESH_MS - Date.now();
    if (remaining <= 0) { setStaleAt(snapshotAt); return; }
    const timer = setTimeout(() => setStaleAt(snapshotAt), remaining);
    return () => clearTimeout(timer);
  }, [snapshotAt]);

  return {
    ...visible,
    status: initializing && !accountId ? 'loading' : visible.status,
    stale: Boolean(snapshotAt && (staleAt === snapshotAt || visible.status === 'error'
      || Date.parse(snapshotAt) + REWARD_INTEGRITY_FRESH_MS <= Date.now())),
    load,
  };
}
