// A club is created by fn_create_club_atomic and by nothing else (Club Arena
// issue 13660). create-club.js inserted the rows itself: a random public number
// with no second try, no membership limit, no closed-creation switch, and an
// owner row written separately. Every one of those is the function's job.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ROUTE = 'pages/api/club-arena/create-club.js';
const KEY = '11111111-1111-4111-8111-111111111111';

async function post(answer, key = KEY) {
  const calls = [];
  const source = readFileSync(`${ROOT}${ROUTE}`, 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/^const \{.*\} = require\(.*$/gm, '')
    .replace('export default async function handler', 'globalThis.handler = async function handler');
  const context = {
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' } },
    console: { warn() {} },
    randomUUID: createRequire(import.meta.url)('node:crypto').randomUUID,
    createClient: (_url, apiKey, options) => ({
      rpc: async (name, args) => {
        calls.push({ name, args, apiKey, auth: options?.global?.headers?.Authorization });
        return answer;
      },
      from: (table) => assert.fail(`the route wrote ${table} itself`),
    }),
    getServerUserWithFallback: async () => ({ user: { id: 'player' }, error: null }),
    applyRateLimit: () => true,
    sanitizeClubName: (name) => name.trim(),
    reportApiError() {},
    invalidateMessengerClubMetadataCache() {},
    checkIdempotency: () => false,
  };
  vm.runInNewContext(source, context);
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await context.handler({ method: 'POST', headers: { authorization: 'Bearer player-token', 'x-idempotency-key': key }, body: { name: ' Kings ' } }, res);
  return { calls, code: res.code, body: JSON.parse(JSON.stringify(res.body)) };
}

test('the route asks the database function, as the player, once', async () => {
  const { calls, code, body } = await post({ data: { id: 'club', club_id: 54321 }, error: null });
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{
    name: 'fn_create_club_atomic', args: { p_request_id: KEY, p_name: 'Kings' },
    apiKey: 'anon', auth: 'Bearer player-token',
  }]);
  assert.equal(code, 200);
  assert.equal(body.club.club_id, 54321);
});

test('a key that is not a UUID still gets a valid request id', async () => {
  const { calls } = await post({ data: { id: 'club' }, error: null }, 'old-client-key');
  assert.match(calls[0].args.p_request_id, /^[0-9a-f]{8}-[0-9a-f-]{27}$/);
});

test('a refusal is answered as a refusal, and no club is never a success', async () => {
  const refused = async (code) => (await post({ data: null, error: { code, message: 'words' } })).code;
  assert.deepEqual(await Promise.all(['22023', '23505', '23514', 'P0001', '57014'].map(refused)), [400, 409, 409, 503, 500]);
  assert.equal((await post({ data: null, error: null })).code, 500);
});

test('no page, route or library inserts into clubs', () => {
  const files = execFileSync('git', ['grep', '-lE', "from\\(['\"]clubs['\"]\\)", '--', 'pages', 'src', 'lib'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n');
  assert.ok(files.length > 5);
  const offenders = files.filter((f) => /from\(['"]clubs['"]\)\s*\.(insert|upsert)\(/.test(readFileSync(`${ROOT}${f}`, 'utf8')));
  assert.deepEqual(offenders, []);
});
