import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_POKER_AVATAR,
  isLegacyLetterAvatarSvg,
  resolveAvatarDisplay,
} from '../src/lib/resolveAvatarDisplay.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('default poker avatar across World Hub is the Shadow Ninja when none is selected', () => {
  const tableAvatars = read('src/lib/tableAvatars.js');
  assert.match(tableAvatars, /export const HERO_DEFAULT_AVATAR = '\/avatars\/table\/free_ninja\.webp';/);

  const trainingTable = read('src/components/poker/TrainingGameTable.jsx');
  assert.doesNotMatch(trainingTable, /free_fox\.webp/);

  const avatarContext = read('src/contexts/AvatarContext.jsx');
  assert.match(avatarContext, /id:\s*'free-arch-002'[\s\S]*?imageUrl:\s*'\/avatars\/free\/ninja\.webp'[\s\S]*?name:\s*'Shadow Ninja'/);
  assert.doesNotMatch(avatarContext, /free_shark|\/avatars\/free\/shark\.webp/);

  const avatarService = read('src/services/avatar-service.js');
  assert.match(avatarService, /imageUrl:\s*avatarData\?\.image \|\| '\/avatars\/free\/ninja\.webp'/);
  // Regression guard: normalizeAvatarUrl & resolvePresetAvatar must accept .webp catalog entries
  assert.match(avatarService, /\^\\\/avatars\\\/\(vip\|free\)\\\/\(\[\^\/\.\]\+\)\\\.\(\?:png\|webp\)\$/);
  assert.match(avatarService, /const webpImage = `\/avatars\/\$\{tier\}\/\$\{slug\}\.webp`/);
  assert.match(avatarService, /isLegacyLetterAvatarSvg\(customUrl\)/);

  const avatarGallery = read('src/components/avatars/AvatarGallery.jsx');
  assert.match(avatarGallery, /currentAvatar\.imageUrl \|\| '\/avatars\/free\/ninja\.webp'/);

  // Hero seats in secondary poker tables default to Shadow Ninja
  const sandbox = read('src/components/sandbox/SandboxPokerTable.jsx');
  assert.match(sandbox, /const SANDBOX_AVATARS = \[\s*'\/avatars\/table\/free_ninja\.webp'/);

  const premium = read('src/components/poker/PremiumPokerTable.jsx');
  assert.match(premium, /const FALLBACK_TABLE_AVATARS = \[\s*'\/avatars\/table\/free_ninja\.webp'/);
  assert.match(premium, /trimmed\.startsWith\('\/avatars\/table\/'\)/);
  assert.match(premium, /isLegacyLetterSvgAvatar\(trimmed\)/);

  const liveTable = read('src/components/poker/LivePokerTable.jsx');
  assert.match(liveTable, /trimmed\.startsWith\('\/avatars\/table\/'\)/);
  assert.match(liveTable, /isLegacyLetterSvgAvatar\(trimmed\)/);

  const golden = read('src/components/poker/GoldenTemplateTable.jsx');
  assert.match(golden, /hero:\s*'\/avatars\/table\/free_ninja\.webp'/);
  assert.doesNotMatch(golden, /\/default-avatar\.png/);

  // Messenger Dock never falls back to bare letter initials
  const dock = read('src/components/messenger/dock/MessengerDock.jsx');
  const chat = read('src/components/messenger/dock/MessengerChat.jsx');
  assert.doesNotMatch(dock, /dock-initial/);
  assert.doesNotMatch(chat, /dock-initial/);
  assert.match(dock, /free_ninja@2x\.webp/);
  assert.match(chat, /free_ninja@2x\.webp/);

  assert.equal(fs.existsSync(path.join(root, 'public/avatars/table/free_ninja.webp')), true);
  assert.equal(fs.existsSync(path.join(root, 'public/avatars/table/free_ninja@2x.webp')), true);
  assert.equal(fs.existsSync(path.join(root, 'public/avatars/free/ninja.webp')), true);
  assert.equal(fs.existsSync(path.join(root, 'public/avatars/table/custom_slacky_14b3e77af33d@2x.webp')), true);
});

test('resolveAvatarDisplay preserves /avatars/table/* custom portraits, upgrades legacy letter SVGs, and defaults to Ninja', () => {
  assert.equal(DEFAULT_POKER_AVATAR, '/avatars/table/free_ninja.webp');
  assert.equal(resolveAvatarDisplay(null, 'user-1'), '/avatars/table/free_ninja.webp');
  assert.equal(resolveAvatarDisplay('', 'user-2'), '/avatars/table/free_ninja.webp');
  assert.equal(resolveAvatarDisplay(undefined), '/avatars/table/free_ninja.webp');

  // Must NEVER double-prefix already-table-optimized or custom portraits (regression guard)
  assert.equal(
    resolveAvatarDisplay('/avatars/table/custom_slacky_14b3e77af33d@2x.webp', 'slacky'),
    '/avatars/table/custom_slacky_14b3e77af33d@2x.webp'
  );
  assert.equal(
    resolveAvatarDisplay('/avatars/table/free_ninja@2x.webp', 'u1'),
    '/avatars/table/free_ninja@2x.webp'
  );

  // Maps gallery paths to table art
  assert.equal(resolveAvatarDisplay('/avatars/free/ninja.webp'), '/avatars/table/free_ninja.webp');
  assert.equal(resolveAvatarDisplay('/avatars/vip/wolf.webp'), '/avatars/table/vip_wolf.webp');
  assert.equal(resolveAvatarDisplay('/avatars/vip/wolf.png'), '/avatars/table/vip_wolf.webp');

  // Upgrades legacy letter-monogram SVG avatars to Shadow Ninja
  const legacyLetterSvg =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">' +
        '<defs><linearGradient id="g1"><stop offset="0%" stop-color="#111"/><stop offset="100%" stop-color="#222"/></linearGradient></defs>' +
        '<rect width="128" height="128" fill="url(#g1)"/>' +
        '<text x="50%" y="52%" letter-spacing="1">SL</text></svg>'
    );
  assert.equal(isLegacyLetterAvatarSvg(legacyLetterSvg), true);
  assert.equal(resolveAvatarDisplay(legacyLetterSvg, 'u1'), '/avatars/table/free_ninja.webp');

  // Preserves intentional non-alphanumeric poker-symbol Quick Avatars
  const quickSpadeSvg =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">' +
        '<rect width="128" height="128" fill="#3b82f6"/>' +
        '<text x="50%" y="54%">♠</text></svg>'
    );
  assert.equal(isLegacyLetterAvatarSvg(quickSpadeSvg), false);
  assert.equal(resolveAvatarDisplay(quickSpadeSvg, 'u1'), quickSpadeSvg);
});
