import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  articlePreviewNeedsHydration,
  internalArticlePath,
  isArticlePreviewImage,
  mergeArticleMetadata,
  suppliedArticleMetadata,
} from '../src/lib/articlePreviewMetadata.mjs';
import { mergeCanonicalBrowserPost } from '../src/lib/canonicalBrowserPost.mjs';
import { reelCreatorName } from '../src/lib/reelCreatorName.mjs';
import { decodedPreviewIsUsable } from '../src/lib/previewImageValidation.mjs';

test('browser-loaded previews reject tiny placeholders and failed decodes without rejecting real event art', async () => {
  const photo = { src: '/api/proxy?url=source-specific-photo', naturalWidth: 1200, naturalHeight: 630, decode: async () => {} };
  assert.equal(await decodedPreviewIsUsable(photo), true);
  assert.equal(await decodedPreviewIsUsable({ ...photo, naturalWidth: 1, naturalHeight: 1 }), false);
  assert.equal(await decodedPreviewIsUsable({ ...photo, naturalWidth: 120, naturalHeight: 90 }), false);
  assert.equal(await decodedPreviewIsUsable({ ...photo, naturalWidth: 0, naturalHeight: 0 }), false, 'HTML or unsupported MIME never decodes to an image');
  assert.equal(await decodedPreviewIsUsable({ ...photo, naturalWidth: Infinity }), false);
  assert.equal(await decodedPreviewIsUsable({ ...photo, naturalWidth: 4000, naturalHeight: 120 }), false, 'banner strip is not a story thumbnail');
  assert.equal(await decodedPreviewIsUsable({ ...photo, decode: async () => { throw new Error('Corrupt image'); } }), false);
  const changed = { ...photo, decode: async () => { changed.src = '/new-article-image.jpg'; } };
  assert.equal(await decodedPreviewIsUsable(changed), null, 'stale decode cannot reject replacement artwork');
  assert.equal(await decodedPreviewIsUsable({ ...photo, isConnected: false }), null);
  assert.equal(await decodedPreviewIsUsable({ ...photo, decode: undefined }), true, 'older browser dimension check remains available');
});

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const article = read('src/components/social/ArticleCard.jsx');
const social = read('pages/hub/social-media/index.js');
const reels = read('src/components/social/ReelsFeedCarousel.jsx');

test('social-page previews share hydration and explicit reader click ownership', () => {
  const shared = read('src/components/social/SharedLinkPreviewCard.jsx');
  const page = read('pages/hub/social-pages/[pageId].js');
  assert.match(shared, /import ArticleCard from '\.\/ArticleCard'/);
  assert.match(shared, /<ArticleCard \{\.\.\.preview\} onClick=\{onClick \|\| openExternal\}/);
  assert.doesNotMatch(shared, /<img|linkPreviewCache|stopPropagation|linear-gradient/);
  const card = page.slice(page.indexOf('{/* Link Preview'), page.indexOf('{/* Check-in venue badge'));
  assert.match(card, /title=\{post\.link_preview\.title\}/);
  assert.match(card, /description=\{post\.link_preview\.description\}/);
  assert.match(card, /image=\{post\.link_preview\.image\}/);
  assert.match(card, /onClick=\{onOpenArticle \? \(url, title\) => onOpenArticle\(\{ open: true, url, title \}\) : undefined\}/);
  assert.doesNotMatch(card, /<div|onKeyDown/);
  assert.match(article, /role="button"\s+tabIndex=\{0\}/);
  assert.match(article, /event\.key === 'Enter' \|\| event\.key === ' '\) handleClick\(event\)/);
});

test('titled image-less horse news still hydrates its actual preview image', () => {
  const supplied = suppliedArticleMetadata({
    title: 'Stop Playing GTO Against Blinds That Fold Too Much',
    image: null,
    siteName: 'Upswing Poker News',
  });
  assert.equal(articlePreviewNeedsHydration('https://upswingpoker.com/example/', supplied), true);
  assert.deepEqual(mergeArticleMetadata(supplied, {
    title: 'Wrong replacement title',
    image: 'https://upswingpoker.com/wp-content/uploads/article.jpg',
  }), {
    ...supplied,
    image: 'https://upswingpoker.com/wp-content/uploads/article.jpg',
  });
  assert.equal(articlePreviewNeedsHydration('https://upswingpoker.com/example/', {
    image: 'https://upswingpoker.com/article.jpg',
  }), false);
  const emoji = 'https://s.w.org/images/core/emoji/17.0.2/72x72/1f609.png';
  assert.equal(isArticlePreviewImage(emoji), false);
  assert.equal(isArticlePreviewImage('https://example.com/wp-includes/images/smilies/icon_wink.gif'), false);
  assert.equal(isArticlePreviewImage('https://example.com/assets/default-placeholder.jpg'), false);
  assert.equal(isArticlePreviewImage('https://a.espncdn.com/combiner/i?img=%2Fi%2Fespn%2Fespn_logos%2Fespn_red.png'), false);
  assert.equal(suppliedArticleMetadata({ image: 'https://a.espncdn.com/combiner/i?img=/i/espn/espn_logos/espn_red.png' }).image, null);
  assert.equal(isArticlePreviewImage('https://user:secret@example.com/article.jpg'), false);
  assert.equal(isArticlePreviewImage('https://upswingpoker.com/wp-content/uploads/story.jpg'), true);
  assert.equal(suppliedArticleMetadata({ title: 'Live Poker Tips', image: emoji }).image, null);
  assert.equal(articlePreviewNeedsHydration('https://upswingpoker.com/live-poker-tips/',
    suppliedArticleMetadata({ title: 'Live Poker Tips', image: emoji })), true);
  assert.equal(mergeArticleMetadata({ title: 'Live Poker Tips', image: emoji }, {
    image: 'https://upswingpoker.com/wp-content/uploads/garrett-story.jpg',
  }).image, 'https://upswingpoker.com/wp-content/uploads/garrett-story.jpg');
  assert.match(article, /newsImageUrl\(metadata\.image\)/);
  assert.match(article, /setMetadata\(supplied\)/);
  assert.match(article, /fetchLinkPreview\(url, \{ requireImage: !supplied\.image \}\)/);
  assert.match(article, /preview=story-image-v4/);
  assert.doesNotMatch(article, /#1a1a2e|#16213e|#0f3460/);
});

test('author copy and article metadata precede media in DOM order', () => {
  const postCard = social.slice(
    social.indexOf('data-post-card="true"'),
    social.indexOf('{/* Action buttons row', social.indexOf('data-post-card="true"'))
  );
  assert.ok(postCard.indexOf('{postBody}') > -1);
  assert.ok(postCard.indexOf('{postBody}') < postCard.indexOf('{/* Media Grid'));
  assert.equal((postCard.match(/\{postBody\}/g) || []).length, 1, 'caption renders once');

  const title = article.indexOf('{displayTitle}');
  const image = article.indexOf('src={displayImage}');
  assert.ok(title > -1 && image > -1 && title < image, 'article title precedes preview image');
  assert.ok(article.indexOf('{metadata.description &&') < image, 'article description precedes preview image');
});

test('shared Reel wrappers use the same plain text-first social card', () => {
  const start = social.indexOf('const sharedReelPath = sharedReelPathForPost(post);');
  const end = social.indexOf('{/* Action buttons row', start);
  const shared = social.slice(start, end);
  const title = shared.indexOf("{post.link_title || 'Watch This Reel On Smarter.Poker'}");
  const image = shared.indexOf('src={post.link_image}');
  assert.ok(title > -1 && image > title, 'shared Reel title precedes its preview image');
  assert.ok(shared.indexOf('{post.link_description}') < image, 'shared Reel description precedes media');
  assert.match(shared, /background: '#fff'/);
  assert.doesNotMatch(shared, /(?:linear|radial|conic)-gradient|boxShadow|<svg\b/);
  assert.match(shared, /router\.push\(sharedReelPath\)/, 'canonical Reel click path stays wired');
});

test('social Reel previews overlay the real creator on media while retaining caption semantics', () => {
  const reelCard = readFileSync(new URL('../src/components/reels/ReelCard.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(reels, /<ReelCard[\s\S]{0,100}textFirst/);
  assert.match(reels, /\.vlc-reel-card \.vlc-reel-card__author \{[\s\S]*?position: absolute/);
  assert.match(reelCard, /const content = textFirst \? <>\{words\}\{media\}<\/> : <>\{media\}\{words\}<\/>;/);
  assert.ok(reelCard.indexOf('const words') < reelCard.indexOf('const content = textFirst'));
  assert.ok(reelCard.indexOf('const media') < reelCard.indexOf('const content = textFirst'));
  const authored = {
    channel_name: 'Original YouTube Source',
    profiles: { display_name: 'Kane Mercer', username: 'kanemercer' },
  };
  assert.equal(reelCreatorName(authored, { preferProfile: true }), 'Kane Mercer');
  assert.equal(reelCreatorName(authored), 'Original YouTube Source');
  assert.equal(reelCreatorName({ channel_name: 'Source Only' }, { preferProfile: true }), 'Source Only');
});

test('social Reel viewer puts author words before player in DOM and layout order', () => {
  const viewer = reels.slice(reels.indexOf('function ReelViewer'), reels.indexOf('// Main Reels Feed Carousel component'));
  const copy = viewer.indexOf('className="vlc-carousel-viewer-copy"');
  const player = viewer.indexOf('className="vlc-carousel-viewer-stage"');
  assert.ok(copy > -1 && player > -1 && copy < player, 'viewer copy precedes player in DOM');
  assert.equal((viewer.match(/currentReel\.caption &&/g) || []).length, 1, 'viewer caption renders once');
  assert.match(reels, /grid-template-areas:\s*'copy'\s*'stage'\s*'details'/);
  assert.match(reels, /grid-template-areas:\s*'copy copy'\s*'stage details'/);
  assert.match(reels, /currentReel\.profiles\.display_name\s*\|\|\s*currentReel\.profiles\.username/);
  assert.doesNotMatch(viewer, /profiles\.full_name/, 'viewer only consumes the safe public persona fields');
});

test('canonical realtime reads honor explicit null clears and preserve absent fields', () => {
  const existing = {
    link_image: 'https://old.example/image.jpg',
    thumbnailUrl: 'https://old.example/thumb.jpg',
    transcodeStatus: 'ready',
    author: { name: 'Old Name', username: 'old', avatar: 'https://old.example/avatar.jpg' },
  };
  const merged = mergeCanonicalBrowserPost(existing, {
    link_image: null,
    transcode_status: null,
    author: { display_name: 'Real Name', username: 'real', avatar_url: null },
  });
  assert.equal(merged.link_image, null);
  assert.equal(merged.transcodeStatus, null);
  assert.equal(merged.author.avatar, null);
  assert.equal(merged.author.name, 'Real Name');
  assert.equal(merged.thumbnailUrl, existing.thumbnailUrl, 'an absent key preserves existing state');
});

test('Social Media contains no Video Library decorative console', () => {
  assert.doesNotMatch(social, /VideoLibraryConsole|AuxiliaryReelsSurfaces/);
  const inline = reels.slice(reels.indexOf('// Main Reels Feed Carousel component'));
  assert.doesNotMatch(inline, /<VideoLibraryConsole\b|eyebrow=|pillInk=|foot="plates"/);
  assert.match(inline, /\.vlc-feed-console-shell \{[\s\S]*?background: #fff;/);
  assert.match(inline, /<button type="button" onClick=\{\(\) => loadReels\(\)\}>Refresh<\/button>/);
});

test('feed never resets itself on a timer, focus, or new-content signal', () => {
  assert.match(social, /data-post-id=\{post\.id\}/);
  assert.doesNotMatch(social, /setInterval\(revalidateVisibleFeed,\s*60_000\)/);
  assert.doesNotMatch(social, /addEventListener\('focus',\s*revalidateVisibleFeed\)/);
  assert.doesNotMatch(reels, /addEventListener\('focus',\s*revalidateVisibleFeed\)/);

  const masterBus = social.slice(
    social.indexOf("window.masterBus.subscribe('SOCIAL_POST'"),
    social.indexOf("window.masterBus.subscribe('SOCIAL_LIKE'")
  );
  assert.match(masterBus, /setNewPostsCount/);
  assert.doesNotMatch(masterBus, /loadFeed/);

  const crossTab = social.slice(
    social.indexOf("listenBroadcast('smarter_poker_social_sync'"),
    social.indexOf("listenBroadcast('smarter_poker_block_sync'")
  );
  assert.match(crossTab, /setNewPostsCount/);
  assert.doesNotMatch(crossTab, /loadFeed/);

  const manualNotice = social.slice(social.indexOf('{newPostsCount > 0 &&'));
  assert.match(manualNotice, /onClick=\{async \(\) => \{[\s\S]*?window\.scrollTo[\s\S]*?await loadFeed\(0, false\)/);
});

test('manual pull refresh updates its ref synchronously and does not depend on a React render tick', () => {
  assert.match(social, /pullRefreshStateRef\.current = 'pulling';\s*setPullRefreshState\('pulling'\);/);
  assert.match(social, /pullRefreshStateRef\.current = 'refreshing';\s*setPullRefreshState\('refreshing'\);/);
  assert.match(social, /pullRefreshStateRef\.current = 'idle';\s*setPullRefreshState\('idle'\);/);
});

test('post deep links pin the target through the caller-scoped post API without waiting on profile hydration', () => {
  const formatter = social.slice(
    social.indexOf('const formatDeepLinkPost = (p) => {'),
    social.indexOf('  // "N new posts" pill', social.indexOf('const formatDeepLinkPost = (p) => {'))
  );
  assert.match(formatter, /contentType: p\.link_url && \(!p\.content_type \|\| p\.content_type === 'text'\) \? 'link' : p\.content_type/);
  const deepLink = social.slice(
    social.indexOf('// Handle ?post=<postId> deep link'),
    social.indexOf('// Handle ?stream=<streamId> query param')
  );
  assert.match(deepLink, /if \(router\.isReady && router\.query\.post\)/);
  assert.match(deepLink, /const formatted = formatDeepLinkPost\(p\)/);
  assert.doesNotMatch(deepLink, /router\.query\.post && user\?\.id/);
  assert.doesNotMatch(
    deepLink,
    /if \(processedPostIdRef\.current !== postId\) \{\s*processedPostIdRef\.current = postId;/
  );
  assert.match(deepLink, /if \(p\) \{\s*processedPostIdRef\.current = postId;/);
  assert.match(social, /const formatDeepLinkPost = \(p\) =>/);
  assert.match(social, /const requestedPostId = Array\.isArray\(router\.query\.post\)/);
  assert.match(social, /\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[1-5\]\[0-9a-f\]\{3\}/);
  assert.match(social, /const linkedPost = await fetchBrowserPost\(String\(requestedPostId\)\)/);
  assert.match(social, /deepLinkPostRef\.current = formatted;/);
  assert.doesNotMatch(deepLink, /router\.replace\('\/hub\/social-media'/);
  assert.match(deepLink, /Keep \?post= in the URL until the initial feed load has completed/);
});

test('video realtime changes update or remove only the mounted card', () => {
  const branch = social.slice(
    social.indexOf("if (updatedPost.content_type === 'video')"),
    social.indexOf('setPosts((prev) =>\n            prev.map', social.indexOf("if (updatedPost.content_type === 'video')"))
  );
  assert.match(branch, /fetchBrowserPost\(updatedPost\.id\)/);
  assert.match(branch, /videoPostExplicitlyRevoked\(updatedPost\)/);
  assert.match(branch, /mergeCanonicalBrowserPost\(post, fresh\)/);
  assert.match(branch, /if \(!realtimeActive\) return/);
  assert.match(branch, /prev\.filter\(\(post\) => post\.id !== updatedPost\.id\)/);
  assert.doesNotMatch(branch, /loadFeed/);
  assert.match(social, /return \(\) => \{\s*realtimeActive = false;\s*supabase\.removeChannel\(feedChannel\)/);
});

test('privacy invalidation is ID-only, caller-authorized, reconnect-bounded, and never a feed reset', () => {
  const authority = social.slice(
    social.indexOf('// Visibility/deletion authority changes are broadcast'),
    social.indexOf('// Positive YouTube verification expires')
  );
  assert.match(authority, /keys\.join\(','\) === 'id,kind'/);
  assert.match(authority, /notice\.kind === 'post'/);
  assert.match(authority, /fetchBrowserPost\(postId\)/);
  assert.match(authority, /MAX_RECONNECT_POSTS = 100/);
  assert.match(authority, /current\.slice\(0, MAX_RECONNECT_POSTS\)/);
  assert.doesNotMatch(authority, /loadFeed|setInterval/);

  const expiry = social.slice(
    social.indexOf('// Positive YouTube verification expires'),
    social.indexOf('// ═══════════════════════════════════════════════════════════════════════════\n  // REALTIME: Notification')
  );
  assert.match(expiry, /setTimeout\(async \(\) =>/);
  assert.match(expiry, /if \(!active\) return/);
  assert.match(expiry, /active = false/);
  assert.doesNotMatch(expiry, /setInterval|loadFeed/);
});

test('mounted shared previews hydrate, order copy before media, and activate the reader once', async () => {
  // Real React effects and reconciliation; only the external network and modal
  // context are supplied at their boundaries. All preview components/helpers
  // below are loaded from maintained source, with no stand-in hooks.
  const { createRequire } = await import('node:module');
  const { dirname, resolve } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { existsSync } = await import('node:fs');
  const require = createRequire(import.meta.url);
  const React = require('react');
  const ts = require('typescript');
  const Reconciler = require('react-reconciler');
  const rootDir = fileURLToPath(new URL('../', import.meta.url));
  const pending = [];
  const calls = [];
  const cache = new Map();
  const network = (url) => new Promise((resolveResponse) => pending.push({ url, resolveResponse }));
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const source = ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file.replace(/\.mjs$/, '.js'),
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS,
        esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    function localRequire(specifier) {
      if (specifier === 'next/router') return { useRouter: () => ({ push: (path) => { calls.push(['internal', path]); return Promise.resolve(true); } }) };
      if (specifier.endsWith('/ExternalLinkModal')) {
        return { useExternalLink: () => ({ openExternal: () => assert.fail('caller reader was bypassed') }) };
      }
      if (!specifier.startsWith('.')) return require(specifier);
      const base = resolve(dirname(file), specifier);
      const target = ['', '.jsx', '.js', '.mjs'].map((extension) => base + extension).find(existsSync);
      assert.ok(target, `resolves ${specifier}`);
      return load(target);
    }
    new Function('require', 'module', 'exports', 'fetch', source)(localRequire, module, module.exports, network);
    return module.exports;
  }
  const Preview = load(resolve(rootDir, 'src/components/social/SharedLinkPreviewCard.jsx')).default;
  const renderer = Reconciler({
    supportsMutation: true, isPrimaryRenderer: false,
    getRootHostContext: () => ({}), getChildHostContext: (context) => context,
    prepareForCommit: () => null, resetAfterCommit: () => {},
    createInstance: (type, props) => ({ type, props, children: [] }),
    createTextInstance: (value) => ({ type: '#text', value, children: [] }),
    appendInitialChild: (parent, child) => parent.children.push(child),
    appendChild: (parent, child) => parent.children.push(child),
    appendChildToContainer: (parent, child) => parent.children.push(child),
    insertBefore: (parent, child, before) => parent.children.splice(parent.children.indexOf(before), 0, child),
    insertInContainerBefore: (parent, child, before) => parent.children.splice(parent.children.indexOf(before), 0, child),
    removeChild: (parent, child) => parent.children.splice(parent.children.indexOf(child), 1),
    removeChildFromContainer: (parent, child) => parent.children.splice(parent.children.indexOf(child), 1),
    clearContainer: (container) => { container.children = []; },
    finalizeInitialChildren: () => false, shouldSetTextContent: () => false,
    prepareUpdate: () => true, commitUpdate: (node, payload, type, previous, next) => { node.props = next; },
    commitTextUpdate: (node, previous, next) => { node.value = next; },
    getPublicInstance: (node) => node, scheduleTimeout: setTimeout, cancelTimeout: clearTimeout,
    noTimeout: -1, getCurrentEventPriority: () => 16, detachDeletedInstance: () => {},
  });
  const container = { children: [] };
  const root = renderer.createContainer(container, 0, null, false, null, '', (error) => { throw error; }, null);
  const render = (props) => {
    renderer.flushSync(() => renderer.updateContainer(React.createElement(Preview, {
      ...props, onClick: (...args) => calls.push(args),
    }), root, null, null));
    renderer.flushPassiveEffects();
  };
  const nodes = (node = container) => [node, ...node.children.flatMap((child) => nodes(child))];
  const settle = async (request, response) => {
    request.resolveResponse({ ok: true, json: async () => response });
    await new Promise((done) => setImmediate(done));
    renderer.flushPassiveEffects();
  };
  try {
    const url = 'https://upswingpoker.com/mounted-preview-regression/';
    render({ url, description: 'The author description stays above its image.' });
    assert.equal(pending.length, 1, 'missing thumbnail triggers metadata hydration');
    assert.match(pending[0].url, /preview=story-image-v4/);
    assert.equal(nodes().filter((node) => node.type === 'img').length, 0);
    await settle(pending[0], { title: 'Ace &amp; King', image: 'https://upswingpoker.com/uploads/actual-story.jpg' });
    let tree = nodes();
    const img = tree.find((node) => node.type === 'img');
    assert.ok(img, 'hydrated publisher image reaches the mounted component');
    assert.equal(img.props.src, '/api/news/image?u=https%3A%2F%2Fupswingpoker.com%2Fuploads%2Factual-story.jpg&w=640');
    for (const copy of ['Ace & King', 'The author description stays above its image.']) {
      const index = tree.findIndex((node) => node.value === copy);
      assert.ok(index >= 0 && index < tree.indexOf(img), `${copy} precedes image`);
    }
    const button = tree.find((node) => node.props?.role === 'button');
    const event = (key) => ({ key, preventDefault() {}, stopPropagation() {} });
    button.props.onClick(event());
    button.props.onKeyDown(event('Enter'));
    button.props.onKeyDown(event(' '));
    button.props.onKeyDown(event('Escape'));
    assert.deepEqual(calls, Array(3).fill([url, 'Ace & King']), 'one callback per mouse/keyboard activation');
    await img.props.onLoad({ currentTarget: { src: img.props.src, naturalWidth: 1, naturalHeight: 1 } });
    assert.equal(nodes().filter((node) => node.type === 'img').length, 0, 'failed image disappears without fake media');
    assert.ok(nodes().some((node) => node.value === 'Ace & King'), 'copy remains available after image failure');

    renderer.flushPassiveEffects();
    assert.equal(pending.length, 2, 'failed image triggers one uncached recovery');
    await settle(pending[1], { image: 'https://upswingpoker.com/uploads/recovered-story.jpg' });
    const recoveredImage = nodes().find((node) => node.type === 'img');
    assert.ok(recoveredImage.props.src.includes('recovered-story.jpg'));
    renderer.flushSync(() => recoveredImage.props.onError());
    renderer.flushPassiveEffects();
    assert.equal(nodes().filter((node) => node.type === 'img').length, 0);
    assert.equal(pending.length, 2, 'second failure cannot start a recovery loop');

    render({ url: 'https://upswingpoker.com/replacement-preview/', title: 'Replacement Title',
      image: 'https://upswingpoker.com/uploads/replacement-story.jpg' });
    assert.equal(pending.length, 2, 'complete supplied preview does not fetch');
    tree = nodes();
    assert.ok(tree.find((node) => node.type === 'img').props.src.includes('replacement-story.jpg'), 'URL change clears prior image error');
    assert.ok(!tree.some((node) => node.value === 'Ace & King'), 'URL change cannot retain prior title');
    render({ url: '/hub/poker-near-me', title: 'Find Local Poker' });
    assert.equal(pending.length, 2, 'internal destinations never request publisher metadata');
    tree = nodes();
    tree.find((node) => node.props?.role === 'button').props.onClick(event());
    assert.deepEqual(calls.at(-1), ['internal', '/hub/poker-near-me']);
    assert.ok(tree.some((node) => node.value === 'Open On Smarter.Poker →'));

    render({ url: '/hub/poker-near-me', fallbackContent: 'Looks like Red Rock is running a local event.' });
    tree = nodes();
    assert.ok(tree.some((node) => node.value === 'Browse Poker Events'), 'generic listing has an honest compact destination label');
    assert.ok(!tree.some((node) => node.value?.includes('Looks like')), 'a listing does not fabricate an article heading from the caption');
    const listingButton = tree.find((node) => node.type === 'button');
    assert.equal(listingButton.props.type, 'button', 'native button retains Enter/Space activation');
    assert.equal(listingButton.props.style.border, 0, 'no large empty duplicate card frame');
    listingButton.props.onClick(event());
    assert.deepEqual(calls.at(-1), ['internal', '/hub/poker-near-me']);
    assert.equal(pending.length, 2, 'generic listing cannot request unrelated external art');

    render({ url: 'https://www.espn.com/fantasy/basketball/story/_/id/50189270/backup-plans',
      title: 'Fantasy backup plans',
      image: 'https://a.espncdn.com/combiner/i?img=%2Fi%2Fespn%2Fespn_logos%2Fespn_red.png' });
    assert.equal(nodes().filter((node) => node.type === 'img').length, 0, 'persisted generic artwork is never painted');
    assert.equal(pending.length, 3, 'rejected persisted logo requests true story artwork');
    await settle(pending[2], { image: 'https://a.espncdn.com/photo/2026/1015/r1731149_1296x729_16-9.jpg' });
    assert.ok(nodes().find((node) => node.type === 'img').props.src.includes('r1731149_1296x729'), 'same-story real image reaches renderer');

    const Thumbnail = load(resolve(rootDir, 'src/components/reels/ReelThumbnail.jsx')).default;
    const thumbnailProps = { thumbnail: 'https://publisher.example/expired.jpg',
      fallback: 'https://img.youtube.com/vi/DbqylStwTaY/hqdefault.jpg', caption: 'Real Reel' };
    renderer.flushSync(() => renderer.updateContainer(React.createElement(Thumbnail, thumbnailProps), root, null, null));
    let cover = nodes().find((node) => node.type === 'img');
    assert.equal(cover.props.src, '/api/news/image?u=https%3A%2F%2Fpublisher.example%2Fexpired.jpg&w=640');
    await cover.props.onLoad({ currentTarget: { src: cover.props.src, naturalWidth: 120, naturalHeight: 90 } });
    cover = nodes().find((node) => node.type === 'img');
    assert.equal(cover.props.src, thumbnailProps.fallback, 'failed persisted cover reaches actual YouTube artwork');
    await cover.props.onLoad({ currentTarget: { src: cover.props.src, naturalWidth: 480, naturalHeight: 360,
      decode: async () => { throw new Error('Corrupt fallback response'); } } });
    assert.equal(nodes().filter((node) => node.type === 'img').length, 0, 'both failures terminate without a retry loop');
    assert.ok(nodes().some((node) => node.value === 'Preview Unavailable'));

  } finally {
    renderer.flushSync(() => renderer.updateContainer(null, root, null, null));
    renderer.flushPassiveEffects();
  }
});

test('internal destinations bypass publisher hydration while external articles still hydrate', () => {
  for (const url of ['/hub/poker-near-me', 'https://smarter.poker/hub/poker-near-me?city=Reno#events']) {
    assert.ok(internalArticlePath(url)?.startsWith('/hub/poker-near-me'));
    assert.equal(articlePreviewNeedsHydration(url, {}), false);
  }
  for (const url of ['//evil.example/hub', 'https://smarter.poker.evil.example/hub', 'javascript:alert(1)', '/\\evil.example', 'https://user:pass@smarter.poker/hub']) {
    assert.equal(internalArticlePath(url), null);
  }
  assert.equal(articlePreviewNeedsHydration('https://poker.org/story', {}), true);
});

test('preview images accept local and protocol-relative artwork without accepting unsafe sources', () => {
  for (const value of ['/images/story.webp', '//media.poker.org/story.jpg', 'https://media.poker.org/story.jpg']) assert.equal(isArticlePreviewImage(value), true);
  for (const value of ['javascript:alert(1)', '/\\evil.example/story.jpg', 'https://user:pass@example.com/story.jpg', '/images/default-placeholder.jpg']) assert.equal(isArticlePreviewImage(value), false);
});

test('Reel artwork fills the aspect-ratio frame without intrinsic grid sizing', () => {
  assert.match(reels, /\.vlc-reel-card__media \{\s*position: absolute;/);
  assert.match(reels, /\.vlc-feed-console-shell \.vlc-reel-card \.vlc-reel-card__media video \{\s*position: absolute;\s*inset: 0;/);
  assert.match(reels, /\.vlc-feed-console-shell \.vlc-reel-card \.vlc-reel-card__media img,/);
});

import { createPageFeed, mergePagePosts, subscribePagePosts, capturePageReader } from '../src/lib/socialPageFeed.mjs';

test('club posts have a separate published channel and catch up on every join', () => {
  const page = read('pages/hub/social-pages/[pageId].js');
  const api = read('pages/api/social/pages/posts.js');
  assert.match(read('supabase/migrations/20261227192608_club_page_posts_realtime.sql'), /ALTER PUBLICATION supabase_realtime\s+ADD TABLE public.social_page_posts \(id, page_id, updated_at\)/);
  assert.match(page, /subscribePagePosts\(supabase, resolvedId, schedulePosts\)/);
  assert.match(page, /window.addEventListener\('online', schedulePosts\)/);
  assert.match(page, /window.removeEventListener\('online', schedulePosts\)/);
  assert.match(page, /stopPosts\(\)/);
  assert.match(api, /'Cache-Control', page_id \|\| req.headers.authorization\s+\? 'private, no-store'/);
  let notify, status, removed;
  const client = {
    channel(name) { assert.equal(name, 'social-page-posts:club'); return this; },
    on(kind, options, fn) {
      assert.equal(kind, 'postgres_changes');
      assert.deepEqual(options, { event: '*', schema: 'public', table: 'social_page_posts', filter: 'page_id=eq.club' });
      notify = fn;
      return this;
    },
    subscribe(fn) { status = fn; return this; },
    removeChannel(channel) { removed = channel; },
  };
  const calls = [];
  const dispose = subscribePagePosts(client, 'club', (...args) => calls.push(args));
  status('SUBSCRIBED');
  notify({ new: { content: 'Not a trusted display payload' } });
  status('CHANNEL_ERROR');
  status('SUBSCRIBED');
  dispose();
  notify({});
  status('SUBSCRIBED');
  assert.equal(removed, client);
  assert.deepEqual(calls, [[], [], []]);
});

test('same club report updates once, preserves loaded history and discards stale or removed rows', async () => {
  const row = id => ({ id, page_id: 'club', content: 'Live', updated_at: '2026-12-01' });
  const data = Array.from({ length: 140 }, (_, i) => row(String(i)));
  let display = [];
  const feed = createPageFeed({
    pageId: 'club',
    read: async ({ offset, limit }) => data.slice(offset, offset + limit),
    publish: (rows, append) => { display = mergePagePosts(display, rows, append); },
    fail: assert.fail,
  });
  await feed.load();
  for (let i = 0; i < 8; i++) await feed.load(true);
  assert.equal(display.length, 110);
  data[96] = { ...data[96], content: 'Official Results', updated_at: '2026-12-02' };
  data.unshift(row('new'));
  await feed.load();
  const count = display.length;
  await feed.load();
  assert.equal(display.length, count);
  assert.ok(display.some(post => post.id === '109'));
  assert.deepEqual(display.filter(post => post.id === '96'), [data[97]]);
  const older = row('96');
  assert.deepEqual(mergePagePosts(display, [older, older], false), [data[97]]);
  assert.equal(mergePagePosts(display, [older], true).length, display.length);
  data.splice(97, 1);
  await feed.load();
  assert.ok(!display.some(post => post.id === '96'));
  feed.dispose();
});

test('an in-flight refresh coalesces duplicate invalidations and cannot publish into another page', async () => {
  const reads = [], received = [], errors = [];
  const feed = createPageFeed({
    pageId: 'club',
    read: (_, signal) => new Promise(resolve => reads.push({ resolve, signal })),
    publish: rows => received.push(rows),
    fail: err => errors.push(err),
  });
  const first = feed.load();
  feed.load();
  feed.load();
  assert.equal(reads.length, 1);
  reads[0].resolve([{ id: 'p', page_id: 'club' }]);
  await first;
  assert.equal(reads.length, 2);
  reads[1].resolve([{ id: 'p', page_id: 'another' }]);
  await Promise.resolve();
  assert.equal(errors.length, 1);
  const late = feed.load();
  feed.dispose();
  assert.equal(reads[2].signal.aborted, true);
  reads[2].resolve([]);
  await late;
  assert.equal(received.length, 1);
});

test('feed edits preserve the visible card and never force a removed anchor or a reader at the top', () => {
  let top = -90;
  const card = { isConnected: true, getBoundingClientRect: () => ({ top, bottom: top + 450 }) };
  const doc = { querySelectorAll: () => [card] };
  const calls = [];
  const view = { scrollY: 850, innerHeight: 720, scrollBy: options => calls.push(options.top) };
  const restore = capturePageReader(doc, view);
  top += 210;
  restore();
  card.isConnected = false;
  restore();
  assert.deepEqual(calls, [210]);
  view.scrollY = 0;
  assert.equal(capturePageReader(doc, view), null);
});
