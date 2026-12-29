import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { getAuthUser } from '../authUtils';

// A planner can hold an address, a private conversation or a single-use link.
// Never carry that mounted state, an offline snapshot or a pending proof into
// another session. Re-opening the room rechecks the new viewer's permissions.
export function useHomeAccount() {
  const [account, setAccount] = useState(null);
  useEffect(() => {
    let live = true;
    const initial = getAuthUser();
    let expected = initial?.id || initial?.user_id;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!live) return;
      const id = session?.user?.id;
      if (event === 'SIGNED_OUT' || !id || (expected && expected !== id)) {
        live = false;
        setAccount(false);
        return;
      }
      expected = id;
      setAccount(id);
    });
    return () => {
      live = false;
      data?.subscription?.unsubscribe();
    };
  }, []);
  return account;
}
