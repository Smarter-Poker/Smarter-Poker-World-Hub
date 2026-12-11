/* Browser half of the front door (see src/lib/security/frontDoor.mjs).

   passFrontDoor(action, email) asks /api/auth/front-door before the page
   talks to Supabase Auth. BotID (instrumentation-client.js) signs the request
   invisibly. Outcomes:
     { ok: true }                      go ahead
     { ok: false, message }            refused (bot verdict or over a limit):
                                       show message, do not call Auth
   A network failure or a 5xx is { ok: true, degraded: true }: Supabase Auth
   keeps its own per-address limits, and the database hook decides a signup
   that has no pass. A person is never locked out by our own outage.  */
import { FRONT_DOOR_MESSAGES, FRONT_DOOR_PATH } from './frontDoor.mjs';

export async function passFrontDoor(action, email, { fetchImpl } = {}) {
    const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!doFetch) return { ok: true, degraded: true };
    let response;
    try {
        response = await doFetch(FRONT_DOOR_PATH, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(email ? { action, email } : { action }),
        });
    } catch {
        return { ok: true, degraded: true };
    }
    if (response.ok) return { ok: true };
    if (response.status === 403 || response.status === 429) {
        let message = response.status === 403 ? FRONT_DOOR_MESSAGES.bot : FRONT_DOOR_MESSAGES.limited;
        try {
            const body = await response.json();
            if (body && typeof body.error === 'string' && body.error) message = body.error;
        } catch { /* keep the default */ }
        return { ok: false, status: response.status, message };
    }
    return { ok: true, degraded: true };
}

/** An Error the sign-in pages can throw and show as written. */
export class FrontDoorRefusal extends Error {
    constructor(message) {
        super(message);
        this.name = 'FrontDoorRefusal';
        this.frontDoor = true;
    }
}
