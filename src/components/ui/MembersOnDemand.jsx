import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';

function hasSession() {
  try {
    return Object.keys(window.localStorage).some((key) => key === 'smarter-poker-auth' || /^sb-.*-auth-token$/.test(key));
  } catch {
    return false;
  }
}

/** A component that does nothing for signed-out visitors, so they never download it. */
export function forMembers(load) {
  return function MembersOnDemand(props) {
    const router = useRouter();
    const [Loaded, setLoaded] = useState(null);
    useEffect(() => {
      if (Loaded || !hasSession()) return undefined;
      let live = true;
      load().then((m) => live && setLoaded(() => m.default)).catch(() => { /* tried again on the next page */ });
      return () => { live = false; };
      // Checked again on each page: signing in changes the answer.
    }, [Loaded, router?.asPath]);
    return Loaded ? <Loaded {...props} /> : null;
  };
}
