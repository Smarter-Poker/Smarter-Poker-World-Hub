import { useCallback, useEffect, useRef, useState } from 'react';
import { authedFetch, useAuthUser } from '../../../lib/authUtils';

export const COURSE2_ENDPOINT = '/api/training/academy/course2';

/**
 * Loads the learner's Course 2 state from /api/training/academy/course2, with
 * an optional unit (lesson text) or assessment (blind questions). Signed-out
 * visitors get { signedIn: false } and no request is made.
 */
export default function useCourse2State(query = '') {
  const { user, loading: authLoading } = useAuthUser();
  const [state, setState] = useState({ loading: true, data: null, error: '', status: 0 });
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (authLoading) return;
    const mine = ++seq.current;
    if (!user?.id) {
      setState({ loading: false, data: null, error: '', status: 401 });
      return;
    }
    setState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const response = await authedFetch(COURSE2_ENDPOINT + (query ? `?${query}` : ''));
      const data = await response.json().catch(() => null);
      if (mine !== seq.current) return;
      if (!response.ok || !data?.success) {
        setState({ loading: false, data: null, status: response.status,
          error: data?.error || 'Course 2 Could Not Be Loaded. Please Try Again.', code: data?.code || null, nextHref: data?.nextHref || null });
        return;
      }
      setState({ loading: false, data, error: '', status: 200 });
    } catch {
      if (mine === seq.current) setState({ loading: false, data: null, status: 0, error: 'Check Your Connection And Try Again.' });
    }
  }, [authLoading, user?.id, query]);

  useEffect(() => { load(); }, [load]);

  return { ...state, user, signedIn: Boolean(user?.id), authLoading, reload: load, setData: (data) => setState((prev) => ({ ...prev, data })) };
}
