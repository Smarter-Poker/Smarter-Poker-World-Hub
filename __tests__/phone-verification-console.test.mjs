import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import * as phoneVerification from '../src/lib/phoneVerification.mjs';
import { isDecemberSignup } from '../src/lib/decemberSignupChips.mjs';
const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../src/components/gates/VerificationConsole.jsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
const exports = {};
vm.runInNewContext(compiled, { exports, require: (name) => name.endsWith('.css') ? new Proxy({}, { get: (_, key) => String(key) }) : name === 'next/link' ? 'a' : name.endsWith('phoneVerification.mjs') ? phoneVerification : name.endsWith('decemberSignupChips.mjs') ? { isDecemberSignup } : name.endsWith('VerifyRewardScene') ? { __esModule: true, default: 'scene', verifySceneStyles: {} } : require(name) });
const Console = exports.default;
function nodes(node) { return [node, ...[node?.props?.children].flat(Infinity).filter(Boolean).flatMap(nodes)]; }
function fixture(overrides = {}) {
  const calls = [];
  const props = { checking: false, alreadyVerified: false, stage: 'phone', busy: false, phone: '5555555555', digits: '5555555555', code: '', cooldown: 0, formatPhone: x => x, sendCode: () => calls.push('send'), verifyCode: () => calls.push('verify'), skip: () => calls.push('skip'), goHub: () => calls.push('hub'), changePhone: () => calls.push('change'), vipDays: 30, welcomeDiamonds: 500, ...overrides };
  const all = nodes(Console(props));
  return { calls, all, find: predicate => all.find(predicate) };
}
test('phone input and send action occupy real semantic controls', () => {
  const f = fixture();
  assert.equal(f.find(n => n?.type === 'input').props.autoComplete, 'tel-national');
  const send = f.find(n => n?.props?.type === 'submit');
  assert.equal(send.props.disabled, false);
  f.find(n => n?.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.deepEqual(f.calls, ['send']);
  assert.equal(fixture({ cooldown: 30 }).find(n => n?.props?.type === 'submit').props.disabled, true);
  assert.equal(fixture({ digits: '555' }).find(n => n?.props?.type === 'submit').props.disabled, true);
});
test('code stage uses code input, verification and cooldown controls', () => {
  const f = fixture({ stage: 'code', code: '1234', cooldown: 18 });
  assert.equal(f.find(n => n?.type === 'input').props.autoComplete, 'one-time-code');
  assert.equal(f.find(n => n?.type === 'input').props.maxLength, 6);
  assert.equal(f.find(n => n?.props?.children === 'Resend In 18s').props.disabled, true);
  f.find(n => n?.type === 'form').props.onSubmit({ preventDefault() {} });
  f.find(n => n?.props?.children === 'Change Number').props.onClick();
  assert.deepEqual(f.calls, ['verify', 'change']);
});
test('completion and busy account checks prevent further code submission', () => {
  const done = fixture({ stage: 'done' });
  assert.equal(done.find(n => n?.type === 'input'), undefined);
  assert.equal(done.find(n => n?.type === 'form'), undefined);
  assert.equal(done.find(n => n?.type === 'button'), undefined);
  assert.ok(done.find(n => n?.props?.role === 'status'));
  assert.deepEqual(done.calls, []);
  const checking = fixture({ checking: true });
  checking.find(n => n?.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.deepEqual(checking.calls, []);
  assert.equal(checking.find(n => n?.props?.type === 'submit').props.disabled, true);
  assert.equal(fixture({ busy: true }).find(n => n?.props?.type === 'submit').props.disabled, true);
});
test('close and skip share the existing dismissal handler and errors are announced', () => {
  const f = fixture({ error: 'Invalid Code' });
  f.find(n => n?.props?.['aria-label'] === 'Close Verification').props.onClick();
  f.find(n => n?.props?.['aria-label'] === 'Skip For Now').props.onClick();
  assert.deepEqual(f.calls, ['skip', 'skip']);
  assert.equal(f.find(n => n?.props?.role === 'alert').props.children, 'Invalid Code');
});

test('an already verified account does not claim unobserved VIP or diamond grants', () => {
 const f = fixture({ alreadyVerified: true, vipDays: 0, welcomeDiamonds: 0 });
 assert.equal(f.find(n => n?.props?.role === 'status'), undefined);
 assert.equal(f.find(n => n?.type === 'input'), undefined);
});

test('confirmation toast reports only actual grants and preserves a partial package message', () => {
  const text = f => f.all.map(n => typeof n === 'string' || typeof n === 'number' ? n : '').join(' ').replace(/\s+/g, ' ');
  const granted = fixture({stage:'done', bonusDiamonds:25, doneLead:'Your Phone Number Is Verified.', continueLabel:'Continue To The Club'});
  // The headline over the artwork is the receipt for the phone's own Diamonds.
  const headline = granted.find(n => n?.type === 'scene').props;
  assert.deepEqual([headline.amount, headline.unit, headline.title], ['500', 'Diamonds', 'Added To Your Account']);
  // Phone verification grants no VIP since 2026-12-17 (Dan): the toast never says so.
  assert.doesNotMatch(text(granted), /VIP Activated/);
  assert.match(text(granted), /25 Verification Diamonds Added/);
  assert.match(text(granted), /Opening Your Club/);
  const partial = fixture({stage:'done', vipDays:0, welcomeDiamonds:0, bonusDiamonds:0, doneLead:'Your Welcome Diamonds Are Pending.'});
  assert.match(text(partial), /Your Welcome Diamonds Are Pending/);
  assert.doesNotMatch(text(partial), /VIP Activated|Diamonds Added/);
});

test('a phone code the platform makes itself is six digits, and every input takes six (F2.5)', () => {
  const sendOtp = readFileSync(new URL('../pages/api/sms/send-otp.js', import.meta.url), 'utf8');
  // Phone-verification codes are made and checked by Twilio Verify
  // (2026-12-19), so no short local code can be minted here.
  assert.doesNotMatch(sendOtp, /crypto\.randomInt\(/);
  const page = readFileSync(new URL('../pages/hub/verify-phone.js', import.meta.url), 'utf8');
  assert.match(page, /replace\(\/\\D\/g, ''\)\.slice\(0, 6\)/);
  const text = fixture({ stage: 'code', code: '123456', channel: 'sms' });
  assert.equal(text.find(n => n?.type === 'input').props.maxLength, 6);
});

test('a refused phone award offers support without advertising a credit or taking another code', () => {
  const refused = fixture({stage:'done', packageStatus:'mint_refused', welcomeDiamonds:0});
  assert.equal(refused.find(n=>n?.props?.children==='Contact Support').props.href, '/hub/help');
  assert.equal(refused.find(n=>n?.props?.children==='View Rewards').props.href, '/hub/new-player-rewards');
  assert.equal(refused.find(n=>n?.type==='input'),undefined);
  assert.equal(refused.find(n=>typeof n==='string' && /Added|Opening/.test(n)),undefined);
  const paid = fixture({stage:'done', balance:725, wheelPath:'/hub/club-arena/clubs/club/wheel'});
  assert.ok(paid.find(n=>n==='725'));
  assert.ok(paid.find(n=>n==='Opening Diamond Spins...'));
  const missingSetup = fixture({stage:'code', code:'', whatsappEnabled:false});
  assert.ok(missingSetup.find(n=>n?.props?.children?.[0]?.props?.children==='WhatsApp').props.disabled);
});

test('the console labels both reward panels on entry, code and verified visits', () => {
  for (const choice of ['phone', 'vip']) {
    for (const stage of ['phone', 'code', 'verified']) {
      const f = fixture({ choice, stage, alreadyVerified: stage === 'verified' });
      const vip = f.find(n => n?.props?.['data-vip-plate'] === '');
      const diamonds = f.find(n => n?.props?.['data-diamond-plate'] === '');
      assert.ok(vip && diamonds, 'both printed offers must have current UI labels');
      assert.deepEqual(Array.from(vip.props.children, n => n.props.children), ['$1 VIP Signup', 'Separate Purchase']);
      const label = diamonds.props.children[0].props.children;
      assert.equal(label, stage === 'verified' ? 'Phone Verified' : '500 Diamonds');
      assert.equal(diamonds.props.children[1].props.children, stage === 'verified' ? 'On This Account' :
        choice === 'vip' ? '+ 25 Chips With $1 VIP' : 'Free With Verification');
    }
  }
});
