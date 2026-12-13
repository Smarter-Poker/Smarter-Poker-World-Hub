import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_POKER_AVATAR,
  DEFAULT_POKER_AVATAR_PERSISTED,
  isLegacyLetterAvatarSvg,
  resolveAvatarDisplay,
  resolveBirthAvatarUrl,
  sanitizeProfileAvatarUrl,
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

test('ensure-profile sanitizes birth avatar URLs, persists Shadow Ninja, and audited World Hub player surfaces never render letter initials', () => {
  // Server-side persistence sanitizer rejects unsafe schemes, SSRF/IP/localhost hosts,
  // CSS/HTML breaking chars, oversized strings, path traversal, and non-strings.
  const rejectedInputs = [
    null,
    undefined,
    '',
    '   ',
    12345,
    true,
    {},
    ['https://lh3.googleusercontent.com/a.jpg'],
    'javascript:alert(1)',
    'data:image/svg+xml,<svg/>',
    'http://example.com/avatar.png',
    'http://169.254.169.254/latest/meta-data',
    'https://169.254.169.254/avatar.png',
    'https://127.0.0.1/avatar.png',
    'https://10.0.0.1/avatar.png',
    'https://192.168.1.1/avatar.png',
    'https://[::1]/avatar.png',
    'https://0x7f000001/avatar.png',
    'https://2130706433/avatar.png',
    'https://localhost/avatar.png',
    'https://localhost./avatar.png',
    'https://metadata.google.internal/avatar.png',
    'https://user:pass@lh3.googleusercontent.com/a.jpg',
    '//evil.com/avatar.png',
    'https://cdn.example.com/a.png);background:url(x)',
    'https://cdn.example.com/a"b.png',
    '/avatars/table/../../etc/passwd',
    '/avatars/table/free_ninja.svg',
    'https://cdn.example.com/' + 'a'.repeat(2100) + '.png',
  ];
  for (const bad of rejectedInputs) {
    assert.equal(sanitizeProfileAvatarUrl(bad), null, `must reject ${JSON.stringify(bad)}`);
  }

  // Accepts safe built-in relative assets and public https:// OAuth/storage URLs
  assert.equal(
    sanitizeProfileAvatarUrl('/avatars/table/free_ninja@2x.webp'),
    '/avatars/table/free_ninja@2x.webp'
  );
  assert.equal(
    sanitizeProfileAvatarUrl('https://lh3.googleusercontent.com/a/ACg8ocK123=s96-c'),
    'https://lh3.googleusercontent.com/a/ACg8ocK123=s96-c'
  );
  assert.equal(
    sanitizeProfileAvatarUrl('https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/u1.webp'),
    'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/u1.webp'
  );

  // resolveBirthAvatarUrl prefers server-verified authUser.user_metadata and falls back to Ninja
  assert.equal(
    resolveBirthAvatarUrl({
      authUser: { user_metadata: { picture: 'https://lh3.googleusercontent.com/verified.jpg' } },
      bodyAvatarUrl: 'javascript:alert(1)',
      bodyMetadata: { avatar_url: 'https://evil.example/untrusted.jpg' },
    }),
    'https://lh3.googleusercontent.com/verified.jpg'
  );
  assert.equal(
    resolveBirthAvatarUrl({
      authUser: { user_metadata: {} },
      bodyAvatarUrl: 42,
      bodyMetadata: { avatar_url: 'javascript:alert(1)', picture: ['bad'] },
    }),
    DEFAULT_POKER_AVATAR_PERSISTED
  );

  const ensureProfile = read('pages/api/auth/ensure-profile.js');
  assert.match(ensureProfile, /resolveBirthAvatarUrl\(/);
  assert.match(ensureProfile, /arena_avatar_url:\s*DEFAULT_POKER_AVATAR_PERSISTED/);
  assert.doesNotMatch(ensureProfile, /metadata\?\.arena_avatar_url/, 'ensure-profile must never write caller-controlled metadata.arena_avatar_url');
  assert.match(ensureProfile, /avatar_url:\s*birthAvatarUrl/);
  assert.match(ensureProfile, /\.\.\.\(!emailMatch\.avatar_url \? \{ avatar_url: birthAvatarUrl \} : \{\}\)/);

  const surfaces = [
    'src/components/messenger/Avatar.js',
    'pages/u/[username].js',
    'pages/hub/leaderboards.js',
    'src/components/club-arena/BBJDisplay.js',
    'src/components/club-arena/game/HeroSection.jsx',
    'src/components/club-arena/game/PlayerSeat.jsx',
    'pages/hub/training/leaderboard.js',
    'pages/hub/training/community-leaderboard.js',
    'pages/hub/training/training-feed.js',
    'src/components/training/TrainingLeaderboard.tsx',
    'src/components/social/ReferralCrewCard.js',
    'src/components/social/SharedPostCard.jsx',
    'src/components/social/TournamentStoryCard.jsx',
    'src/components/calls/CallScreen.jsx',
    'src/components/calls/IncomingCallScreen.jsx',
    'src/components/poker-near-me/SocialLayer.jsx',
    'src/components/poker-near-me/VenueReviews.jsx',
    'src/components/poker/VenueReviews.js',
    'src/components/poker/LivePokerTable.jsx',
    'src/components/poker/PlayerQuickView.jsx',
    'src/components/bankroll/PlayerNotes.jsx',
    'src/components/home-games/HostRosterPickerModal.jsx',
    'src/components/social/GhostPostCard.jsx',
    'src/components/social/ShareStreakLeaderboard.jsx',
    'src/components/social/ClubPageDashboard.jsx',
    'src/components/social/PublicGameBoard.jsx',
    'src/components/store/DiamondWalletModal.jsx',
    'pages/hub/venues/[id].js',
    'pages/club/[id].js',
    'pages/hub/home-games/[slug].js',
    'pages/hub/home-games/[slug]/dashboard.js',
    'pages/hub/messenger/requests.js',
    'pages/hub/settings.js',
    'pages/hub/social-pages/[pageId].js',
  ];
  for (const rel of surfaces) {
    const src = read(rel);
    assert.match(src, /resolveAvatarDisplay\(/, `${rel} must route player avatars through resolveAvatarDisplay`);
  }

  assert.doesNotMatch(read('src/components/messenger/Avatar.js'), /const initials =/);
  assert.doesNotMatch(read('pages/u/[username].js'), /const initials =/);
  assert.doesNotMatch(read('pages/hub/leaderboards.js'), /const initials =/);
  assert.doesNotMatch(read('pages/hub/training/leaderboard.js'), /avatarFallback/);
  assert.doesNotMatch(read('src/components/social/SharedPostCard.jsx'), /const initials\s*=/);
  assert.doesNotMatch(read('src/components/calls/CallScreen.jsx'), /!peer\?\.avatar && initials/);
  assert.doesNotMatch(read('src/components/calls/IncomingCallScreen.jsx'), /!call\.peer\?\.avatar && name\.slice/);
  assert.doesNotMatch(read('src/components/poker-near-me/VenueReviews.jsx'), /pnm-reviews__avatar--initial/);
  assert.doesNotMatch(read('src/components/store/DiamondWalletModal.jsx'), /sendMatchInitial/);
  assert.doesNotMatch(read('src/components/poker/LivePokerTable.jsx'), /e\.target\.src\s*=\s*`data:image\/svg\+xml/);
  assert.doesNotMatch(read('src/components/poker/LivePokerTable.jsx'), /\{\(player\?\.displayName \|\| '\?'\)\[0\]\.toUpperCase\(\)\}/);
  assert.doesNotMatch(read('src/components/poker/PlayerQuickView.jsx'), /\[0\]\.toUpperCase\(\)/);
});
