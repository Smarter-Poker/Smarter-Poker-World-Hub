import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO_ROOT = resolve(import.meta.dirname, '..');
const MESSENGER_PATH = join(REPO_ROOT, 'pages/hub/messenger.js');

describe('Messenger DOM Reconciliation Safety Law (hardens Dec 15 Android Chrome NotFoundError removeChild)', () => {
  const src = readFileSync(MESSENGER_PATH, 'utf8');
  const mainStart = src.indexOf('<main');
  const mainEnd = src.indexOf('</main', mainStart);
  assert.ok(mainStart > 0 && mainEnd > mainStart, 'messenger.js must contain <main>...</main>');
  const mainBlock = src.slice(mainStart, mainEnd);

  it('keys mutually-exclusive <main> conversation vs empty-state branches so React never patches translated text in place', () => {
    assert.match(mainBlock, /<Fragment key=\{`conv:\$\{activeConversation\.id\}`\}>/);
    assert.match(mainBlock, /<div key="no-conversation"/);
  });

  it('keys loading, empty, and message-list containers inside the message scroll panel and wraps bare text nodes', () => {
    assert.match(mainBlock, /<div key="loading-messages"/);
    assert.match(mainBlock, /<div key="empty-messages"/);
    assert.match(mainBlock, /<div key="message-list">/);
    assert.doesNotMatch(
      mainBlock,
      /<div style=\{\{ fontSize: 32, marginBottom: 8 \}\}>👋<\/div>\s*\n\s*Say Hi To Start The Conversation!/
    );
    assert.match(mainBlock, /<div><span>Say Hi To Start The Conversation!<\/span><\/div>/);
  });

  it('wraps dynamic connection status and search result count text nodes in <span> inside <main>', () => {
    assert.match(mainBlock, /<span key=\{`label-\$\{connectionStatus\}`\}>/);
    assert.doesNotMatch(mainBlock, /\{messageSearchResults\.length\} result\{/);
    assert.match(
      mainBlock,
      /<span>\{`\$\{messageSearchResults\.length\} \$\{messageSearchResults\.length === 1 \? 'result' : 'results'\}`\}<\/span>/
    );
  });
});
