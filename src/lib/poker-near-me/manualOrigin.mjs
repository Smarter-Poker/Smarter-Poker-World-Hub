// iPadOS can present a Macintosh user agent even in standalone mode.
export function manualOnly(target = typeof window === 'undefined' ? null : window) {
  const nav = target?.navigator;
  return !!(nav?.userAgentData?.mobile || /Android|Mobile|iPhone|iPad|iPod|Silk/i.test(nav?.userAgent)
    || (/Mac/i.test(nav?.platform || nav?.userAgent) && nav.maxTouchPoints > 1)
    || target?.matchMedia?.('(pointer: coarse)')?.matches);
}

export function zipPoint(zip, data) {
  const place = data?.places?.[0];
  if (!/^\d{5}$/.test(zip) || data?.['post code'] !== zip || data['country abbreviation'] !== 'US'
      || !place?.latitude || !place.longitude || !/^[A-Z]{2}$/.test(place['state abbreviation'])) return null;
  const lat = Number(place.latitude), lng = Number(place.longitude);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng))) return null;
  return { lat, lng, label: zip, state: place['state abbreviation'], source: 'zip' };
}

export function isManualPoint(point) {
  return (point?.source === 'pin' || point?.source === 'zip') &&
    Number.isFinite(point.lat) && Math.abs(point.lat) <= 90 &&
    Number.isFinite(point.lng) && Math.abs(point.lng) <= 180 && !!(point.lat || point.lng);
}

export function saveManualPoint(point, target = window) {
  if (!isManualPoint(point)) throw new Error('Choose a valid location.');
  const store = target.localStorage;
  const entries = [
    ['pnm_last_location', null], ['pnm_last_selected_city', null],
    ['pnm_last_city', point.label], ['pnm_last_state', point.state || null],
    ['pnm_location_mode', 'manual'], ['pnm_location_enabled', '1'],
    ['sp-user-gps', JSON.stringify({...point, time: Date.now()})],
  ];
  const prior = entries.map(([key]) => [key, store.getItem(key)]);
  const write = ([key, value]) => value === null ? store.removeItem(key) : store.setItem(key, value);
  try { entries.forEach(write); }
  catch (error) { prior.reverse().forEach(write); throw error; }
  target.dispatchEvent(new Event('sp_user_gps_updated'));
}
