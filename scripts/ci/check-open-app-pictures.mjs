#!/usr/bin/env node
/**
 * A PHONE LEFT OPEN OVER A RELEASE KEEPS ITS PICTURES (2027-01-01).
 *
 * An open app runs the page it already has, which asks for the pictures of that release. When
 * a change renames or deletes a picture the live site still uses, every open phone loses it
 * until it is restarted: seen on a real iPhone with the Poker Near Me icons.
 *
 * So a picture leaves in two changes. The first stops using it. A later one, once the live
 * code no longer names it, deletes it. This refuses a change that does both at once.
 *
 *   node scripts/ci/check-open-app-pictures.mjs --base origin/main
 *
 * exit 0 fine; 1 refused; 3 could not tell.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PICTURE = /\.(?:png|jpe?g|webp|avif|svg|gif)$/i;
const SHIPPED = ['src', 'pages', 'styles', 'public/*.json', 'public/*.html'];

/**
 * The deleted pictures the base still uses. `names(text)` says whether shipped code at the
 * base holds the text. A name built in code (`icons-v${n}/${name}.webp`) is caught by its folder.
 */
export function stillInUse(deleted, names) {
  return deleted.filter((file) => PICTURE.test(file)).filter((file) => {
    const url = file.replace(/^public/, '');
    return names(url) || (path.posix.dirname(url) !== '/images' && names(`${path.posix.dirname(url)}/$`));
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const at = process.argv.indexOf('--base');
  const base = at > 0 ? process.argv[at + 1] : 'origin/main';
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  let deleted;
  let point;
  try {
    try { point = git('merge-base', base, 'HEAD').trim(); } catch { point = base; }
    deleted = git('diff', '--no-renames', '--diff-filter=D', '--name-only', '-z', point, 'HEAD', '--', 'public').split('\0').filter(Boolean);
  } catch (error) {
    console.error(`check-open-app-pictures: cannot compare with ${base}: ${error.message}`);
    process.exit(3);
  }
  const names = (text) => {
    try { return Boolean(git('grep', '-lF', '-e', text, point, '--', ...SHIPPED).trim()); } catch (error) {
      if (error.status === 1) return false;
      throw error;
    }
  };
  const bad = stillInUse(deleted, names);
  if (bad.length) {
    console.error(`This change deletes ${bad.length} picture(s) the live site still asks for, so every phone with the app open would lose them:\n  ${bad.slice(0, 20).join('\n  ')}\nKeep the old file in this change and stop using it. Delete it in a later change, once this one is live.`);
    process.exit(1);
  }
  console.log(`check-open-app-pictures: ${deleted.filter((f) => PICTURE.test(f)).length} deleted, none still in use.`);
}
