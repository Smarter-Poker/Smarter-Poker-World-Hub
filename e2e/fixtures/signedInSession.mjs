/**
 * How a check signs in with the designated test account (2026-12-22).
 *
 * Not through the sign-in form. The form asks /api/auth/front-door first, and
 * that door's job is to refuse automated browsers (src/lib/security/botGate.mjs).
 * It did: the password was accepted, the door answered "bot verdict", the page
 * ended the session, and the check reported a 45 second timeout as if the site
 * were down. A check that types into the form passes or fails on a bot score.
 *
 * So the session is asked for here, in Node, and only the session enters the
 * browser. No page, step name, screenshot or report ever holds a password.
 * Law: __tests__/no-test-report-carries-a-password.law.test.mjs.
 */
export const AUTH_STORAGE_KEY = 'smarter-poker-auth';

/** Asks Supabase Auth for a session. The error names the reason, never the values sent. */
export async function passwordSession({
  email = process.env.TEST_USER_EMAIL,
  password = process.env.TEST_USER_PASSWORD,
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
  anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  fetchImpl = fetch,
} = {}) {
  const missing = Object.entries({
    TEST_USER_EMAIL: email, TEST_USER_PASSWORD: password,
    NEXT_PUBLIC_SUPABASE_URL: supabaseUrl, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey,
  }).filter(([, value]) => !value).map(([name]) => name);
  if (missing.length) throw new Error(`Cannot sign in the test account: ${missing.join(', ')} not set`);
  let response;
  try {
    response = await fetchImpl(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    throw new Error(`Supabase Auth did not answer the test account sign-in (${error?.name || 'error'})`);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.access_token || !body?.refresh_token || !body?.user?.id) {
    const code = /^[a-z_]{1,60}$/.test(body?.error_code || '') ? ` ${body.error_code}` : '';
    throw new Error(`Supabase Auth refused the test account sign-in: HTTP ${response.status}${code}`);
  }
  return { ...body, expires_at: body.expires_at || Math.floor(Date.now() / 1000) + Number(body.expires_in || 3600) };
}

/** Puts the session in this page's browser context, opens the Hub and proves the site kept it. */
export async function openHubSignedIn(page, session, { origin = '' } = {}) {
  // Any same-origin document will do; this one runs no application code.
  await page.goto(`${origin}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.evaluate(({ key, value }) => {
    localStorage.setItem(key, JSON.stringify(value));
    // The product offers notifications once, 20 seconds after a player lands.
    // Unrecorded, it opens over whatever a check is doing.
    localStorage.setItem(`sp_firstrun_notif_v2_${value.user.id}`, String(Date.now()));
  }, { key: AUTH_STORAGE_KEY, value: session });
  await page.goto(`${origin}/hub`, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForTimeout(1000);
  const kept = await page.evaluate(key => {
    try { return JSON.parse(localStorage.getItem(key) || 'null')?.user?.id || null; } catch { return null; }
  }, AUTH_STORAGE_KEY);
  if (kept !== session.user.id || !new URL(page.url()).pathname.startsWith('/hub')) {
    throw new Error('The site did not keep the test account session');
  }
  return kept;
}
