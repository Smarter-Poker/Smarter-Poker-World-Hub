// Every newer Hub feature an operator can turn off without a release. A switch
// that cannot be read counts as on: losing the list must not empty the Hub.
export const HUB_SWITCHES = Object.freeze([
  { id: 'live-games', label: 'Live Games And One-Tap Return' },
  { id: 'search', label: 'Search And Explore All' },
  { id: 'views', label: 'Grid And Simple Hub Views' },
  { id: 'whats-this', label: "What's This?" },
  { id: 'looking-for', label: 'What Were You Looking For?' },
  { id: 'tour', label: 'First Login Tour' },
]);
const known = id => HUB_SWITCHES.some(item => item.id === id);

/** The ids that are off, from database rows. Unknown names are ignored. */
export function switchedOff(rows) {
  return (Array.isArray(rows) ? rows : []).filter(row => row?.enabled === false && known(row.feature)).map(row => row.feature);
}

let request;
/** One read per page load, shared by every feature that asks. */
export function readSwitchedOff(ask = globalThis.fetch) {
  request ??= Promise.resolve()
    .then(() => ask('/api/hub/switches'))
    .then(response => (response.ok ? response.json() : null))
    .then(body => (Array.isArray(body?.off) ? body.off.filter(known) : []))
    .catch(() => []);
  return request;
}
export function forgetSwitches() { request = undefined; }
