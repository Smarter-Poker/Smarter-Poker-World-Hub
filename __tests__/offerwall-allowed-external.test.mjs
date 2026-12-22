import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'lib/offerwall/allowedExternal.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`;
const { allowedOfferwallExternalUrl, offerwallOutboundPath } = await import(moduleUrl);

test('app store install URLs are the only external destinations', () => {
  assert.equal(
    allowedOfferwallExternalUrl('https://apps.apple.com/app/id123'),
    'https://apps.apple.com/app/id123',
  );
  assert.equal(
    allowedOfferwallExternalUrl('https://itunes.apple.com/app/id123'),
    'https://itunes.apple.com/app/id123',
  );
  assert.equal(
    allowedOfferwallExternalUrl('https://play.google.com/store/apps/details?id=com.example'),
    'https://play.google.com/store/apps/details?id=com.example',
  );
  assert.equal(allowedOfferwallExternalUrl('market://details?id=com.example'), 'market://details?id=com.example');
  assert.equal(
    allowedOfferwallExternalUrl('itms-apps://itunes.apple.com/app/id123'),
    'itms-apps://itunes.apple.com/app/id123',
  );
});

test('every other external URL is refused', () => {
  for (const raw of [
    'https://example.com/offer',
    'http://play.google.com/store/apps/details?id=com.example',
    'https://play.google.com.evil.example/store',
    'https://user:pass@play.google.com/store',
    'javascript:alert(1)',
    'data:text/html,hi',
    'itms-apps://evil.example/app',
    '//play.google.com/store',
    '',
  ]) {
    assert.equal(allowedOfferwallExternalUrl(raw), null, raw);
  }
});

test('the outbound path carries only an allowlisted URL', () => {
  assert.equal(
    offerwallOutboundPath('https://apps.apple.com/app/id123'),
    '/api/offerwall/out?u=' + encodeURIComponent('https://apps.apple.com/app/id123'),
  );
  assert.equal(offerwallOutboundPath('https://example.com'), null);
});

test('the rewards iframe cannot navigate the top window or open an unguarded popup', () => {
  const panel = fs.readFileSync(path.join(root, 'src/components/diamond-store/OfferwallEarnPanel.jsx'), 'utf8');
  assert.match(panel, /sandbox="allow-scripts allow-forms allow-same-origin"/);
  assert.doesNotMatch(panel, /sandbox="[^"]*allow-top-navigation/);
  assert.doesNotMatch(panel, /sandbox="[^"]*allow-popups/);
  assert.match(panel, /cross-origin/i);
});

test('the outbound handler redirects only an allowlisted store URL', () => {
  const handler = fs.readFileSync(path.join(root, 'pages/api/offerwall/out.js'), 'utf8');
  assert.match(handler, /allowedOfferwallExternalUrl/);
  assert.match(handler, /writeHead\(302, \{ Location: allowed \}\)/);
  assert.match(handler, /status\(403\)/);
  assert.match(handler, /Back To The Offer Wall/);
  assert.match(handler, /\/hub\/smarter-rewards/);
  assert.doesNotMatch(handler, /Location: raw/);
});
