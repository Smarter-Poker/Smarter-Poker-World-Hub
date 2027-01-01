import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { supabase } from '../../lib/supabase';
import { getAuthUser, getAccessToken } from '../../lib/authUtils';
import { messengerPreferences } from '../../services/preferences-service';
import { listenBroadcast, broadcastSync } from '../../lib/broadcastSync';
import { requestForDockActor } from './dock/bindDockRequest.mjs';

const MessengerDock = dynamic(() => import('./dock/MessengerDock'), { ssr: false, loading: () => null });
const services = {
    supabase, getAuthUser, getPreferences: actorId => messengerPreferences.get(actorId), listenBroadcast, broadcastSync,
    request: (path, options = {}) => requestForDockActor(path, options, getAccessToken),
    openMessenger: id => window.location.assign(`/hub/messenger${id ? `?conversation=${encodeURIComponent(id)}` : ''}`),
};

/** The dock draws nothing for a signed-out visitor, so they never download it. Once loaded it follows its own account changes. */
export default function MessengerDockHost() {
    const [signedIn, setSignedIn] = useState(false);
    useEffect(() => {
        let mounted = true;
        const found = (user) => { if (mounted && user?.id) setSignedIn(true); };
        Promise.resolve(getAuthUser()).then(found).catch(() => {});
        const { data } = supabase.auth.onAuthStateChange((_event, session) => found(session?.user));
        return () => { mounted = false; data?.subscription?.unsubscribe(); };
    }, []);
    return signedIn ? <MessengerDock services={services} /> : null;
}
