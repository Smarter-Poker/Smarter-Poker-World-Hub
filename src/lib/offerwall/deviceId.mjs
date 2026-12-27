/**
 * First-party Micro Tasks device id. A random id is stored on this browser
 * and sent with start and launch. It is hashed on the server before storage.
 */
export const MICRO_TASK_DEVICE_KEY = 'sp-mt-device';

export function readOrCreateMicroTaskDeviceId(storage = (typeof localStorage === 'undefined' ? null : localStorage)) {
  if (!storage || typeof storage.getItem !== 'function') return '';
  try {
    const existing = String(storage.getItem(MICRO_TASK_DEVICE_KEY) || '').trim();
    if (/^[a-zA-Z0-9_-]{8,128}$/.test(existing)) return existing;
    const created = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `mt${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    storage.setItem(MICRO_TASK_DEVICE_KEY, created);
    return created;
  } catch {
    return '';
  }
}

export function microTaskDeviceHeaders(storage) {
  const id = readOrCreateMicroTaskDeviceId(storage);
  const headers = {};
  if (id) headers['X-Sp-Device'] = id;
  if (typeof navigator !== 'undefined' && navigator.webdriver) headers['X-Sp-Webdriver'] = '1';
  return headers;
}
