import { useEffect, useState } from 'react';

export default function usePhase9ReducedMotion() {
    // Hydrate with deterministic false on server & initial client pass, then sync in useEffect.
    const [reduced, setReduced] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        const sync = () => setReduced(media.matches);
        sync();
        media.addEventListener?.('change', sync);
        return () => media.removeEventListener?.('change', sync);
    }, []);

    return reduced;
}
