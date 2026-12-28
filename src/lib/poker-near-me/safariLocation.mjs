// The installed app and Safari have separate permissions and storage on iOS.
// A code contains a private position, not an identity or permission grant.
// Use a short acceptance window and a decimal typo check for manual entry.
const WINDOW_MS = 5 * 60 * 1000;
const LAST_IMPORT = 'pnm_last_safari_import';
const coordinate = (value, limit) => Number.isFinite(value) && Math.abs(value) <= limit;
const digits = n => String(n).padStart(7, '0');
const check = text => String([...text].reduce((n, digit) => (10 * n + Number(digit)) % 97, 0)).padStart(2, '0');

export function safariLocationCode(position, now = Date.now()) {
  const { latitude, longitude } = position?.coords || {};
  const time = position?.timestamp;
  if (!coordinate(latitude, 90) || !coordinate(longitude, 180) ||
      !Number.isFinite(time) || time > now || now - time >= WINDOW_MS) return null;
  const body = String(Math.floor(time / 1000)) +
    digits(Math.round((latitude + 90) * 10000)) + digits(Math.round((longitude + 180) * 10000));
  const code = body + check(body);
  return parseSafariLocation(code, now) ? code : null;
}

export function parseSafariLocation(value, now = Date.now()) {
  const code = String(value).replace(/\s/g, '');
  if (!/^\d{26}$/.test(code) || code.slice(-2) !== check(code.slice(0, -2))) return null;
  const time = Number(code.slice(0, 10)) * 1000;
  const lat = (Number(code.slice(10, 17)) - 900000) / 10000;
  const lng = (Number(code.slice(17, 24)) - 1800000) / 10000;
  if ((!lat && !lng) || time > now || now - time >= WINDOW_MS || !coordinate(lat, 90) || !coordinate(lng, 180)) return null;
  return {lat, lng, time};
}

// A deliberately imported point is a fixed search origin. Do not turn on
// continuous location, renew the timestamp, or write an account GPS grant.
export function importSafariLocation(value, target = window, now = Date.now()) {
  const point = parseSafariLocation(value, now);
  if (!point) throw new Error('Enter A Valid Code From The Last Five Minutes.');
  const label = 'Safari • Fixed';
  const store = target.localStorage;
  if (Number(store.getItem(LAST_IMPORT)) >= point.time) throw new Error('Get A New Location In Safari. This Code Was Already Used.');
  const changes = [
    ['pnm_last_location', null], ['pnm_last_selected_city', null],
    ['pnm_last_city', null], ['pnm_last_state', null],
    ['pnm_location_mode', 'manual'], ['pnm_location_enabled', '1'],
    ['sp-user-gps', JSON.stringify({...point, label, source:'safari'})],
    [LAST_IMPORT, String(point.time)],
  ];
  const before = changes.map(([key]) => [key, store.getItem(key)]);
  const write = ([key, data]) => data == null ? store.removeItem(key) : store.setItem(key, data);
  try {
    changes.forEach(write);
  } catch (error) {
    before.forEach(write);
    throw error;
  }
  target.dispatchEvent(new Event('sp_user_gps_updated'));
  return {...point, label};
}
