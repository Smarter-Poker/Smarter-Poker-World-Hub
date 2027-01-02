import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const header = readFileSync(join(root, 'src/components/ui/UniversalHeader.js'), 'utf8');
const commander = readFileSync(
  join(root, 'vendor/commander-shared/src/components/commander/shared/CommanderLayout.jsx'),
  'utf8'
);
const appRoot = readFileSync(join(root, 'pages/_app.js'), 'utf8');
const headerStatsApi = readFileSync(join(root, 'pages/api/user/get-header-stats.js'), 'utf8');
const portraitResolver = readFileSync(join(root, 'src/lib/headerPortrait.js'), 'utf8');
const surface = readFileSync(join(root, 'src/components/ui/ApprovedHeaderSurface.jsx'), 'utf8');
const skinSource = readFileSync(join(root, 'src/components/ui/approvedHeaderSkin.js'), 'utf8');
const skin = await import(`data:text/javascript;base64,${Buffer.from(skinSource).toString('base64')}`);
const { approvedHeaderCss, approvedHeaderSurfaceHeight } = skin;


const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory()
    ? walk(path)
    : /\.(js|jsx|tsx)$/.test(name) && !/\.xml\.(js|jsx|tsx)$/.test(name)
      ? [path]
      : [];
});

const pageRoute = (file) => {
  const route = `/${relative(join(root, 'pages'), file)}`
    .split(sep).join('/')
    .replace(/\.(js|jsx|tsx)$/, '')
    .replace(/\/index$/, '');
  return route || '/';
};

const moduleExtensions = ['.js', '.jsx', '.ts', '.tsx'];
const sharedHeaderRender = /<(?:UniversalHeader|CommanderLayout|CommanderPageShell|DiscoveryLayout|HubLayout)\b/;

const resolveRelativeModule = (fromFile, specifier) => {
  if (!specifier.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), specifier);
  return [
    base,
    ...moduleExtensions.map((extension) => `${base}${extension}`),
    ...moduleExtensions.map((extension) => join(base, `index${extension}`)),
  ].find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) || null;
};

const moduleOwnsHeader = (entryFile, seen = new Set()) => {
  if (!entryFile || seen.has(entryFile)) return false;
  seen.add(entryFile);
  const source = readFileSync(entryFile, 'utf8');
  if (sharedHeaderRender.test(source)) return true;

  const imports = [...source.matchAll(
    /(?:import\s+(?:[^'";]+?\s+from\s+)?|export\s+(?:\*|\{[^}]*\})\s+from\s+|import\s*\(|require\s*\()\s*['"]([^'"]+)['"]/g
  )];
  return imports.some((match) => {
    const dependency = resolveRelativeModule(entryFile, match[1]);
    return dependency ? moduleOwnsHeader(dependency, seen) : false;
  });
};

test('the approved hamburger source and desktop crop are pinned', () => {
  const source = join(root, 'public/images/global-header/global-header-approved-source.png');
  const crop = join(root, 'public/images/global-header/global-header-desktop.png');
  assert.ok(existsSync(source));
  assert.ok(existsSync(crop));
  assert.equal(
    createHash('sha256').update(readFileSync(source)).digest('hex'),
    '37f2dd1cf6bf264c20402a1a928fa053bcdde4866b231e6d9c5f7d158d01df2a'
  );
  assert.equal(
    createHash('sha256').update(readFileSync(crop)).digest('hex'),
    '7c5613a84a395abd6b9527785b46c99fb28b6264e2258bee366a04cac5500c7f'
  );
});

test('World Hub retains every approved action, live state and canonical menu ownership', () => {
  assert.match(header, /^import dynamic from 'next\/dynamic';$/m);
  assert.match(header, /^const ApprovedHeaderSurface = dynamic\(\(\) => import\('\.\/ApprovedHeaderSurface'\), \{ ssr: true \}\);$/m);
  assert.doesNotMatch(header, /^import ApprovedHeaderSurface from/m);
  assert.equal(header.match(/<ApprovedHeaderSurface\b/g)?.length, 1);
  assert.match(header, /avatarSrc=\{displayAvatar \|\| '\/default-avatar\.png'\}/);
  assert.match(header, /isVip=\{safeIsVip\}/);
  assert.match(header, /unreadCount=\{safeUnreadCount\}/);
  assert.match(header, /notificationCount=\{safeNotificationCount\}/);
  assert.match(header, /onBack=\{onBackClick \|\| handleBack\}/);
  assert.match(header, /onHub=\{\(\) => router\.push\('\/hub'\)\}/);
  assert.match(header, /onProfile=\{goToProfile\}/);
  assert.match(header, /setCommandMenuOpen\(true\)/);
  assert.match(header, /'data-menu-symbol': 'hamburger'/);
  assert.match(header, /onCommandMenuOpenChange\?\.\(nextOpen\)/);
  assert.match(header, /isCommandMenuControlled/);
  assert.match(header, /onWallet=\{\(\) => setIsWalletOpen\(true\)\}/);
  assert.match(header, /onVip=\{\(\) => router\.push\('\/hub\/vip-membership\/manage'\)\}/);
  assert.match(header, /onMessages=\{\(\) => router\.push\('\/hub\/messenger'\)\}/);
  assert.match(header, /onNotifications=\{\(\) => openOverlay\('notifications'\)\}/);
  assert.match(header, /`Open \$\{resolvedHeaderWorld\.label\} Command Menu`/);
  assert.match(header, /: 'Open Menu'/);

  for (const label of [
    'Go Back', 'Go To The Hub', 'Diamond Wallet',
    'VIP Membership Active',
  ]) {
    assert.match(surface, new RegExp(`aria-label="${label}"`));
  }
});

test('World Hub keeps the opaque fixed slot, clearance and real profile selection', () => {
  assert.match(header, /\.approved-global-header\s*\{[^}]*position: fixed;[^}]*inset: 0 0 auto;[^}]*background: #000000;/);
  assert.match(header, /const headerInPlace = useGlobalHeaderSlot\(globalHeader, isMounted\);/);
  assert.doesNotMatch(header, /\{renderHeader\(/);
  assert.match(header, /approved-global-header__clearance" aria-hidden="true"/);
  assert.match(header, /ref=\{publishHeaderHeight\}/);
  assert.equal(approvedHeaderSurfaceHeight, 'clamp(56px, 7vw, 92px)');
  assert.match(approvedHeaderCss, /\.approved-global-header,\s*\.approved-global-header__clearance\s*\{\s*--approved-header-surface-height: clamp\(56px, 7vw, 92px\);/);
  assert.match(surface, /<style dangerouslySetInnerHTML=\{\{ __html: approvedHeaderCss \}\} \/>/);
  assert.doesNotMatch(header, /--approved-header-surface-height\s*:/);
  assert.doesNotMatch(header, /^import .*from '\.\/approvedHeaderSkin';$/m);
  assert.match(header, /padding-inline: env\(safe-area-inset-left, 0px\) env\(safe-area-inset-right, 0px\)/);
  assert.match(header, /resolveHeaderPortrait\([\s\S]*?user\?\.useAvatarAsProfilePic === true/);
  assert.doesNotMatch(header, /contextAvatar\?\.imageUrl \|\| user\?\.avatar/);
  assert.match(portraitResolver, /if \(useAvatarAsProfilePic\) return arenaAvatarUrl \|\| profilePhotoUrl/);
  assert.match(portraitResolver, /return profilePhotoUrl \|\| null/);
  assert.match(headerStatsApi, /arena_avatar_url, use_avatar_as_profile_pic/);
  assert.match(headerStatsApi, /use_avatar_as_profile_pic: profile\.use_avatar_as_profile_pic === true/);
});

test('below-header content uses the same first-paint reserve until the live measurement arrives', () => {
  assert.ok(approvedHeaderCss.includes(`--sp-hub-header-reserve: calc(var(--approved-header-safe-top, 0px) + ${approvedHeaderSurfaceHeight});`));
  assert.equal(header.match(/:root,\s*\.approved-global-header,\s*\.approved-global-header__clearance\s*\{\s*--approved-header-safe-top:/g)?.length, 3);
  for (const file of ['src/world/WorldHubLayout.module.css', 'src/components/seo/GuestConversionBar.jsx', 'src/components/trivia/SeatTicketCountdownPill.jsx']) {
    const source = readFileSync(join(root, file), 'utf8');
    assert.match(source, /var\(\s*--sp-header-height,\s*var\(--sp-hub-header-reserve, 68px\)/, file);
    assert.doesNotMatch(source, /clamp\(58px, 10\.2vw, 168px\)|100vw \* 168 \/ 1648/, file);
  }
});

test('Commander consumes the same surface, live portrait, entitlement and existing actions', () => {
  assert.match(commander, /import ApprovedHeaderSurface from '[^']*src\/components\/ui\/ApprovedHeaderSurface'/);
  assert.equal(commander.match(/<ApprovedHeaderSurface\b/g)?.length, 1);
  assert.match(commander, /prefix="cmd-approved-header"/);
  assert.match(commander, /avatarSrc=\{profileAvatar\}/);
  assert.match(commander, /isVip=\{isVip\}/);
  assert.match(commander, /resolveHeaderPortrait\(profilePhotoUrl, arenaAvatarUrl, useAvatarAsProfilePic\)/);
  assert.match(commander, /resolveActiveVip\(!!profile\.is_vip, profile\.vip_expires_at\)/);
  assert.match(commander, /\.cmd-approved-header\s*\{[^}]*position: sticky;[^}]*background: #000000;/);
  assert.match(commander, /onClick: \(\) => setMenuOpen\(true\)/);
  assert.match(commander, /onBack=\{\(\) => router\.back\(\)\}/);
  for (const [prop, route] of [
    ['onHub', '/hub'], ['onProfile', '/hub/profile'],
    ['onWallet', '/hub/diamond-store'], ['onVip', '/hub/vip-membership/manage'],
    ['onMessages', '/hub/messenger'], ['onNotifications', '/hub/notifications'],
  ]) {
    assert.ok(commander.includes(`${prop}={() => router.push('${route}')}`), `${prop} keeps ${route}`);
  }
});

test('one native row preserves circular portraits independently of touch targets at every width', () => {
  assert.match(approvedHeaderCss, /\.sp-header-frame\s*\{[^}]*--sp-header-surface-height: clamp\(56px, 7vw, 92px\)/);
  assert.match(approvedHeaderCss, /\.sp-header-frame\s*\{[^}]*display: grid;[^}]*height: var\(--sp-header-surface-height\)/);
  assert.match(approvedHeaderCss, /\.sp-header-frame \.sp-header-avatar-slot\s*\{[^}]*height: auto;[^}]*aspect-ratio: 1;[^}]*border: 1px solid #c6cbd0;[^}]*border-radius: 50%;/);
  // The photo is the circle's width and square (2026-12-01): height: 100% of
  // the aspect-ratio circle drew non-square photos in WebKit and under the
  // site-wide image reset. See global-header-profile-frame-law.test.mjs.
  assert.match(approvedHeaderCss, /\.sp-header-frame \.sp-header-avatar\s*\{[^}]*width: 100%;[^}]*height: auto;[^}]*aspect-ratio: 1;[^}]*object-fit: cover;/);
  // November 30: the owner rejected the separate mobile actions row. The
  // rendered browser matrix checks actual geometry as well as these contracts.
  assert.doesNotMatch(approvedHeaderCss, /grid-template-rows:\s*48px\s+48px|grid-row:\s*2\b|height:\s*110px/);
  assert.match(approvedHeaderCss, /\.sp-header-frame \.sp-header-button\s*\{[^}]*min-height: 44px/);
  const globalCss = readFileSync(join(root, 'src/index.css'), 'utf8');
  assert.match(globalCss, /button:not\(\.sp-icon-btn\):not\(\.approved-global-header__button\)/);
});

test('VIP occupies a fifth real slot only for members, with no shimmer or selector box', () => {
  assert.match(surface, /\{isVip && \(/);
  assert.match(surface, /data-vip-active="true"/);
  assert.match(surface, /vip--active/);
  assert.match(approvedHeaderCss, /--sp-header-action-count: 4;/);
  assert.match(approvedHeaderCss, /data-membership='vip'[^}]*--sp-header-action-count: 5;/);
  assert.match(approvedHeaderCss, /repeat\(var\(--sp-header-action-count\), minmax\(0, 1fr\)\)/);
  for (const source of [header, commander, surface, approvedHeaderCss]) {
    assert.doesNotMatch(source, /:not\([^)]*vip--active\)::after/);
    assert.doesNotMatch(source, /vip--active\s*\{/);
    assert.doesNotMatch(source, /inset 0 0 0 1px rgba\(255, 255, 255, \.92\)/);
    assert.doesNotMatch(source, /shimmer/i);
  }
});

test('mobile unread badges remain readable and separately placed above the icons', () => {
  assert.match(approvedHeaderCss, /\.sp-header-frame \.sp-header-badge\s*\{[^}]*position: absolute;[^}]*min-width: 18px;[^}]*min-height: 18px;/);
  assert.match(approvedHeaderCss, /font: 800 11px\/1 system-ui, sans-serif/);
  assert.match(approvedHeaderCss, /@media \(max-width: 599px\)[\s\S]*?\.sp-header-frame \.sp-header-badge\s*\{\s*top: 0;\s*right: 3px;/);
  assert.match(surface, /aria-live="polite" aria-atomic="true"/);
});

// Execute the actual shared JSX. Only package resolution is supplied here;
// no action, entitlement, badge or portrait behavior is replaced by a mock.
const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const compiled = ts.transpileModule(surface, {
  fileName: 'ApprovedHeaderSurface.jsx',
  compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  },
}).outputText;
const presenterModule = { exports: {} };
new Function('require', 'module', 'exports', compiled)((name) => {
  if (name === './approvedHeaderSkin') return skin;
  if (name === 'react' || name === 'react/jsx-runtime') return require(name);
  throw new Error(`Unexpected presenter dependency: ${name}`);
}, presenterModule, presenterModule.exports);
const ApprovedHeaderSurface = presenterModule.exports.default;
const textContent = (node) => typeof node === 'string' ? node : node.children.map(textContent).join('');

for (const prefix of ['approved-global-header', 'cmd-approved-header']) {
  test(`${prefix}: real presenter retains its spoken labels and every action when the membership changes`, async () => {
    const previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    let view;
    const actions = [];
    const props = {
      prefix,
      menuProps: {
        'aria-label': 'Open Test Command Menu',
        'aria-expanded': true,
        'aria-controls': 'test-command-menu',
        'data-menu-symbol': 'hamburger',
        onClick: () => actions.push('menu'),
      },
      onBack: () => actions.push('back'), onHub: () => actions.push('hub'),
      onProfile: () => actions.push('profile'), onWallet: () => actions.push('wallet'),
      onVip: () => actions.push('vip'), onMessages: () => actions.push('messages'),
      onNotifications: () => actions.push('notifications'),
      avatarSrc: '/test-member-one.png', isVip: true, unreadCount: 3, notificationCount: 105,
    };
    try {
      await act(async () => { view = create(React.createElement(ApprovedHeaderSurface, props)); });
      const preloads = view.root.findAllByType('link');
      assert.equal(preloads.length, 3);
      assert.deepEqual(preloads.map((link) => link.props.href).sort(), Object.values(skin.approvedHeaderAssets).map((asset) => asset.avif).sort());
      for (const link of preloads) {
        assert.equal(link.props.rel, 'preload');
        assert.equal(link.props.as, 'image');
        assert.equal(link.props.type, 'image/avif');
        assert.equal(link.props.fetchpriority, 'high');
      }
      const group = () => view.root.findByProps({ className: 'sp-header-actions' });
      const labels = () => group().findAllByType('button').map((button) => button.props['aria-label']);
      const hub = prefix === 'approved-global-header';
      assert.equal(view.root.findByProps({ className: 'sp-header-frame' }).props['data-header-theme'], hub ? 'cobalt' : 'chrome');
      const messaging = hub ? ['Inbox Messages', 'Alerts And Notifications'] : ['Messages', 'Notifications'];
      assert.deepEqual(labels(), ['My Profile', 'Diamond Wallet', 'VIP Membership Active', ...messaging]);
      assert.equal(view.root.findByProps({ className: 'sp-header-frame' }).props['data-membership'], 'vip');
      const buttons = view.root.findAllByType('button');
      assert.equal(buttons.length, 8);
      // Owner, 2026-12-22: "REMOVE THE WORDS UNDER THE ICONS IN THE GLOBAL
      // HEADER." Only the unread counts are written; each name is spoken.
      assert.deepEqual(buttons.map(textContent), ['', '', '', '', '', '', '3', '99+']);
      assert.ok(buttons.every(button => button.props['aria-label']), 'an icon with no words still has a spoken name');
      for (const button of buttons) {
        assert.equal(button.props.type, 'button');
        assert.ok(button.props.className.includes(`${prefix}__button`));
        await act(async () => { button.props.onClick(); });
      }
      assert.deepEqual(actions, ['menu', 'back', 'hub', 'profile', 'wallet', 'vip', 'messages', 'notifications']);
      assert.equal(buttons[0].props['aria-expanded'], true);
      assert.equal(buttons[0].props['aria-controls'], 'test-command-menu');
      assert.equal(buttons[0].props['data-menu-symbol'], 'hamburger');
      const portrait = view.root.findByType('img');
      assert.equal(portrait.props.src, '/test-member-one.png');
      assert.equal(view.root.findAllByType('img').length, 1, 'only the member portrait is a live image element');
      for (const badge of view.root.findAllByProps({ className: `${prefix}__badge sp-header-badge` })) {
        assert.equal(badge.props['aria-live'], 'polite');
        assert.equal(badge.props['aria-atomic'], 'true');
      }

      await act(async () => {
        view.update(React.createElement(ApprovedHeaderSurface, {
          ...props, isVip: false, avatarSrc: '/test-member-two.png', unreadCount: 0, notificationCount: 0,
        }));
      });
      assert.deepEqual(labels(), ['My Profile', 'Diamond Wallet', ...messaging]);
      assert.equal(group().children.length, 4, 'no empty VIP placeholder remains');
      assert.equal(view.root.findByProps({ className: 'sp-header-frame' }).props['data-membership'], 'standard');
      assert.equal(view.root.findAllByType('button').length, 7);
      assert.equal(view.root.findAllByProps({ 'data-vip-active': 'true' }).length, 0);
      assert.equal(view.root.findAllByProps({ className: `${prefix}__badge sp-header-badge` }).length, 0);
      assert.equal(view.root.findByType('img'), portrait, 'membership changes do not remount the live portrait');
      assert.equal(portrait.props.src, '/test-member-two.png');
      assert.deepEqual(view.root.findAllByType('button').map(textContent), ['', '', '', '', '', '', '']);

      await act(async () => { view.update(React.createElement(ApprovedHeaderSurface, { ...props, avatarSrc: null })); });
      assert.equal(view.root.findByType('img').props.src, '/default-avatar.png');
      let imageSrc = '/missing-member-photo.png';
      let fallbackWrites = 0;
      const imageTarget = {
        get src() { return imageSrc; },
        set src(value) { imageSrc = value; fallbackWrites += 1; },
      };
      const onImageError = view.root.findByType('img').props.onError;
      onImageError({ currentTarget: imageTarget });
      assert.equal(imageSrc, '/default-avatar.png');
      assert.equal(fallbackWrites, 1);
      onImageError({ currentTarget: imageTarget });
      assert.equal(fallbackWrites, 1, 'a missing default photo must not retry itself indefinitely');
      imageSrc = 'https://smarter.poker/default-avatar.png';
      onImageError({ currentTarget: imageTarget });
      assert.equal(fallbackWrites, 1, 'browser-normalized fallback URLs are guarded too');
    } finally {
      if (view) await act(async () => { view.unmount(); });
      globalThis.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
    }
  });
}

test('all 345 Hub page modules own the shared header or inherit the app-root fallback', () => {
  const files = walk(join(root, 'pages/hub'));
  const filesByRoute = new Map(files.map((file) => [pageRoute(file), file]));
  const fallbackBlock = appRoot.match(
    /const HUB_ROUTES_WITHOUT_SHARED_HEADER = new Set\(\[([\s\S]*?)\]\);/
  );
  assert.ok(fallbackBlock);
  const fallbackRoutes = new Set(
    [...fallbackBlock[1].matchAll(/^  '([^']+)',$/gm)].map((match) => match[1])
  );

  const uncovered = files
    .filter((file) => {
      const route = pageRoute(file);
      if (moduleOwnsHeader(file)) return false;
      if (route === '/hub/training' || route.startsWith('/hub/training/')) return false;
      return !fallbackRoutes.has(route);
    })
    .map(pageRoute);

  const duplicateHeaders = [...fallbackRoutes]
    .filter((route) => moduleOwnsHeader(filesByRoute.get(route)))
    .sort();

  // Individual membership and gift product modules inherit the shared store header.
  // Preserve the complete route inventory and the same uncovered/duplicate assertions.
  assert.ok(filesByRoute.has('/hub/daily-rewards/collection'), 'the daily reward collection stays in the shared header inventory');
  assert.ok(filesByRoute.has('/hub/daily-rewards'), 'the signed-in member passport stays in the shared header inventory');
  assert.ok(filesByRoute.has('/hub/trivia/embeds'), 'the Wave K embed builder stays in the shared header inventory');
  assert.ok(filesByRoute.has('/hub/my-poker-nights'), 'My Poker Nights owns the player header');
  assert.ok(filesByRoute.has('/hub/new-player-rewards'), 'New Player Rewards stays in the shared header inventory');
  assert.ok(filesByRoute.has('/hub/commander/tax-center'), 'Club Commander Tax Center owns the Commander player header');
  assert.ok(filesByRoute.has('/hub/commander/tournament-hub'), 'Club Commander Tournament Overview Hub owns the Commander player header');
  assert.ok(filesByRoute.has('/hub/commander/vip-rsvp'), 'Club Commander VIP Feature-Table RSVP Portal owns the Commander player header');
  assert.ok(filesByRoute.has('/hub/home-games/imported/[id]'), 'imported games keep the shared header');
  assert.equal(files.length, 345); // The printable card for a poker desk, /hub/poker-near-me/desk-card (2027-01-02). // One dated tournament, /hub/poker-near-me/tournament/[id] (2026-12-31). // Imported Home Game detail (2026-12-30). // 342 with /hub/my-clubs now a redirect in next.config.js (2026-12-28). 343 with /hub/invite and /hub/near-you (2026-12-28). 341 with Weekly Games /hub/weekly-games (2026-12-27). 340 with Club Commander Tournament Overview /hub/commander/tournament-hub and VIP Feature-Table RSVP /hub/commander/vip-rsvp (2026-12-27). 338 with the first game page /hub/take-a-seat (2026-12-26). 337 with the Club Commander Player Tax Center /hub/commander/tax-center (2026-12-26). 336 with the no-referral welcome page /hub/welcome (2026-12-25). 335 with the magazine story pages /hub/magazine/[issue]/[story] (2026-12-23). 334 with the live-table HUD /hub/poker-brain retired (2026-12-23). Includes both reward routes, the player survey /hub/player-survey and the flagged survey review /hub/admin/player-survey (2026-12-23), the four paginated news/video archives, /hub/poker-academy/lingo, the three Poker Academy Course 2 pages plus the first-session card (2026-12-09), the public lesson directory and lesson pages under /hub/poker-academy/lessons (2026-12-11), /hub/poker-academy/placement-test (2026-12-11), the public shared Course 1 certificate /hub/training/academy/certificate/[token] (2026-12-11), /hub/poker-academy/play-within-your-limits (2026-12-11), the Poker Academy study group page /hub/training/academy/study-group (2026-12-11), the Poker Trivia group mini-quiz page /hub/trivia/group-quiz (2026-12-12), the Organic Discovery Wave 19 programmatic GTO drill briefing page /hub/training/drills/[gameId] (2026-12-12), the Wave K embed builder /hub/trivia/embeds (2026-12-12), and the Poker Near Me <-> Club Commander existing-listing claim bridge /hub/poker-near-me/claim-venue (2026-12-15), the staff Home Game Operations page /hub/admin/home-game-operations (2026-12-17), plus the Home Game Host Guide /hub/home-games/host-guide (2026-12-18), plus the magazine Live Edition /hub/magazine/live (2026-12-21), plus the player story permission page /hub/magazine/permission (2026-12-22).
  assert.deepEqual(uncovered, []);
  assert.deepEqual(duplicateHeaders, []);
  assert.match(appRoot, /!trainingPageOwnsHeader && <UniversalHeader/);
  assert.match(appRoot, /hubPageNeedsHeader && <UniversalHeader/);
});

test('the Hub header wears the search bar frame without changing Commander', () => {
  // Owner, 2026-12-22: "MATCH THE FRAME AROUND THE GLOBAL HEADER TO MATCH THE
  // SEARCH FRAME" and match Explore All Features to both.
  const cobalt = approvedHeaderCss.match(/\.sp-header-frame\[data-header-theme='cobalt'\]\s*\{([\s\S]*?)\n\}/)[1];
  const lobby = readFileSync(join(root, 'src/world/HubTools.module.css'), 'utf8').match(/\.search,\s*\.explore\s*\{([^}]*)\}/)[1];
  assert.match(cobalt, /border-width: 6px;\s*border-image: url\('\/images\/smarterdesign\/chrome-readout\.webp'\) 21 \/ 8px stretch;/);
  assert.match(lobby, /border: 6px solid transparent;\s*border-image: url\('\/images\/smarterdesign\/chrome-readout\.webp'\) 21 fill \/ 8px stretch;/);
  assert.match(cobalt, /--sp-header-rim: linear-gradient\(transparent, transparent\);/, 'no second rim is painted under the frame');
  assert.match(approvedHeaderCss, /\.sp-header-frame\[data-header-theme='chrome'\]\s*\{\s*--sp-header-surface-height: clamp\(58px, 10\.2vw, 168px\);/);
  assert.match(approvedHeaderCss, /--sp-header-rim: linear-gradient\(180deg, #292929, #131313 18%, #090909 82%, #3b3b3a\)/);
  assert.equal(approvedHeaderCss.split('var(--sp-header-rim)').length - 1, 2);
});

test('mobile cobalt header hides the center wordmark and keeps Back and Hub even with the icons', () => {
  const mobileCobalt = approvedHeaderCss.slice(approvedHeaderCss.lastIndexOf('@media (max-width: 599px)'));
  assert.match(mobileCobalt, /\[data-header-theme='cobalt'\] \.sp-header-brand\s*\{\s*display:\s*none;\s*\}/);
  assert.doesNotMatch(mobileCobalt, /\.sp-header-button\s*\{[^}]*padding-bottom/, 'no room is held for words that are gone');
  assert.doesNotMatch(approvedHeaderCss + surface, /sp-header-caption|sp-header-short-name/);
  assert.doesNotMatch(mobileCobalt, /\[data-header-theme='cobalt'\] \.approved-global-header__menu,\s*\[data-header-theme='cobalt'\] \.sp-header-actions \.sp-header-button/);
});
