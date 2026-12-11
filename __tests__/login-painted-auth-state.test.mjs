import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import { authSwitchHref } from '../src/lib/clubInvite.js';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { act, create } = require('react-test-renderer');
const source = readFileSync(new URL('../pages/auth/login.js', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  fileName: 'login.jsx',
}).outputText;

async function mountLogin(user, query = {}) {
  const storage = new Map();
  const storageApi = { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  const destinations = [];
  const router = { query, isReady: true, push: path => destinations.push(path) };
  const module = { exports: {} };
  let signedOut = false;
  const dependencies = {
    'next/router': { useRouter: () => router },
    'next/head': { default: () => null },
    CinematicIntro: { useSignInOpening: () => ({ beginOpening: async () => {}, cancelOpening() {}, OpeningComponent: null }) },
    BridgeAuthShell: { default: ({ title, children }) => React.createElement('main', null, React.createElement('h1', null, title), children) },
    AuthEntryChoices: { default: () => null },
    clubInvite: { authSwitchHref, isSafeRelativePath: path => path.startsWith('/') && !path.startsWith('//') },
    authUtils: { getAuthUser: async () => user },
    supabase: { supabase: { auth: { signOut: async () => { signedOut = true; } } } },
  };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, console, setTimeout, clearTimeout,
    sessionStorage: storageApi, localStorage: storageApi,
    window: { location: { assign: path => destinations.push(path) } },
    require: name => {
      if (name === 'react' || name === 'react/jsx-runtime') return require(name);
      return dependencies[name] || dependencies[name.split('/').pop()] || {};
    },
  });
  let tree;
  await act(async () => { tree = create(React.createElement(module.exports.default)); });
  return { tree, destinations, storage, didSignOut: () => signedOut };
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
  const { tree, destinations, didSignOut } = await mountLogin(user);
  try {
    assert.equal(tree.root.findAllByType('form').length, 0);
    await act(async () => tree.root.findByProps({ title: 'Continue To Hub' }).props.onClick());
    assert.deepEqual(destinations, ['/hub']);
    await act(async () => tree.root.findByProps({ title: 'Switch Account' }).props.onClick());
    assert.equal(didSignOut(), true);
    assert.equal(tree.root.findAllByType('form').length, 1);
  } finally { await act(async () => tree.unmount()); }
  const returning = await mountLogin(user, { redirect: '/hub/training' });
  try { assert.deepEqual(returning.destinations, ['/hub/training']); }
  finally { await act(async () => returning.tree.unmount()); }
});
