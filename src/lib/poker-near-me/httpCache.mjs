/**
 * Zero-dependency weak ETag + If-None-Match 304 + Vary: Accept-Encoding helper
 * for Next.js API routes. Never imports heavy Node crypto or external packages.
 */

export function computeWeakEtag(prefix, value) {
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = ((h2 << 5) + h2) ^ c;
  }
  return `W/"${prefix}-${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}-${raw.length}"`;
}

export function sendJsonWithEtag(req, res, payload, options = {}) {
  const {
    prefix = 'pnm',
    status = 200,
    cacheControl = null,
    skipEtag = false,
    hashSource = payload,
  } = options;

  if (typeof res?.setHeader === 'function') {
    if (cacheControl) {
      res.setHeader('Cache-Control', cacheControl);
    }
    res.setHeader('Vary', 'Accept-Encoding');
  }

  if (!skipEtag && status === 200) {
    const etag = computeWeakEtag(prefix, hashSource);
    if (typeof res?.setHeader === 'function') {
      res.setHeader('ETag', etag);
    }
    const inm = String(req?.headers?.['if-none-match'] || '').trim();
    if (inm && inm === etag && typeof res?.end === 'function') {
      return res.status(304).end();
    }
  }

  return res.status(status).json(payload);
}
