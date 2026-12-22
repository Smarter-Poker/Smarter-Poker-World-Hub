import { useEffect, useState } from 'react';
import { readSwitchedOff } from '../lib/hub/switches.mjs';

/** Returns isOn(id). Everything is on until the server says otherwise. */
export function useHubSwitches() {
    const [off, setOff] = useState(/** @type {string[]} */ ([]));
    useEffect(() => {
        let live = true;
        readSwitchedOff().then(ids => { if (live && ids.length) setOff(ids); });
        return () => { live = false; };
    }, []);
    return id => !off.includes(id);
}
