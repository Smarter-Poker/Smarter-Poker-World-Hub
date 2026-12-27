/**
 * Browser helper: mark native-app requests. The server still decides from
 * Origin, Referer, User-Agent, and this header together. Sending the header
 * on the website cannot unlock more offers.
 */
export function nativeAppRequestHeaders(extra = {}) {
  const headers = { ...extra };
  if (typeof window !== 'undefined' && window.Capacitor) {
    headers['X-Smarter-Native-App'] = '1';
  }
  return headers;
}
