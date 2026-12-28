import { isManualPoint, validMiles } from './manualOrigin.mjs';

const endpoint = '/api/poker/tournament-alerts';
let pending = Promise.resolve();
let confirmed = '';

// Search area changes may move an existing digest, never subscribe someone,
// overwrite alert filters or undo an opt-out. Serialize quick radius changes.
export function syncAlertArea({account, read, token, changed = false, send = fetch, notify}) {
  const area = read();
  if (!account || !area || (area.account !== undefined && area.account !== account)) return Promise.resolve();
  const identity = p => JSON.stringify([account,p?.time,p?.lat,p?.lng,p?.radius]);
  const key = identity(area);
  const current = () => key === identity(read());
  const run = async () => {
    if (!current() || key === confirmed || !isManualPoint(area) || !validMiles(area.radius)) return;
    const bearer = await token();
    if (!bearer || !current()) return;
    const headers = {Authorization:'Bearer ' + bearer};
    const response = await send(endpoint, {headers, cache:'no-store'});
    if (!response.ok) throw new Error('Alert Settings Unavailable');
    const {prefs} = await response.json();
    if (!current()) return;
    if (!prefs?.enabled || !prefs.notify_via_push) { confirmed = key; return; }
    if (prefs.user_id !== account || !prefs.updated_at) throw new Error('Account Changed');
    const same = row => row?.center_lat === area.lat && row.center_lng === area.lng && row.distance_mi === area.radius;
    if (same(prefs)) { confirmed = key; return; }
    // A device opening an older saved area cannot undo a newer selection.
    if (Date.parse(prefs.updated_at) > area.time && !changed) return;
    const saved = await send(endpoint, {
      method:'POST', headers:{...headers,'Content-Type':'application/json'}, keepalive:true,
      body:JSON.stringify({account, search_area:true, version:prefs.updated_at,
        center_lat:area.lat, center_lng:area.lng, distance_mi:area.radius}),
    });
    if (!saved.ok) throw new Error('Alert Area Not Saved');
    const result = await saved.json();
    if (!result.synced || result.prefs?.user_id !== account || !same(result.prefs)) throw new Error('Unconfirmed Alert Area');
    confirmed = key;
    if (current()) notify(result.prefs);
  };
  pending = pending.catch(() => {}).then(run);
  return pending;
}
