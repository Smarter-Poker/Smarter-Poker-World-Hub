/**
 * LAW: THE LIVE HEADER PORTRAIT HAS ONE 1px CHROME RIM (2026-11-29).
 *
 * Dan explicitly approved the matching thin chrome rim with the new native
 * leather header. This supersedes the September 0.5px black-rim requirement.
 * Its regression lesson remains: never combine a live photo with a separate
 * baked ornament, and never size the circle from a stretched hit target.
 * Full current rule and historical context: GLOBAL_HEADER_PROFILE_FRAME_LAW.md.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(join(root, file), 'utf8');
const surface = read('src/components/ui/ApprovedHeaderSurface.jsx');
const skinSource = read('src/components/ui/approvedHeaderSkin.js');
const { approvedHeaderCss } = await import(`data:text/javascript;base64,${Buffer.from(skinSource).toString('base64')}`);
const css = approvedHeaderCss.replace(/\/\*[\s\S]*?\*\//g, '');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Read every declaration for the exact selector, including media overrides. */
function rulesFor(selector) {
  const matches = [...css.matchAll(new RegExp(`(^|[\\s}])${escape(selector)}\\s*\\{([^}]*)\\}`, 'g'))];
  return matches.map((match) => {
    const declarations = new Map();
    for (const declaration of match[2].split(';')) {
      const colon = declaration.indexOf(':');
      if (colon > 0) declarations.set(
        declaration.slice(0, colon).trim(),
        declaration.slice(colon + 1).trim().replace(/\s*!important$/, ''),
      );
    }
    return { body: match[2], declarations };
  });
}

for (const { name, file, portraitProp, prefix } of [
  { name: 'World Hub', file: 'src/components/ui/UniversalHeader.js', portraitProp: 'displayAvatar', prefix: 'approved-global-header' },
  { name: 'Club Commander', file: 'vendor/commander-shared/src/components/commander/shared/CommanderLayout.jsx', portraitProp: 'profileAvatar', prefix: 'cmd-approved-header' },
]) {
  test(`${name}: the real portrait uses the single shared rim instead of a baked ornament`, () => {
    const source = read(file);
    if (prefix === 'approved-global-header') {
      assert.match(source, /^import dynamic from 'next\/dynamic';$/m);
      const declaration = source.match(/^const ApprovedHeaderSurface = dynamic\(\(\) => import\('\.\/ApprovedHeaderSurface'\), \{ ssr: true \}\);$/m);
      assert.ok(declaration, 'the shared portrait presenter has an explicit SSR-enabled declaration');
      assert.ok(declaration.index < source.indexOf('export default function UniversalHeader('),
        'the presenter is declared once at module scope, never recreated by a header render');
      assert.doesNotMatch(source, /^import ApprovedHeaderSurface from/m);
    } else {
      assert.match(source, /import ApprovedHeaderSurface from '[^']*ApprovedHeaderSurface'/);
    }
    assert.equal(source.match(/<ApprovedHeaderSurface\b/g)?.length, 1);
    assert.match(source, new RegExp(`avatarSrc=\\{${portraitProp}(?: \\|\\| '\\/default-avatar\\.png')?\\}`));
    if (prefix === 'cmd-approved-header') assert.match(source, /prefix="cmd-approved-header"/);
    else assert.match(surface, /prefix = 'approved-global-header'/);
    assert.doesNotMatch(source, /global-header-desktop\.png/);
    assert.doesNotMatch(source, new RegExp(`\\.${prefix}__avatar-slot\\s*\\{`), 'consumers cannot introduce a second frame');
    assert.doesNotMatch(source, new RegExp(`\\.${prefix}__profile\\s*\\{`), 'the obsolete mask cannot resize the native portrait');
  });
}

test('the live portrait declares exactly one 1px chrome border and stays circular at every breakpoint', () => {
  const slots = rulesFor('.sp-header-frame .sp-header-avatar-slot');
  assert.ok(slots.length >= 1);
  const base = slots[0].declarations;
  assert.equal(base.get('border'), '1px solid #c6cbd0');
  assert.equal(base.get('box-sizing'), 'border-box');
  assert.equal(base.get('border-radius'), '50%');
  assert.equal(base.get('aspect-ratio'), '1');
  assert.equal(base.get('height'), 'auto');
  assert.equal(base.get('overflow'), 'hidden');
  assert.equal(base.get('position'), 'relative');
  const borderRules = slots.filter(({ body }) => /(^|[\s;])border(?:-(?:top|right|bottom|left|width|color|style))?\s*:/.test(body));
  assert.equal(borderRules.length, 1, 'one authoritative border; phone overrides inherit it');
  for (const { declarations } of slots) {
    for (const forbidden of ['box-shadow', 'outline', 'filter', 'mix-blend-mode', 'background-image', 'min-height', 'transform', 'top', 'left']) {
      assert.ok(!declarations.has(forbidden), `${forbidden} must not distort or add a second rim to the live circle`);
    }
    if (declarations.has('border-radius')) assert.equal(declarations.get('border-radius'), '50%');
    if (declarations.has('aspect-ratio')) assert.equal(declarations.get('aspect-ratio'), '1');
    if (declarations.has('height')) assert.equal(declarations.get('height'), 'auto');
  }
});

test('the photo fills its own borderless circle, independent of the button touch floor', () => {
  const photos = rulesFor('.sp-header-frame .sp-header-avatar');
  assert.ok(photos.length >= 1);
  for (const { declarations } of photos) {
    assert.equal(declarations.get('border'), '0');
    assert.equal(declarations.get('border-radius'), '50%');
    assert.equal(declarations.get('width'), '100%');
    // Filling the circle means the circle's width and a square ratio, not
    // height: 100% (2026-12-01). That percentage of an aspect-ratio circle
    // resolved against the border box in WebKit (99x101 in a 99px circle),
    // and at phone widths the site-wide image reset in src/index.css
    // outranked it with height: auto and the photo's natural ratio (the
    // 360x378 default avatar drew 34x35.6 in a 34px circle).
    assert.equal(declarations.get('height'), 'auto');
    assert.equal(declarations.get('aspect-ratio'), '1');
    assert.equal(declarations.get('object-fit'), 'cover');
    assert.equal(declarations.get('object-position'), 'center');
    for (const forbidden of ['box-shadow', 'outline', 'filter', 'transform']) assert.ok(!declarations.has(forbidden));
  }
  const button = rulesFor('.sp-header-frame .sp-header-button')[0].declarations;
  assert.equal(button.get('display'), 'grid');
  assert.equal(button.get('place-items'), 'center');
  assert.equal(button.get('min-height'), '44px', 'touch target size does not stretch the independent aspect-ratio circle');
  assert.match(surface, /buttonClass\('profile'\)[\s\S]*?<span className=\{`\$\{prefix\}__avatar-slot sp-header-avatar-slot`\}[\s\S]*?<img/);
  assert.match(surface, /className=\{`\$\{prefix\}__avatar sp-header-avatar`\}/);
  assert.equal(surface.match(/<img\b/g)?.length, 1, 'no separately baked or hard-coded member portrait');
  assert.match(surface, /src=\{avatarSrc \|\| '\/default-avatar\.png'\}/);
});

test('the law records explicit supersession, both consumers and the Club Arena counterpart', () => {
  const law = read('GLOBAL_HEADER_PROFILE_FRAME_LAW.md');
  assert.match(law, /2026-11-29/);
  assert.match(law, /1px chrome/);
  assert.match(law, /supersedes/i);
  assert.match(law, /appears invisible/);
  assert.match(law, /UniversalHeader\.js/);
  assert.match(law, /CommanderLayout\.jsx/);
  assert.match(law, /ApprovedHeaderSurface\.jsx/);
  assert.match(law, /the-header-portrait-frame-is-a-hairline\.law\.test\.ts/);
  assert.match(skinSource, /November 29 instruction replaces the old masked black rim/);
});
