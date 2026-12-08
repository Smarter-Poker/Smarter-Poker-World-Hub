/** Pure route matchers for /start and /start/signup (zero framework imports). */

export function isStartLandingPath(pathname) {
  return pathname === '/start' || pathname === '/start/';
}

export function isStartSignupPath(pathname) {
  return pathname === '/start/signup' || pathname === '/start/signup/';
}

export function isStartDocumentPath(pathname) {
  return isStartLandingPath(pathname) || isStartSignupPath(pathname);
}
