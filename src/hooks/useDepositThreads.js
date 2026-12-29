import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { depositThreads } from '../lib/messenger/depositThreads.mjs';

export default function useDepositThreads(db, actorId, scope, blocked) {
    const [result, setResult] = useState(null);
    const [filterScope, setFilterScope] = useState(null);
    const sequence = useRef(0);
    const currentScope = useRef(scope);
    currentScope.current = scope;
    const refresh = useCallback(async () => {
        if (!actorId || !scope || scope !== currentScope.current) return;
        const version = ++sequence.current;
        try {
            const { data, error } = await db.rpc('fn_my_first_deposit_threads');
            // During rolling installation older servers lack the optional filter.
            if (error?.code === 'PGRST202' || error?.code === '42883') {
                if (version === sequence.current) setResult({ scope, rows: [] });
                return;
            }
            if (error || !Array.isArray(data)) throw new Error('Requests Unavailable');
            if (version === sequence.current) setResult({ scope, rows: data });
        } catch {
            // A missing grant, old server or offline read must never confer
            // request privileges or keep a previous account's cards visible.
            if (version === sequence.current) setResult({ scope, rows: [], error: true });
        }
    }, [db, actorId, scope]);
    useEffect(() => {
        if (!scope || !actorId) return;
        const visible = () => { if (!document.hidden) void refresh(); };
        void refresh();
        document.addEventListener('visibilitychange', visible);
        window.addEventListener('online', refresh);
        return () => {
            ++sequence.current;
            document.removeEventListener('visibilitychange', visible);
            window.removeEventListener('online', refresh);
        };
    }, [refresh, scope, actorId]);

    const active = scope && result?.scope === scope ? result : null;
    const index = useMemo(() => depositThreads(active?.rows, actorId, blocked), [active, actorId, blocked]);
    const filtered = Boolean(scope && filterScope === scope);
    const toggle = () => {
        if (!filtered) void refresh();
        setFilterScope(filtered ? null : scope);
    };
    return { index, filtered, toggle, refresh, error: active?.error };
}
