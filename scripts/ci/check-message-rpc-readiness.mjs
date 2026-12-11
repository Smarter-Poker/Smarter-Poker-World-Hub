#!/usr/bin/env node
import { pathToFileURL } from 'node:url';

// A catalogue entry proves a name, not which overload PostgREST can call.
// These fixed inputs exercise the installed no-write refusal/empty paths.
// Do not accept message content, user IDs or request IDs from CI arguments.
const SEND_ARGUMENTS = Object.freeze({
  p_conversation_id: null,
  p_sender_id: null,
  p_request_id: null,
  p_content: null,
  p_message_type: null,
  p_metadata: null,
  p_notification_preview: null,
});
const CLAIM_ARGUMENTS = Object.freeze({ p_sender_id: null, p_request_id: null });
const MAX_REQUEST_MS = 5_000;

async function postNullProbe(origin, key, name, args, fetchImpl, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('deadline'));
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      (async () => {
        const response = await fetchImpl(`${origin}/rest/v1/rpc/${name}`, {
          method: 'POST',
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(args),
          redirect: 'error',
          cache: 'no-store',
          signal: controller.signal,
        });
        return { status: response.status, body: await response.json() };
      })(),
      deadline,
    ]);
  } catch {
    // A proxy/fetch error can contain headers or a reflected credential.
    // Neither its text nor the server response body belongs in CI output.
    throw new Error(`${name}: readiness ${controller.signal.aborted ? 'timed out' : 'request failed'}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function checkMessageRpcReadiness({
  env = process.env,
  fetchImpl = globalThis.fetch,
  timeoutMs = MAX_REQUEST_MS,
} = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const configuredUrl = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!key || !configuredUrl) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_URL are required; readiness was not checked');
  }
  let url;
  try { url = new URL(configuredUrl); } catch { /* Refuse below without echoing the input. */ }
  if (!url || url.protocol !== 'https:' || url.username || url.password
      || url.search || url.hash || url.pathname !== '/') {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL must be an HTTPS origin without credentials, path, query or fragment');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_REQUEST_MS) {
    throw new Error('Readiness timeout must be a positive integer no greater than 5000 ms');
  }

  const send = await postNullProbe(url.origin, key, 'fn_send_message_once', SEND_ARGUMENTS, fetchImpl, timeoutMs);
  if (send.status !== 400 || !send.body || Array.isArray(send.body)
      || send.body.code !== '22023' || send.body.message !== 'Invalid Message Notification Preview') {
    throw new Error('fn_send_message_once: expected HTTP 400 with 22023 / Invalid Message Notification Preview; seven-argument readiness was not proved');
  }
  const claim = await postNullProbe(url.origin, key, 'fn_claim_message_push', CLAIM_ARGUMENTS, fetchImpl, timeoutMs);
  if (claim.status !== 200 || !Array.isArray(claim.body) || claim.body.length !== 0) {
    throw new Error('fn_claim_message_push: expected HTTP 200 with an empty array; claim readiness was not proved');
  }
  return { sendPreviewRefused: true, nullClaimEmpty: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 2) throw new Error('This readiness probe accepts no arguments');
    await checkMessageRpcReadiness();
    console.log('Message RPC readiness passed: seven-argument preview refusal and null claim both verified.');
  } catch (error) {
    console.error(`Message RPC readiness failed: ${error.message}`);
    process.exitCode = 1;
  }
}
