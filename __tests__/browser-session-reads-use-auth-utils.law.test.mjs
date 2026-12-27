// A browser file on main that the pre-commit hook refuses blocks every merge of
// main into a branch: the merge stages the file and CHECK C of
// scripts/hooks/pre-commit-core.sh rejects the commit. The hook runs only where
// it is installed, so on 2026-12-22 OfferwallEarnPanel.jsx reached main with a
// raw supabase.auth.getSession() and #4540 could not take main. This runs the
// same rule over the whole tree in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => readFileSync(`${ROOT}/${file}`, 'utf8');
const RAW_READ = /supabase\.auth\.get(User|Session)/;

// Files the hook itself allows a raw session read in.
const HOOK_ALLOWS = ['pages/auth/callback.js', 'src/lib/commander/openClubCommander.js'];
const HOOK_SKIPS = /authUtils|AvatarContext|safeSupabase/;

// Older files that already match (two only in comments). Remove one when it is
// fixed; never add one, use getFreshAccessToken / getAuthUser from authUtils.
const EXISTING = [
  'src/lib/club-arena/apiClient.js',
  'src/lib/messengerPrefsSync.js',
  'src/lib/rewards/auth.js',
  'src/lib/rewards/passportClient.js',
  'src/utils/authGuard.js',
];

test('no new browser file reads the Supabase session directly', () => {
  const files = execFileSync('git', ['ls-files', '--', 'src', 'pages'], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  }).split('\n').filter((file) => /\.(js|jsx|ts|tsx)$/.test(file)
    && !file.startsWith('pages/api/') && !HOOK_SKIPS.test(file) && !HOOK_ALLOWS.includes(file));
  assert.ok(files.length > 500, 'the scan must see the source tree');
  assert.deepEqual(files.filter((file) => RAW_READ.test(read(file))).sort(), EXISTING);
});

test('the offer wall panel reads its token inside the try, so a failure is shown', () => {
  const panel = read('src/components/diamond-store/OfferwallEarnPanel.jsx');
  assert.match(panel, /import \{[^}]*\bgetFreshAccessToken\b[^}]*\} from '..\/..\/lib\/authUtils'/);
  assert.match(panel, /try \{\s*token = await Promise\.race\(\[\s*getFreshAccessToken\(\),/);
});
