/**
 * What a sign-in check was handed when it was not an answer from the login
 * service. On 2026-12-31 the checks got a web page instead of JSON on and off
 * for 47 minutes, and the alert kept only "Unexpected token '<'": no status, no sender,
 * nothing to ask the provider about. This names them. It never retries and never
 * turns a failure into a pass.
 */
const HEADERS_THAT_NAME_THE_SENDER = ['server', 'cf-ray', 'cf-mitigated', 'retry-after', 'x-vercel-id'];

export function describeAuthPage(response, text) {
  const title = /<title[^>]*>([^<]*)/i.exec(text)?.[1]?.replace(/\s+/g, ' ').trim().slice(0, 80);
  return [
    `the login service did not answer; a web page came back (HTTP ${response.status})`,
    title ? `titled "${title}"` : null,
    ...HEADERS_THAT_NAME_THE_SENDER.map((name) => {
      const value = response.headers.get(name);
      return value ? `${name}=${value.slice(0, 80)}` : null;
    }),
  ].filter(Boolean).join(', ');
}

/** Fetch for a sign-in check's own client: an HTML answer fails with its evidence. */
export async function fetchNamingAuthPages(input, init) {
  const nextInit =
    init?.signal || typeof AbortSignal === 'undefined' || typeof AbortSignal.timeout !== 'function'
      ? init
      : { ...init, signal: AbortSignal.timeout(10_000) };
  const response = await fetch(input, nextInit);
  const url = typeof input === 'string' ? input : input?.url || String(input);
  if (!url.includes('/auth/v1/')) return response;
  const contentType = response.headers.get('content-type') || '';
  if (/text\/html/i.test(contentType)) {
    throw new Error(describeAuthPage(response, await response.text()));
  }
  if (!/application\/json/i.test(contentType) && typeof response.clone === 'function') {
    const peek = await response.clone().text().catch(() => '');
    if (/^\s*<(?:!doctype|html)\b/i.test(peek)) {
      throw new Error(describeAuthPage(response, peek));
    }
  }
  return response;
}
