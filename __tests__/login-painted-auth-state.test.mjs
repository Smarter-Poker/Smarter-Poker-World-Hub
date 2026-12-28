import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import { authSwitchHref } from '../src/lib/clubInvite.js';
import { AUTH_ORIGIN_KEY, OAUTH_PROVIDERS, authErrorMessage } from '../src/lib/authErrors.js';
import { readGuestQuizHandoffFromUrl } from '../src/lib/trivia/guestQuizHandoff.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { act, create } = require('react-test-renderer');
const source = readFileSync(new URL('../pages/auth/login.js', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  fileName: 'login.jsx',
}).outputText;

function createClock() {
  let now = 0;
  let nextId = 0;
  const pending = new Map();
  return {
    setTimeout(callback, delay) {
      const id = ++nextId;
      pending.set(id, { callback, due: now + delay });
      return id;
    },
    clearTimeout(id) { pending.delete(id); },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const next = [...pending].filter(([, timer]) => timer.due <= target)
          .sort((a, b) => a[1].due - b[1].due)[0];
        if (!next) break;
        const [id, timer] = next;
        pending.delete(id);
        now = timer.due;
        timer.callback();
      }
      now = target;
    },
    remaining: () => [...pending.values()].map(timer => timer.due - now),
  };
}

async function mountLogin(user, query = {}, { callbackDetail = null } = {}) {
  const storage = new Map();
  const storageApi = { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  const destinations = [];
  const replacements = [];
  const router = {
    query, pathname: '/auth/login', isReady: true,
    push: path => destinations.push(path),
    replace(destination) {
      replacements.push(destination);
      router.query = destination.query;
      return Promise.resolve(true);
    },
  };
  const module = { exports: {} };
  let signedOut = false;
  const clock = createClock();
  const authCalls = [];
  const unexpectedAuthCall = name => async () => {
    authCalls.push(name);
    throw new Error(`Unexpected Authentication Request: ${name}`);
  };
  const dependencies = {
    'next/router': { useRouter: () => router },
    'next/head': { default: () => null },
    CinematicIntro: { useSignInOpening: () => ({ beginOpening: async () => {}, cancelOpening() {}, OpeningComponent: null }) },
    BridgeAuthShell: { default: ({ title, children }) => React.createElement('main', null, React.createElement('h1', null, title), children) },
    AuthEntryChoices: { default: () => null },
    clubInvite: { authSwitchHref, isSafeRelativePath: path => path.startsWith('/') && !path.startsWith('//') },
    authUtils: { getAuthUser: async () => user },
    authErrors: { AUTH_ORIGIN_KEY, OAUTH_PROVIDERS, authErrorMessage, takeAuthErrorDetail: () => callbackDetail, reportAuthError() {} },
    'guestQuizHandoff.mjs': { readGuestQuizHandoffFromUrl },
    frontDoorClient: { passFrontDoor: unexpectedAuthCall('front-door') },
    supabase: { supabase: { auth: {
      signOut: async () => { signedOut = true; },
      signInWithPassword: unexpectedAuthCall('password'),
      signInWithOtp: unexpectedAuthCall('magic-link'),
    } } },
  };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, console, URL,
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    sessionStorage: storageApi, localStorage: storageApi,
    window: { location: { assign: path => destinations.push(path) } },
    require: name => {
      if (name === 'react' || name === 'react/jsx-runtime') return require(name);
      return dependencies[name] || dependencies[name.split('/').pop()] || {};
    },
  });
  let tree;
  await act(async () => { tree = create(React.createElement(module.exports.default)); });
  return { tree, destinations, replacements, storage, clock, authCalls, didSignOut: () => signedOut };
}

test('signed-out visitors get native credential controls, recovery, and an invite-preserving account link', async () => {
  const { tree, storage } = await mountLogin(null, { redirect: '/hub/training', ref: '1234' });
  try {
    assert.equal(tree.root.findByType('h1').children[0], 'Welcome Back');
    assert.equal(tree.root.findAllByProps({ title: 'Continue To Hub' }).length, 0);
    assert.equal(tree.root.findAllByProps({ title: 'Switch Account' }).length, 0);
    const email = tree.root.findByProps({ id: 'login-email' });
    const password = tree.root.findByProps({ id: 'login-password' });
    assert.equal(password.props.autoComplete, 'current-password');
    await act(async () => tree.root.findByProps({ 'aria-label': 'Show Password' }).props.onClick());
    assert.equal(password.props.type, 'text');
    assert.equal(tree.root.findByProps({ href: '/auth/forgot-password' }).type, 'a');
    await act(async () => email.props.onChange({ target: { value: ' PLAYER@EXAMPLE.INVALID ' } }));
    const signup = tree.root.findByProps({ href: authSwitchHref('/auth/signup', { redirect: '/hub/training', ref: '1234' }) });
    signup.props.onClick();
    assert.equal(storage.get('signup_email_prefill'), 'player@example.invalid');
    assert.equal(tree.root.findAllByType('form').length, 1);
    assert.equal(tree.root.findByProps({ type: 'submit' }).children[0], 'Sign In');
    assert.ok(tree.root.findByType('form').findAllByType('button').some(button => button.children.includes('Email Me A Magic Link')));
    for (const provider of ['Google', 'Facebook']) {
      assert.ok(tree.root.findAllByType('button').some(button => button.children.includes(`Continue With ${provider}`)));
    }
  } finally { await act(async () => tree.unmount()); }
});

test('a confirmed session can continue, switch back to the form, or return directly to its destination', async () => {
  const user = { email: 'player@example.invalid' };
  const { tree, destinations, didSignOut, storage } = await mountLogin(user);
  try {
    assert.equal(tree.root.findAllByType('form').length, 0);
    await act(async () => tree.root.findByProps({ title: 'Continue To Hub' }).props.onClick());
    assert.deepEqual(destinations, ['/hub']);
    assert.equal(storage.has('just_authenticated'), false, 'continuing an existing session cannot re-arm the opening');
    await act(async () => tree.root.findByProps({ title: 'Switch Account' }).props.onClick());
    assert.equal(didSignOut(), true);
    assert.equal(tree.root.findAllByType('form').length, 1);
  } finally { await act(async () => tree.unmount()); }
  const returning = await mountLogin(user, { redirect: '/hub/training' });
  try {
    assert.deepEqual(returning.destinations, ['/hub/training']);
    assert.equal(returning.storage.has('just_authenticated'), false, 'a redirect is not a sign-in');
  }
  finally { await act(async () => returning.tree.unmount()); }
});

test('a callback error renders without a hook exception and expires after eight seconds', async () => {
  // This is the production failure URL. A later recovered form must not hide
  // an effect exception: real React act rejects if any effect calls a Hook.
  const { tree, replacements, clock, authCalls } = await mountLogin(null, {
    authError: 'generic', redirect: '/admin/trivia-pool',
  });
  try {
    assert.equal(tree.root.findByProps({ role: 'alert' }).findByType('span').children[0], authErrorMessage('generic'));
    assert.equal(tree.root.findAllByType('form').length, 1);
    assert.equal(replacements.length, 1);
    assert.equal(replacements[0].query.redirect, '/admin/trivia-pool');
    assert.equal('authError' in replacements[0].query, false);
    assert.deepEqual(clock.remaining(), [8000]);
    await act(async () => clock.advance(7999));
    assert.equal(tree.root.findAllByProps({ role: 'alert' }).length, 1);
    await act(async () => clock.advance(1));
    assert.equal(tree.root.findAllByProps({ role: 'alert' }).length, 0);
    assert.deepEqual(clock.remaining(), []);
    assert.deepEqual(authCalls, []);
  } finally { await act(async () => tree.unmount()); }
});

test('local validation errors remain dismissible and preserve the Trivia handoff', async () => {
  const { tree, clock, authCalls } = await mountLogin(null, {
    redirect: '/hub/trivia/daily?quizTopic=poker-basics&quizScore=3&quizTotal=5',
  });
  const handoff = () => tree.root.findByProps({ 'data-trivia-login-handoff-callout': 'true' }).children.join('');
  try {
    assert.match(handoff(), /3\/5 Poker Quiz Score/);
    const magicLink = tree.root.findAllByType('button').find(button => button.children.includes('Email Me A Magic Link'));
    await act(async () => magicLink.props.onClick());
    assert.equal(tree.root.findByProps({ role: 'alert' }).findByType('span').children[0], 'Please Enter Your Email');
    assert.deepEqual(clock.remaining(), [8000]);
    await act(async () => tree.root.findByProps({ 'aria-label': 'Dismiss' }).props.onClick());
    assert.equal(tree.root.findAllByProps({ role: 'alert' }).length, 0);
    assert.deepEqual(clock.remaining(), []);
    assert.match(handoff(), /3\/5 Poker Quiz Score/);
    assert.deepEqual(authCalls, []);
  } finally { await act(async () => tree.unmount()); }
});

test('provider error details stay visible until explicitly dismissed', async () => {
  const detail = 'The provider did not share the required account information.';
  const { tree, clock, authCalls } = await mountLogin(null, { authError: 'provider' }, { callbackDetail: detail });
  try {
    assert.ok(tree.root.findByProps({ role: 'alert' }).findAllByType('div').some(node => node.children.includes(detail)));
    assert.deepEqual(clock.remaining(), []);
    await act(async () => clock.advance(9000));
    assert.equal(tree.root.findAllByProps({ role: 'alert' }).length, 1);
    await act(async () => tree.root.findByProps({ 'aria-label': 'Dismiss' }).props.onClick());
    assert.equal(tree.root.findAllByProps({ role: 'alert' }).length, 0);
    assert.deepEqual(authCalls, []);
  } finally { await act(async () => tree.unmount()); }
});

test('a dismissed error can recur with a fresh expiry and unmount cancels its timer', async () => {
  const { tree, clock, authCalls } = await mountLogin(null);
  try {
    const magicLink = tree.root.findAllByType('button').find(button => button.children.includes('Email Me A Magic Link'));
    await act(async () => magicLink.props.onClick());
    await act(async () => clock.advance(5000));
    await act(async () => tree.root.findByProps({ 'aria-label': 'Dismiss' }).props.onClick());
    assert.deepEqual(clock.remaining(), []);
    await act(async () => magicLink.props.onClick());
    assert.equal(tree.root.findByProps({ role: 'alert' }).findByType('span').children[0], 'Please Enter Your Email');
    assert.deepEqual(clock.remaining(), [8000]);
    await act(async () => clock.advance(3000));
    assert.equal(tree.root.findAllByProps({ role: 'alert' }).length, 1);
    assert.deepEqual(authCalls, []);
  } finally { await act(async () => tree.unmount()); }
  assert.deepEqual(clock.remaining(), []);
});
