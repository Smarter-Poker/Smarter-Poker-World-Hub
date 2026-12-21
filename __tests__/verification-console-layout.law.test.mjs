// Phone verification console: nothing below the submit plate may reach the submit or Hub / Help.
//
// Dan, 2026-11-29, with a phone screenshot of the code step: "THE 'SKIP FOR NOW' OVER LAPS THE
// SUBMIT. THIS NEEDS TO BE RECONFIGURED AND REDESIGNED."
//
// Cause: src/index.css gives every phone button and link a 44px min-height and a 16px font from a
// (0,3,1) selector. The code-step panel was a flex column of those buttons inside a box sized in
// container units, so on a phone its content grew to three times the box, rose over the Verify
// plate (whose tap area Change Number then covered) and pushed Skip For Now onto Hub / Help.
// The fix: the console resets that floor, and the panel is fixed rows in container units that sit
// strictly between the plate and the Hub / Help rule. These tests pin that geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/components/gates/VerificationConsole.module.css', import.meta.url), 'utf8');
const jsx = readFileSync(new URL('../src/components/gates/VerificationConsole.jsx', import.meta.url), 'utf8');

function rule(name) {
  const m = css.match(new RegExp(`(?:^|\\n)\\.${name}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `.${name} rule exists`);
  return Object.fromEntries(m[1].split(';').map(d => d.split(':')).filter(p => p.length >= 2)
    .map(([k, ...v]) => [k.trim(), v.join(':').trim()]));
}
const pct = (r, k) => { const v = r[k]; assert.match(v ?? '', /^[\d.]+%$/, `${k} is a percentage of the artwork`); return parseFloat(v); };
const box = name => { const r = rule(name); return { top: pct(r, 'top'), bottom: pct(r, 'top') + pct(r, 'height'), raw: r }; };

test('the global 44px phone touch floor cannot resize controls laid over the artwork', () => {
  assert.match(css, /\.console button, \.console a \{ min-height: 0 !important; \}/);
});

test('the panel under the plate sits strictly between the submit and Hub / Help', () => {
  const send = box('send'), footer = box('stateFooter'), hub = box('hub'), help = box('help');
  assert.ok(footer.top > send.bottom, `panel top ${footer.top}% is below the submit bottom ${send.bottom}%`);
  assert.ok(footer.bottom < hub.top && footer.bottom < help.top, `panel bottom ${footer.bottom}% is above Hub / Help`);
});

test('the panel is fixed rows in container units, so its content cannot outgrow it', () => {
  const r = box('stateFooter').raw;
  assert.equal(r.display, 'grid');
  assert.match(r['grid-template-rows'], /^([\d.]+cqw\s*){3}$/);
  assert.doesNotMatch(css.slice(css.indexOf('.stateFooter {')), /min-height:\s*\d+px/);
});

test('the phone-step Skip For Now hit area stays clear of the submit and Hub / Help', () => {
  const send = box('send'), skip = box('skip'), hub = box('hub');
  assert.ok(skip.top > send.bottom && skip.bottom < hub.top);
});

test('code step: Skip For Now lives in its own row of the panel; the claim line replaces the subtitle', () => {
  const footer = jsx.slice(jsx.indexOf('{isCode && <div className={styles.stateFooter}>'));
  const panel = footer.slice(0, footer.indexOf('</div>}'));
  assert.match(panel, /className=\{styles\.footerSkip\} onClick=\{skip\}[^>]*>Skip For Now<\/button>/);
  assert.doesNotMatch(panel, /Enter The Code To Claim/);
  // Loading returns before the artwork. Verification replaces the claim
  // in the same position so a completed account never sees a new offer.
  assert.ok(jsx.indexOf('if (checking) return') >= 0 && jsx.indexOf('if (checking) return') < jsx.indexOf('className={styles.codeHeadline}'));
  assert.match(jsx, /<p className=\{styles\.codeHeadline\}><strong>\{complete \? 'Your Phone Is Verified' : headline\}<\/strong><\/p>/);
  assert.match(jsx, /'Enter The Code, Then Join VIP For \$1'/);
  assert.match(jsx, /'Enter The Code To Claim 500 Free Diamonds'/);
  assert.doesNotMatch(jsx, /Claim 1 Month Free VIP And 500 Diamonds/);
  assert.equal((jsx.match(/Skip For Now/g) || []).length, 2, 'one Skip For Now per step (phone hit area, code panel)');
});
